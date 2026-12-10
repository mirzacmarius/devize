/**
 * Puts the website's built pages next to the built app, so one Worker serves
 * both at one address (ADR 0057). Runs after the app's build and budgets; the
 * website must be built first, which `bun run build --filter=@devize/app`
 * from the root does (the app depends on @devize/web for that).
 *
 * - The app's index.html becomes app-shell.html (worker/index.ts serves it
 *   for the app's pages), so the website's home page is index.html.
 * - Every other file of the website is copied as it is. A file both have
 *   must be the same bytes (the fonts are); anything else stops the build.
 * - The website's 404.html stays out: an address that is no file reaches the
 *   Worker, which gives it the app, whose router shows what isn't there.
 * - The website's cache rules for its named files join the app's _headers.
 *
 * Takes the built app's directory as an argument when it isn't dist, as for
 * the end-to-end tests' build (e2e/start/app.ts).
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { appShellPath } from "../worker/app-shell.ts";

const appDir = process.argv[2]
  ? resolve(process.argv[2])
  : join(import.meta.dirname, "..", "dist");
const siteDir = join(import.meta.dirname, "..", "..", "web", "dist", "client");

/** Cloudflare reads at most this many rules from _headers. */
const maxRules = 100;

if (!existsSync(join(siteDir, "index.html"))) {
  console.error(
    `The website isn't built (${relative(process.cwd(), siteDir)} has no index.html). ` +
      "Build both from the repository's root: bun run build --filter=@devize/app",
  );
  process.exit(1);
}

renameSync(join(appDir, "index.html"), join(appDir, `${appShellPath}.html`));

const skipped = new Set(["_headers", "404.html"]);
const clashes: string[] = [];
let copied = 0;

function copyTree(dir: string) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const from = join(dir, entry.name);
    const path = relative(siteDir, from);
    if (entry.isDirectory()) {
      copyTree(from);
      continue;
    }
    if (skipped.has(path)) continue;
    const to = join(appDir, path);
    if (existsSync(to)) {
      if (!readFileSync(to).equals(readFileSync(from))) clashes.push(path);
      continue;
    }
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    copied += 1;
  }
}
copyTree(siteDir);

if (clashes.length > 0) {
  console.error(
    "The app and the website both have these files, with different contents:\n" +
      clashes.map((path) => `  ${path}`).join("\n") +
      "\nThey share one address now: rename one of each pair, or make them the same.",
  );
  process.exit(1);
}

/** A _headers file's rules: a path, then its indented header lines. */
function rules(text: string): string[][] {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((block) => block.split("\n"));
}

const appRules = rules(readFileSync(join(appDir, "_headers"), "utf8"));
const appPaths = new Set(appRules.map(([path]) => path));
// The app's rules cover "/*" and "/assets/*" (whose misses the Worker
// answers): the website adds only its named files, such as its share image.
const siteRules = rules(readFileSync(join(siteDir, "_headers"), "utf8")).filter(
  ([path]) =>
    path !== undefined &&
    path !== "/*" &&
    !path.startsWith("/assets/") &&
    !appPaths.has(path),
);
const merged = [...appRules, ...siteRules];
if (merged.length > maxRules) {
  console.error(
    `_headers would have ${merged.length} rules and Cloudflare reads only ${maxRules}.`,
  );
  process.exit(1);
}
writeFileSync(
  join(appDir, "_headers"),
  `${merged.map((rule) => rule.join("\n")).join("\n\n")}\n`,
);

console.log(
  `with-site: the app moved to ${appShellPath}.html; ${copied} files of the website added, ` +
    `${siteRules.length} of its header rules kept.`,
);
