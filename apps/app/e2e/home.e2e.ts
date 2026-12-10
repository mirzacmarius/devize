import { expect, test } from "./support/test";

// One address for the website and the app (ADR 0057): "/" is the app for a
// browser with a session and the website for everyone else.

const siteHeading = "Devizul corect, cu prețurile de azi.";

test.describe("signed out", () => {
  test.use({ account: "none" });

  test("/ is the website, whose link leads to signing in", async ({ page }) => {
    const response = await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: siteHeading }),
    ).toBeVisible();
    // The same address answers two pages: no cache may keep one for both.
    expect(response?.headers()["cache-control"]).toBe("no-cache");
    expect(response?.headers().vary).toMatch(/Cookie/);

    await page
      .getByRole("banner")
      .getByRole("link", { name: "Intră în aplicație" })
      .click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
  });
});

test("signed in, / is the app and the website stays at /home", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Acasă" }),
  ).toBeVisible();

  await page.goto("/home");
  await expect(
    page.getByRole("heading", { level: 1, name: siteHeading }),
  ).toBeVisible();
});
