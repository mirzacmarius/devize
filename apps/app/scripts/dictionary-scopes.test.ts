import { expect, test } from "bun:test";
import {
  byScope,
  scopesRead,
  textsNeeded,
  textsRead,
} from "./dictionary-scopes";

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

// A build ships only the texts a module reads; one it misses would show its
// key instead, so anything it can't follow brings the whole scope.
test("reads the keys a module's t calls name", () => {
  const read = textsRead(
    `
    function Card({ ok, status, other }) {
      const t = useScopedI18n("estimate.checks");
      const tc = useScopedI18n("common");
      const save = useCallback(() => tc("save"), [tc]);
      return [
        t("title"),
        t(\`status.\${status}\`),
        t(ok ? "ok" : "notOk"),
        tc(other),
      ];
    }`,
    "card.tsx",
  );
  expect([...read.keys].sort()).toEqual([
    "common.save",
    "estimate.checks.notOk",
    "estimate.checks.ok",
    "estimate.checks.title",
  ]);
  expect([...read.prefixes]).toEqual(["estimate.checks.status."]);
  expect([...read.scopes]).toEqual(["common"]);
});

test("brings the whole scope of a t passed on", () => {
  const read = textsRead(
    `
    function Card() {
      const t = useScopedI18n("estimate");
      return <Row t={t} label={t("title")} />;
    }`,
    "card.tsx",
  );
  expect([...read.scopes]).toEqual(["estimate"]);
});

test("ships the texts read, with their plural forms", () => {
  const texts = {
    "estimate.title": "Deviz",
    "estimate.items#one": "un articol",
    "estimate.items#other": "{count} articole",
    "estimate.status.draft": "Ciornă",
    "estimate.other": "Altceva",
    "common.save": "Salvează",
  };
  const needed = textsNeeded(
    {
      keys: new Set(["estimate.title", "estimate.items"]),
      prefixes: new Set(["estimate.status."]),
      scopes: new Set(["common"]),
    },
    texts,
  );
  expect(byScope(needed)).toEqual(
    new Map<string, Record<string, string>>([
      [
        "estimate",
        {
          title: "Deviz",
          "items#one": "un articol",
          "items#other": "{count} articole",
          "status.draft": "Ciornă",
        },
      ],
      ["common", { save: "Salvează" }],
    ]),
  );
});
