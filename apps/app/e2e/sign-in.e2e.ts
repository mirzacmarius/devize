import type { Page } from "@playwright/test";
import type { Backend } from "./support/backend";
import { expect, test } from "./support/test";

/**
 * Stands in for the email with the sign-in code, the one thing a test can't
 * receive. The page's request for a code (Convex Auth's signIn action with an
 * address and no code) gets the answer Convex gives once it has sent one,
 * while the test puts a code it knows where Convex Auth looks for the one it
 * would have emailed. Everything else, checking the code included, goes to
 * the backend as it is.
 */
async function interceptCodeEmails(page: Page, backend: Backend) {
  const codes = new Map<string, string>();
  await page.routeWebSocket(/\/api\/[^/]+\/sync$/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      const request = JSON.parse(String(message)) as {
        type: string;
        requestId: number;
        udfPath?: string;
        args?: Array<{ params?: { email?: string; code?: string } }>;
      };
      const params = request.args?.[0]?.params;
      const asksForCode =
        request.type === "Action" &&
        /^auth(\.js)?:signIn$/.test(request.udfPath ?? "") &&
        typeof params?.email === "string" &&
        params.code === undefined;
      if (!asksForCode || !params?.email) {
        server.send(message);
        return;
      }
      const email = params.email;
      void (async () => {
        const account = await backend.createAccount(email);
        codes.set(email, await backend.plantSignInCode({ ...account, email }));
        socket.send(
          JSON.stringify({
            type: "ActionResponse",
            requestId: request.requestId,
            success: true,
            result: { started: true },
            logLines: [],
          }),
        );
      })();
    });
    server.onMessage((message) => socket.send(message));
  });
  return {
    codeFor(email: string): string {
      const code = codes.get(email);
      if (!code) throw new Error(`No code was asked for ${email}`);
      return code;
    },
  };
}

test.describe("signing in", () => {
  test.use({ account: "none" });

  test("a page asked for signed out goes to sign in, then back to it", async ({
    page,
    backend,
  }) => {
    const person = await backend.newPerson({ firm: "Ionescu Construct SRL" });
    const email = await interceptCodeEmails(page, backend);

    await page.goto("/invoices");
    await expect(page).toHaveURL(/\/login\?next=%2Finvoices$/);
    await expect(
      page.getByRole("heading", { name: "Intră în cont" }),
    ).toBeVisible();

    const address = page.getByRole("textbox", { name: "Email" });
    await address.fill("nu-e-o-adresa");
    await page.getByRole("button", { name: "Primește codul pe email" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Scrie o adresă de email validă.",
    );

    // Typed in capitals, the address is the account's all the same.
    await address.fill(person.email.toUpperCase());
    await page.getByRole("button", { name: "Primește codul pe email" }).click();
    await expect(
      page.getByText(`Am trimis un cod de 8 cifre la ${person.email}.`),
    ).toBeVisible();

    const code = page.getByRole("textbox", { name: "Codul din email" });
    await code.fill("00000000");
    await page.getByRole("button", { name: "Intră în cont" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Codul nu e bun sau a expirat. Verifică-l sau cere altul.",
    );

    // Spaces and dashes pasted with the code don't count.
    const digits = email.codeFor(person.email);
    await code.fill(`${digits.slice(0, 4)} ${digits.slice(4)}`);
    await page.getByRole("button", { name: "Intră în cont" }).click();

    await expect(page).toHaveURL(/\/invoices$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Facturi" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Ionescu Construct SRL/ }),
    ).toBeVisible();
  });

  test("a new address starts the sign-up steps", async ({ page, backend }) => {
    const email = await interceptCodeEmails(page, backend);
    const address = `e2e-new-${Date.now()}@example.com`;

    await page.goto("/login");
    await page.getByRole("textbox", { name: "Email" }).fill(address);
    await page.getByRole("button", { name: "Primește codul pe email" }).click();
    await expect(page.getByText("Am trimis un cod")).toBeVisible();
    await page
      .getByRole("textbox", { name: "Codul din email" })
      .fill(email.codeFor(address));
    await page.getByRole("button", { name: "Intră în cont" }).click();

    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Bun venit!" }),
    ).toBeVisible();
  });
});

test.describe("signed in", () => {
  test("the sign-in page sends you on, and signing out comes back to it", async ({
    page,
    person,
  }) => {
    await page.goto("/login?next=%2Fcatalog");
    await expect(page).toHaveURL(/\/catalog$/);

    await page.getByRole("button", { name: "Meniul contului" }).click();
    await expect(page.getByRole("menu")).toContainText(person.email);
    await page.getByRole("menuitem", { name: "Deconectare" }).click();
    // The sign-in page itself, with nothing to go back to: the next sign-in
    // doesn't pass through onboarding.
    await expect(page).toHaveURL(/\/login$/);
    // The cookie that opens the app at "/" goes with the session.
    expect(
      (await page.context().cookies()).map((cookie) => cookie.name),
    ).not.toContain("devize-session");
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Devizul corect, cu prețurile de azi.",
      }),
    ).toBeVisible();

    // The session is gone: a page that needs one asks to sign in again.
    await page.goto("/estimates");
    await expect(page).toHaveURL(/\/login\?next=%2Festimates$/);
  });
});
