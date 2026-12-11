import path from "node:path";
import type { Plugin } from "vite";

const id = "virtual:entry-shared";
const resolvedId = `\0${id}`;

/**
 * Small modules nearly every signed-in page uses, written from src/main.tsx.
 * Each would otherwise be a file of its own, or travel in a different shared
 * file for each mix of pages, and a file compresses alone: a few hundred
 * bytes of Brotli each. In the entry file they cost a page that doesn't use
 * them less than they save the many that do: 1 to 3 kB less on every
 * signed-in page, up to 3 kB more on the public ones, which are far under
 * their budget (byte budgets, ADR 0063). Measure before adding to this list:
 * a module few pages use grows every page.
 */
const modules = [
  "@/components/field",
  "@/components/on-intent",
  "@/components/use-error-message",
  "@/components/use-route-param",
  "@/components/use-run",
  "@/components/wordmark",
  "@/lib/format",
  "@devize/backend/convex/accounts/terms",
  "@devize/ui/badge",
  "@devize/ui/card",
  "@devize/ui/input",
  "@devize/ui/label",
  "@devize/ui/page-header",
  "@devize/ui/status-pill",
  // The select's and the menus' trigger, which packages/ui doesn't export.
  "../../../packages/ui/src/utils/pending-trigger.tsx",
  // The frame's icons that pages and dialogs show too.
  "lucide-react/dist/esm/icons/book-open.mjs",
  "lucide-react/dist/esm/icons/chevrons-up-down.mjs",
  "lucide-react/dist/esm/icons/file-text.mjs",
  "lucide-react/dist/esm/icons/loader-circle.mjs",
  "lucide-react/dist/esm/icons/plus.mjs",
  "lucide-react/dist/esm/icons/store.mjs",
];

/**
 * `import "virtual:entry-shared"` in src/main.tsx imports the modules above.
 *
 * A bare import keeps a module only if the bundler sees it do something as
 * it loads, and packages/ui says none of its modules do
 * (`"sideEffects": false`), so the import would be dropped. The build tells
 * the bundler to keep these modules whole, which puts them in the entry
 * file. They still only define components, functions and constants.
 */
export function entryShared(): Plugin {
  // The files, resolved from src/main.tsx: the app's address aliases don't
  // work from a virtual module.
  const files: string[] = [];
  return {
    name: "devize:entry-shared",
    async buildStart() {
      files.length = 0;
      const importer = path.join(import.meta.dirname, "../src/main.tsx");
      for (const module of modules) {
        const resolved = await this.resolve(module, importer);
        if (!resolved) throw new Error(`entry-shared: can't find ${module}`);
        files.push(resolved.id);
      }
    },
    resolveId(source) {
      if (source === id) return resolvedId;
    },
    load(loading) {
      if (loading !== resolvedId) return;
      return files.map((file) => `import ${JSON.stringify(file)};`).join("\n");
    },
    transform(code, transforming) {
      if (!files.includes(transforming)) return;
      return { code, map: null, moduleSideEffects: "no-treeshake" };
    },
  };
}
