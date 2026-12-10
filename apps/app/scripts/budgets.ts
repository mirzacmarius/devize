/**
 * Fails the build when a page downloads more than its budget on a cold load
 * (Marius's front-end spec, ADR 0056). Sizes are Brotli, as Cloudflare sends
 * them, and each file counts once per page: the app's entry, the chunks of
 * the page's route and of the layouts around it, and every module those
 * import statically. What a page imports on demand (a dialog, the PDF maker)
 * isn't part of its first view.
 *
 * - Cold-entry JS: all of the above, 150 kB.
 * - Route JS: what the page needs beyond the entry every page loads, 50 kB.
 * - First-view CSS: the stylesheets of the same files, 20 kB.
 *
 * Pages that were over when the app moved to Vite (ADR 0056) are listed in
 * budgets-over.json with what they weighed then, plus 2 kB: they may not
 * grow past that while they are brought under, and every other page, a new
 * one too, keeps to the budgets. `--record` writes the list again from this
 * build; use it only when pages got lighter, or with Marius's agreement.
 *
 * Run after `vite build`, which writes the manifest this reads;
 * `bun scripts/budgets.ts --report` prints the table even when all fit.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

const root = join(import.meta.dir, "..", "dist");
const kB = 1000;
const budgets = { coldJs: 150 * kB, routeJs: 50 * kB, css: 20 * kB };
type Sizes = typeof budgets;
const overPath = join(import.meta.dir, "budgets-over.json");
const HEADROOM = 2 * kB;
// Each listed page's ceilings, in bytes, where it is over a budget.
const ceilings: Record<string, Partial<Sizes>> = existsSync(overPath)
  ? JSON.parse(readFileSync(overPath, "utf8"))
  : {};

type Chunk = {
  file: string;
  isEntry?: boolean;
  imports?: string[];
  css?: string[];
};
const manifestPath = join(root, ".vite", "manifest.json");
if (!existsSync(manifestPath)) {
  console.error("No dist/.vite/manifest.json: run `vite build` first.");
  process.exit(1);
}
const manifest: Record<string, Chunk> = JSON.parse(
  readFileSync(manifestPath, "utf8"),
);

const sizes = new Map<string, number>();
function brotli(file: string): number {
  let size = sizes.get(file);
  if (size === undefined) {
    size = brotliCompressSync(readFileSync(join(root, file)), {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length;
    sizes.set(file, size);
  }
  return size;
}

/** A chunk and every chunk it imports statically, with their stylesheets. */
function closure(
  key: string,
  files = { js: new Set<string>(), css: new Set<string>() },
  seen = new Set<string>(),
) {
  const chunk = manifest[key];
  if (!chunk || seen.has(key)) return files;
  seen.add(key);
  files.js.add(chunk.file);
  for (const css of chunk.css ?? []) files.css.add(css);
  for (const dep of chunk.imports ?? []) closure(dep, files, seen);
  return files;
}

const entryKey = Object.keys(manifest).find(
  (key) => manifest[key]?.isEntry && key.endsWith("index.html"),
);
if (!entryKey) {
  console.error("The manifest has no index.html entry.");
  process.exit(1);
}
const entry = closure(entryKey);

const SPLIT = "?tsr-split=component";
const routes = Object.keys(manifest).filter((key) => key.endsWith(SPLIT));

/**
 * A page's route and the layout routes around it, as manifest keys: for
 * src/routes/_app/settings/firm/index.tsx, _app.tsx and _app/settings/route.tsx.
 */
function chain(key: string): string[] {
  const parts = key.slice("src/routes/".length).split("/");
  const keys = [key];
  for (let depth = 1; depth < parts.length; depth++) {
    const dir = `src/routes/${parts.slice(0, depth).join("/")}`;
    for (const candidate of [
      `${dir}.tsx${SPLIT}`,
      `${dir}/route.tsx${SPLIT}`,
    ]) {
      if (manifest[candidate] && candidate !== key) keys.push(candidate);
    }
  }
  return keys;
}

const sum = (files: Iterable<string>) =>
  [...files].reduce((total, file) => total + brotli(file), 0);
const format = (bytes: number) => `${(bytes / kB).toFixed(1)} kB`;

const rows = routes
  .filter(
    (key) => !key.endsWith(`/route.tsx${SPLIT}`) && !/\/_app\.tsx/.test(key),
  )
  .sort()
  .map((key) => {
    const files = { js: new Set(entry.js), css: new Set(entry.css) };
    for (const part of chain(key)) closure(part, files);
    const routeOnly = [...files.js].filter((file) => !entry.js.has(file));
    return {
      page: key.slice("src/routes".length, -SPLIT.length),
      coldJs: sum(files.js),
      routeJs: sum(routeOnly),
      css: sum(files.css),
    };
  });

const keys = ["coldJs", "routeJs", "css"] as const;

if (process.argv.includes("--record")) {
  const record = Object.fromEntries(
    rows.flatMap((row) => {
      const over = keys.filter((key) => row[key] > budgets[key]);
      if (over.length === 0) return [];
      return [
        [
          row.page,
          Object.fromEntries(
            over.map((key) => [
              key,
              Math.ceil((row[key] + HEADROOM) / 100) * 100,
            ]),
          ),
        ],
      ];
    }),
  );
  writeFileSync(overPath, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`Wrote ${Object.keys(record).length} pages to budgets-over.json`);
}

const over = rows.flatMap((row) =>
  keys
    .filter((key) => row[key] > (ceilings[row.page]?.[key] ?? budgets[key]))
    .map((key) => {
      const ceiling = ceilings[row.page]?.[key];
      return ceiling === undefined
        ? `${row.page}: ${key} ${format(row[key])} is over its ${format(budgets[key])} budget`
        : `${row.page}: ${key} ${format(row[key])} grew past the ${format(ceiling)} it may weigh until it is brought under ${format(budgets[key])} (budgets-over.json)`;
    }),
);
const stillOver = rows.filter((row) =>
  keys.some((key) => row[key] > budgets[key]),
).length;

if (over.length > 0 || process.argv.includes("--report")) {
  console.log(
    `${stillOver} of ${rows.length} pages are over a budget (Brotli: ${format(budgets.coldJs)} cold-entry JS, ${format(budgets.routeJs)} route JS, ${format(budgets.css)} CSS).`,
  );
  console.log("page | cold-entry JS | route JS | first-view CSS");
  for (const row of rows)
    console.log(
      `${row.page} | ${format(row.coldJs)} | ${format(row.routeJs)} | ${format(row.css)}`,
    );
}
if (over.length > 0) {
  console.error(
    [
      "Byte budgets exceeded (Brotli, ADR 0056):",
      ...over,
      "Load what the first view doesn't show on intent (hover, focus, press) instead of with the page.",
      "Raise a budget only with Marius's agreement, in its own change.",
    ].join("\n"),
  );
  process.exit(1);
}
