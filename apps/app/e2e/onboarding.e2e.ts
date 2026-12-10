import { expect, test } from "./support/test";

test.describe("someone who just signed up", () => {
  test.use({ account: "new" });

  test("picks a username, creates the firm and lands on Devize", async ({
    page,
    person,
  }) => {
    await page.goto("/estimates");
    // Every page sends them to the first step until they have a username.
    await expect(page).toHaveURL(/\/onboarding$/);
    const username = page.getByRole("textbox", { name: "Nume de utilizator" });
    await username.fill("x");
    await page.getByRole("button", { name: "Continuă" }).click();
    // The error is announced, and read again with the field.
    await expect(username).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert")).toContainText(
      "Folosește între 3 și 32",
    );
    await expect(username).toHaveAccessibleDescription(
      /Folosește între 3 și 32/,
    );
    await username.fill(person.username);
    await page.getByRole("button", { name: "Continuă" }).click();

    await expect(page).toHaveURL(/\/onboarding\/firm$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Firma ta" }),
    ).toBeVisible();
    // The terms must be accepted for the firm.
    await page
      .getByRole("textbox", { name: "Numele firmei" })
      .fill("Ionescu Construct SRL");
    await page.getByRole("button", { name: "Creează firma" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Bifează că accepți termenii ca să creezi firma.",
    );
    await page
      .getByRole("checkbox", { name: /Accept, în numele firmei/ })
      .check();
    await page.getByRole("button", { name: "Creează firma" }).click();

    await expect(page).toHaveURL(/\/estimates$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Devize" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Ionescu Construct SRL/ }),
    ).toBeVisible();
  });
});
