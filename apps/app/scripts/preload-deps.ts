import type { Plugin } from "vite";

/**
 * Vite writes, beside each `import()` in a file, the list of files the
 * imported one needs, so the browser downloads them together instead of one
 * after the other. It lists the files the importing one has loaded already,
 * too: the app's entry, the dashboard layout, the page's shared pieces. Their
 * names carry hashes, which don't compress, and a page with many dialogs
 * loaded on intent paid about 2 kB of Brotli for them (byte budgets,
 * ADR 0063). This leaves them out: a file that's running has them.
 *
 * `preloadDeps()` gives the plugin, which reads which files each file imports
 * before Vite writes the lists, and the `resolveDependencies` Vite calls for
 * each list.
 */
export function preloadDeps() {
  // Each JS file, with every file it imports directly or through others.
  const loaded = new Map<string, Set<string>>();

  const plugin: Plugin = {
    name: "devize:preload-deps",
    apply: "build",
    generateBundle: {
      order: "pre",
      handler(_options, bundle) {
        loaded.clear();
        const closure = (file: string): Set<string> => {
          const known = loaded.get(file);
          if (known) {
            // Files can import each other in a ring: one met again while its
            // own list is being made has an incomplete one, so fewer files
            // are left out, never one that isn't there.
            return known;
          }
          const files = new Set([file]);
          loaded.set(file, files);
          const chunk = bundle[file];
          if (chunk?.type === "chunk") {
            for (const imported of chunk.imports) {
              for (const each of closure(imported)) files.add(each);
            }
          }
          return files;
        };
        for (const file of Object.keys(bundle)) closure(file);
      },
    },
  };

  const resolveDependencies = (
    file: string,
    deps: string[],
    context: { hostId: string; hostType: "html" | "js" },
  ) => {
    // The page's own <link rel="modulepreload"> tags stay as they are.
    const ready =
      context.hostType === "js" ? loaded.get(context.hostId) : undefined;
    if (!ready) return deps;
    const needed = deps.filter((dep) => !ready.has(dep));
    // The imported file alone needs no list: `import()` fetches it.
    return needed.length === 1 && needed[0] === file ? [] : needed;
  };

  return { plugin, resolveDependencies };
}
