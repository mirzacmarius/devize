import { describe, expect, test } from "bun:test";
import { isPublicPath } from "./public-paths";

// The route guard (routes/__root.tsx) lets these through without a session.
// A page wrongly listed here opens without sign-in; one missing from here
// sends a firm's client to a sign-in page they have no account for.
describe("pages open without signing in", () => {
  test("the sign-in page, the legal documents, an Ofertă's link and a presentation", () => {
    for (const path of [
      "/login",
      "/login/",
      "/termeni",
      "/acord-prelucrare-date",
      "/confidentialitate",
      "/o/abc123",
      "/o/abc123/",
      "/prezentare/abc123",
    ]) {
      expect(isPublicPath(path)).toBe(true);
    }
  });

  test("nothing else, not even an address that starts like one of them", () => {
    for (const path of [
      "/",
      "/estimates",
      "/settings",
      "/onboarding",
      "/invite/abc",
      "/claim/abc",
      "/o",
      "/o/",
      "/o/abc/edit",
      "/login-help",
      "/termeni/x",
      "/oferte/abc",
      "/prezentare",
      "/prezentare/abc/x",
    ]) {
      expect(isPublicPath(path)).toBe(false);
    }
  });
});
