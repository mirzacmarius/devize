import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { signInRedirect } from "./redirects";

const SITE = "https://devize-app.orvibo.workers.dev";
// Another address the app answers at, such as a domain it moves to.
const APP = "https://app.devize.example";

beforeEach(() => {
  process.env.SITE_URL = `${SITE}/`;
});

afterEach(() => {
  delete process.env.SITE_URL;
  delete process.env.AUTH_REDIRECT_ORIGINS;
});

describe("signInRedirect", () => {
  test("sends a path or query to SITE_URL, as Convex Auth does", () => {
    expect(signInRedirect("/estimates?firm=1")).toBe(
      `${SITE}/estimates?firm=1`,
    );
    expect(signInRedirect("?next=%2F")).toBe(`${SITE}?next=%2F`);
    expect(signInRedirect(`${SITE}/invite/x`)).toBe(`${SITE}/invite/x`);
  });

  test("sends someone back to another address once its origin is listed", () => {
    expect(() => signInRedirect(`${APP}/estimates`)).toThrow(/redirectTo/);
    process.env.AUTH_REDIRECT_ORIGINS = ` http://localhost:3000, ${APP}/ `;
    expect(signInRedirect(`${APP}/estimates`)).toBe(`${APP}/estimates`);
    expect(signInRedirect(APP)).toBe(APP);
    expect(signInRedirect(`${APP}?code=1`)).toBe(`${APP}?code=1`);
    expect(signInRedirect("http://localhost:3000/")).toBe(
      "http://localhost:3000/",
    );
  });

  test("refuses sites that only start like an allowed one", () => {
    process.env.AUTH_REDIRECT_ORIGINS = APP;
    for (const address of [
      `${APP}@attacker.example/`,
      `${APP}.attacker.example/`,
      `${APP}:8443/`,
      `${APP}\\@attacker.example`,
      `${SITE}.attacker.example/`,
      `https://attacker.example/?${SITE}`,
      "http://app.devize.example/",
    ]) {
      expect(() => signInRedirect(address)).toThrow(/redirectTo/);
    }
  });

  test("ignores entries that aren't bare origins, rather than allowing more", () => {
    // A path would read as a prefix; "*" or an empty entry as everything.
    process.env.AUTH_REDIRECT_ORIGINS = `${APP}/app, *, , https://`;
    expect(() => signInRedirect(`${APP}/app/estimates`)).toThrow(/redirectTo/);
    expect(() => signInRedirect("https://attacker.example/")).toThrow(
      /redirectTo/,
    );
  });

  test("names the missing variable instead of sending anyone anywhere", () => {
    delete process.env.SITE_URL;
    expect(() => signInRedirect("/")).toThrow(/SITE_URL/);
  });
});
