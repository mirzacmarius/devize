/**
 * Fails the build when a page downloads more than its budget on a cold load
 * (Marius's front-end spec, ADR 0054). Sizes are Brotli, as Cloudflare sends
 * them. Each file counts once per page: the scripts and stylesheets its HTML
 * names, the modules it preloads, and everything those import statically.
 *
 * - Cold-entry JS: all of the above, 150 kB.
 * - Route JS: what the page needs beyond the entry every page loads, 50 kB.
 * - First-view CSS: the stylesheets in its HTML and inline styles, 20 kB.
 *
 * Run after `vite build`; `bun scripts/budgets.ts --report` prints the table
 * even when everything fits.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

const root = join(import.meta.dir, "..", "dist", "client");
const kB = 1000;
const budgets = { coldJs: 150 * kB, routeJs: 50 * kB, css: 20 * kB };

const brotliSizes = new Map<string, number>();
function brotli(file: string): number {
  let size = brotliSizes.get(file);
  if (size === undefined) {
    size = brotliCompressSync(readFileSync(join(root, file)), {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length;
    brotliSizes.set(file, size);
  }
  return size;
}
const brotliText = (text: string) =>
  brotliCompressSync(Buffer.from(text), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length;

/** A script and every module it imports statically, as paths under dist. */
function withStaticImports(file: string, seen = new Set<string>()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const code = readFileSync(join(root, file), "utf8");
  // Static imports only: `import{a}from"./x.js"` and `import"./x.js"`.
  // A dynamic import() loads on demand and isn't part of the first view.
  for (const [, spec] of code.matchAll(
    /(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+\.js)["']/g,
  )) {
    if (spec)
      withStaticImports(join(file, "..", spec).replaceAll("\\", "/"), seen);
  }
  return seen;
}

const local = (href: string) => href.replace(/^\//, "").split(/[?#]/)[0] ?? "";

function pageAssets(html: string) {
  const entry = new Set<string>();
  const js = new Set<string>();
  const css = new Set<string>();
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/g)) {
    const src = /\b(?:src|href)="(\/assets\/[^"]+)"/.exec(tag)?.[1];
    if (!src) continue;
    const file = local(src);
    if (file.endsWith(".css") && /rel="stylesheet"/.test(tag)) css.add(file);
    if (!file.endsWith(".js")) continue;
    for (const dep of withStaticImports(file)) js.add(dep);
    if (tag.startsWith("<script"))
      for (const dep of withStaticImports(file)) entry.add(dep);
  }
  const inlineCss = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)]
    .map(([, text]) => text ?? "")
    .join("");
  return { entry, js, css, inlineCss };
}

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === "assets" ? [] : htmlFiles(path);
    return name.endsWith(".html") ? [path] : [];
  });
}

const sum = (files: Iterable<string>) =>
  [...files].reduce((total, file) => total + brotli(file), 0);
const format = (bytes: number) => `${(bytes / kB).toFixed(1)} kB`;

const rows = htmlFiles(root)
  .sort()
  .map((path) => {
    const html = readFileSync(path, "utf8");
    const { entry, js, css, inlineCss } = pageAssets(html);
    const routeOnly = [...js].filter((file) => !entry.has(file));
    return {
      page: `/${relative(root, path)}`,
      coldJs: sum(js),
      routeJs: sum(routeOnly),
      css: sum(css) + (inlineCss ? brotliText(inlineCss) : 0),
      html: brotliText(html),
    };
  });

const over = rows.flatMap((row) =>
  (["coldJs", "routeJs", "css"] as const)
    .filter((key) => row[key] > budgets[key])
    .map(
      (key) =>
        `${row.page}: ${key} ${format(row[key])} is over its ${format(budgets[key])} budget`,
    ),
);

if (over.length > 0 || process.argv.includes("--report")) {
  console.log("page | cold-entry JS | route JS | first-view CSS | HTML");
  for (const row of rows)
    console.log(
      `${row.page} | ${format(row.coldJs)} | ${format(row.routeJs)} | ${format(row.css)} | ${format(row.html)}`,
    );
}
if (over.length > 0) {
  console.error(
    [
      "Byte budgets exceeded (Brotli, ADR 0054):",
      ...over,
      "Load what the first view doesn't show on intent (hover, focus, press) instead of with the page.",
      "Raise a budget only with Marius's agreement, in its own change.",
    ].join("\n"),
  );
  process.exit(1);
}
