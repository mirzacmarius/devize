import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isNative, pinNativeFiles } from "./native.js";

// The gate starts every check in a fresh copy, where macOS checks each
// program from its new path before it runs (1.1–1.5 s for Bun's canary).
// These build node_modules folders by hand, with ELF headers for programs.

const scratch = mkdtempSync(join(tmpdir(), "devize-native-"));

afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const elf = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 1, 2, 3, 4]);

/** A copy's node_modules with one platform package and one other package. */
function copy(name: string) {
  const nodeModules = join(scratch, name, "node_modules");
  const tool = join(nodeModules, "@x", "tool-plat");
  mkdirSync(join(tool, "bin"), { recursive: true });
  writeFileSync(
    join(tool, "package.json"),
    JSON.stringify({ name: "@x/tool-plat", version: "1.2.3" }),
  );
  writeFileSync(join(tool, "bin", "tool"), elf);
  chmodSync(join(tool, "bin", "tool"), 0o755);
  writeFileSync(join(tool, "index.js"), "module.exports = 1;\n");
  // A library: native but not run, and found by paths relative to itself.
  writeFileSync(join(tool, "addon.node"), elf);
  chmodSync(join(tool, "addon.node"), 0o644);
  const other = join(nodeModules, "other");
  mkdirSync(other, { recursive: true });
  writeFileSync(
    join(other, "package.json"),
    JSON.stringify({ name: "other", version: "1.0.0" }),
  );
  writeFileSync(join(other, "helper"), elf);
  chmodSync(join(other, "helper"), 0o755);
  return { nodeModules, program: join(tool, "bin", "tool"), tool, other };
}

describe("native files at fixed paths", () => {
  const cache = join(scratch, "cache");
  const stable = join(cache, "@x/tool-plat@1.2.3", "bin", "tool");

  test("links a platform package's programs to one copy per version", () => {
    const first = copy("first");
    rmSync(cache, { recursive: true, force: true });
    expect(pinNativeFiles([first.nodeModules], cache, "plat")).toEqual({
      files: 1,
      copied: 1,
    });
    expect(readlinkSync(first.program)).toBe(stable);
    expect(readFileSync(first.program)).toEqual(elf);
    expect(statSync(stable).mode & 0o777).toBe(0o755);
    // Only programs, and only in this platform's packages.
    expect(lstatSync(join(first.tool, "index.js")).isSymbolicLink()).toBe(
      false,
    );
    expect(lstatSync(join(first.other, "helper")).isSymbolicLink()).toBe(false);
    expect(lstatSync(join(first.tool, "addon.node")).isSymbolicLink()).toBe(
      false,
    );

    const second = copy("second");
    expect(pinNativeFiles([second.nodeModules], cache, "plat")).toEqual({
      files: 1,
      copied: 0,
    });
    expect(readlinkSync(second.program)).toBe(stable);
  });

  test("copies again when the copy isn't the version's file", () => {
    pinNativeFiles([copy("before").nodeModules], cache, "plat");
    writeFileSync(stable, "cut short");
    const third = copy("third");
    expect(pinNativeFiles([third.nodeModules], cache, "plat").copied).toBe(1);
    expect(readFileSync(stable)).toEqual(elf);
  });

  test("tells programs from other files by their first bytes", () => {
    const text = join(scratch, "text");
    writeFileSync(text, "#!/bin/sh\n");
    expect(isNative(text)).toBe(false);
    expect(isNative(copy("fourth").program)).toBe(true);
  });
});
