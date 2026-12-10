import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sessionHintCookie } from "./session-hint";

// With another name here, the site's "/" links would open the site again
// for someone signed in, instead of the app.
test("the site reads the cookie the app writes", () => {
  const app = readFileSync(
    join(import.meta.dirname, "../../../app/src/lib/session-hint.ts"),
    "utf8",
  );
  expect(app).toContain(
    `export const sessionHintCookie = "${sessionHintCookie}";`,
  );
});
