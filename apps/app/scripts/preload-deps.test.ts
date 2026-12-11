import { expect, test } from "bun:test";
import type { OutputBundle } from "rolldown";
import { preloadDeps } from "./preload-deps";

/** A bundle of JS files, each with the files it imports. */
function bundle(imports: Record<string, string[]>) {
  return Object.fromEntries(
    Object.entries(imports).map(([fileName, files]) => [
      fileName,
      { type: "chunk", fileName, imports: files },
    ]),
  ) as unknown as OutputBundle;
}

function run(files: Record<string, string[]>) {
  const { plugin, resolveDependencies } = preloadDeps();
  const hook = plugin.generateBundle as {
    handler: (options: unknown, bundle: OutputBundle) => void;
  };
  hook.handler({}, bundle(files));
  return resolveDependencies;
}

// What the importing file loaded is there already; anything else must still
// download with the file asked for, or it would come one file after another.
test("leaves out only what the importing file has loaded", () => {
  const resolve = run({
    "entry.js": ["runtime.js"],
    "runtime.js": [],
    "page.js": ["entry.js", "shared.js"],
    "shared.js": ["entry.js"],
    "dialog.js": ["entry.js", "shared.js", "sheet.js"],
    "sheet.js": ["entry.js"],
  });
  expect(
    resolve(
      "dialog.js",
      ["dialog.js", "entry.js", "runtime.js", "shared.js", "sheet.js"],
      { hostId: "page.js", hostType: "js" },
    ),
  ).toEqual(["dialog.js", "sheet.js"]);
});

test("needs no list for a file whose imports are all loaded", () => {
  const resolve = run({
    "entry.js": [],
    "page.js": ["entry.js"],
    "menu.js": ["entry.js"],
  });
  expect(
    resolve("menu.js", ["menu.js", "entry.js"], {
      hostId: "page.js",
      hostType: "js",
    }),
  ).toEqual([]);
});

// Files can import each other in a ring.
test("follows files that import each other", () => {
  const resolve = run({
    "a.js": ["b.js"],
    "b.js": ["a.js", "c.js"],
    "c.js": [],
    "lazy.js": ["c.js", "d.js"],
    "d.js": [],
  });
  expect(
    resolve("lazy.js", ["lazy.js", "c.js", "d.js"], {
      hostId: "a.js",
      hostType: "js",
    }),
  ).toEqual(["lazy.js", "d.js"]);
});

test("keeps the page's own preload tags", () => {
  const resolve = run({ "entry.js": ["runtime.js"], "runtime.js": [] });
  expect(
    resolve("entry.js", ["runtime.js"], {
      hostId: "index.html",
      hostType: "html",
    }),
  ).toEqual(["runtime.js"]);
});
