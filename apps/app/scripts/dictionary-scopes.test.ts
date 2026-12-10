import { expect, test } from "bun:test";
import { scopesRead } from "./dictionary-scopes";

// The build ships a scope's Romanian texts with the code that names it; a
// scope it can't read would leave a page without its texts at run time.
test("reads the top-level scopes a module names", () => {
  const code = `
    const t = useScopedI18n("estimate.items");
    const tc = useScopedI18n('common');
    const tx = useScopedI18n(
      "estimate"
    );`;
  expect(scopesRead(code, "page.tsx")).toEqual(["common", "estimate"]);
});

test("refuses a scope that isn't written out", () => {
  expect(() =>
    scopesRead("const t = useScopedI18n(scope);", "page.tsx"),
  ).toThrow("written out");
  expect(() =>
    scopesRead("const t = useScopedI18n(`estimate`);", "page.tsx"),
  ).toThrow("written out");
});
