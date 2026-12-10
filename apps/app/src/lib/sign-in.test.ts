import { expect, test } from "bun:test";
import { TURNSTILE_ACTION as backendAction } from "@devize/backend/convex/emailSignIn";
import { TURNSTILE_ACTION } from "./sign-in";

// Cloudflare stamps each token with the page's action, and Convex refuses a
// token for any other: a typo here would refuse every email sign-in.
test("the sign-in page asks Turnstile for the action Convex accepts", () => {
  expect(TURNSTILE_ACTION).toBe(backendAction);
});
