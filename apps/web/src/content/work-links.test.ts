import { expect, test } from "bun:test";
import { footerWorks } from "./work-links";
import { works } from "./works";

// Catches a work renamed, removed or reordered in works.ts while the footer
// still links to its old slug or shows its old name.
test("the footer links to the first six works, by their current names", () => {
  expect(works.slice(0, 6).map(({ slug, short }) => ({ slug, short }))).toEqual(
    [...footerWorks],
  );
});
