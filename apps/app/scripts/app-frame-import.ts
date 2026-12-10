import type { Plugin } from "vite";

// The code split off each page under _app (TanStack Router's autoCodeSplitting).
const appPage = /\/src\/routes\/_app\/.*\?tsr-split=component$/;

/**
 * Makes every signed-in page import the app's frame (the sidebar, the firm
 * switcher, the menus: src/pages/dashboard/layout.tsx).
 *
 * The frame always shows with those pages, but the router loads it and the
 * page as separate dynamic imports, so the bundler can't tell. Each module
 * the frame shares with some pages became a file of its own, two dozen small
 * files on every page, each compressed alone. Imported by every page, those
 * modules are loaded by the same set of pages as the frame and join its file:
 * 3.4 kB less (Brotli) on each signed-in page, and nothing loads that didn't
 * already (byte budgets, ADR 0063).
 */
export function appFrameImport(): Plugin {
  return {
    name: "devize:app-frame-import",
    apply: "build",
    enforce: "post",
    transform(code, id) {
      if (!appPage.test(id)) return;
      return { code: `import "@/pages/dashboard/layout";\n${code}`, map: null };
    },
  };
}
