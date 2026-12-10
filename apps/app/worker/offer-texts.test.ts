import { expect, test } from "bun:test";
import ro from "../src/locales/ro";
import { offerTexts } from "./offer-texts";

// The Worker names the firm in an Ofertă's link preview with its own copy of
// these words; a change to the dictionary must reach it too.
test("the Worker's preview texts are the dictionary's", () => {
  expect(offerTexts).toEqual({
    title: ro.offerPage.title,
    titleFrom: ro.offerPage.titleFrom,
    description: ro.offerPage.description,
  });
});
