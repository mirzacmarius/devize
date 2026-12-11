/**
 * Runs the dependencies' native programs from paths that stay the same from
 * one check to the next (ADR 0073).
 *
 * macOS checks every program file the first time it starts from a new path:
 * syspolicyd reads it, one file at a time for the whole Mac, before it may
 * run. Heavy gives every check a fresh copy of the tree, so after
 * `bun install` each check started the same programs from new paths: Bun's
 * canary took 1.1–1.5 s to start, Biome up to 1.4 s, Turbo up to 1 s, and on
 * the iMac during a gate the checks queued 13.9 s behind 14 such files. From
 * a path macOS has seen, the canary starts in 0.02 s.
 *
 * So after the install, each native program of a platform package (an
 * executable Mach-O or ELF file, in a package named for this platform) is
 * copied once per package version to a cache outside the copies, and the
 * copy's file becomes a link to it. A package's version names its bytes, as
 * Bun's own cache does. Libraries stay where they are: they find their
 * neighbours by paths relative to themselves (sharp finds libvips that way).
 */
import {
  chmodSync,
  closeSync,
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  statSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";

/** Whether a file starts like a program or a library: Mach-O or ELF. */
export function isNative(path: string): boolean {
  const fd = openSync(path, "r");
  try {
    const head = Buffer.alloc(4);
    if (readSync(fd, head, 0, 4, 0) < 4) {
      return false;
    }
    const magic = head.readUInt32BE(0);
    return [
      0xfe_ed_fa_ce, 0xfe_ed_fa_cf, 0xce_fa_ed_fe, 0xcf_fa_ed_fe, 0xca_fe_ba_be,
      0xbe_ba_fe_ca, 0x7f_45_4c_46,
    ].includes(magic);
  } finally {
    closeSync(fd);
  }
}

/** The package folders of `nodeModules` whose names hold `platform`. */
function platformPackages(nodeModules: string, platform: string): string[] {
  if (!existsSync(nodeModules)) {
    return [];
  }
  const found: string[] = [];
  for (const name of readdirSync(nodeModules)) {
    if (name.startsWith("@")) {
      for (const inner of readdirSync(join(nodeModules, name))) {
        if (inner.includes(platform)) {
          found.push(join(nodeModules, name, inner));
        }
      }
    } else if (name.includes(platform)) {
      found.push(join(nodeModules, name));
    }
  }
  return found;
}

function filesUnder(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

export interface Pinned {
  files: number;
  copied: number;
}

/**
 * Links each native program of the platform packages in `nodeModules`
 * folders to its copy in `cache`, copying it there first if it isn't yet.
 */
export function pinNativeFiles(
  nodeModulesFolders: readonly string[],
  cache: string,
  platform: string,
): Pinned {
  const pinned = { files: 0, copied: 0 };
  for (const nodeModules of nodeModulesFolders) {
    for (const folder of platformPackages(nodeModules, platform)) {
      const manifest = join(folder, "package.json");
      if (!existsSync(manifest)) {
        continue;
      }
      const { name, version } = JSON.parse(readFileSync(manifest, "utf8")) as {
        name?: string;
        version?: string;
      };
      if (!name || !version) {
        continue;
      }
      for (const file of filesUnder(folder)) {
        const { size, mode } = lstatSync(file);
        // Only programs: a regular file that may run, written for a CPU.
        if ((mode & 0o111) === 0 || !isNative(file)) {
          continue;
        }
        const stable = join(
          cache,
          `${name}@${version}`,
          relative(folder, file),
        );
        if (statSync(stable, { throwIfNoEntry: false })?.size !== size) {
          // Copy beside it, then rename: another check may be doing the same.
          mkdirSync(dirname(stable), { recursive: true });
          const partial = `${stable}.${process.pid}.partial`;
          copyFileSync(file, partial, constants.COPYFILE_FICLONE);
          chmodSync(partial, mode);
          renameSync(partial, stable);
          pinned.copied += 1;
        }
        unlinkSync(file);
        symlinkSync(stable, file);
        pinned.files += 1;
      }
    }
  }
  return pinned;
}

/** The node_modules folders of the repository and its workspaces. */
export function nodeModulesFolders(root: string): string[] {
  const folders = [join(root, "node_modules")];
  for (const group of ["apps", "packages", "tooling"]) {
    const groupPath = join(root, group);
    if (existsSync(groupPath)) {
      for (const name of readdirSync(groupPath)) {
        folders.push(join(groupPath, name, "node_modules"));
      }
    }
  }
  return folders;
}
