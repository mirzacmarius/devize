import { randomUUID } from "node:crypto";
import { api } from "@devize/backend/convex/_generated/api.js";
import { expect, test } from "./support/test";

test("a Producător opens the page presenting Devize without an account, and Admin sees it opened", async ({
  page,
  person,
  backend,
  browser,
}) => {
  await backend.grantSuperAdmin(person.email);
  // A made-up firm, unique to this run.
  const name = `Termo Test ${randomUUID().slice(0, 8)}`;
  await person.client.mutation(api.manufacturers.admin.createMany, {
    text: name,
    wave: 0,
  });
  const manufacturers = await person.client.query(
    api.manufacturers.admin.list,
    {},
  );
  const manufacturer = manufacturers.find((row) => row.name === name);
  expect(manufacturer).toBeDefined();

  // The super admin makes the link on the firm's page, to send by hand.
  await page.goto(`/admin/manufacturers/${manufacturer?._id}`);
  await page.getByRole("button", { name: "Fă linkul prezentării" }).click();
  const link = page.getByText(/\/prezentare\/[0-9a-f]{48}$/);
  await expect(link).toBeVisible();
  const address = (await link.textContent()) ?? "";
  await expect(page.getByText(/^Nedeschisă încă\./)).toBeVisible();

  // Someone at the firm opens it, signed in nowhere.
  const visitor = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const firm = await visitor.newPage();
  await firm.goto(address);
  await expect(
    firm.getByRole("heading", { name: `Devize pentru ${name}` }),
  ).toBeVisible();
  await expect(
    firm.getByRole("heading", { name: "Cum funcționează" }),
  ).toBeVisible();
  await expect(
    firm.getByRole("link", { name: "Revendicați profilul" }),
  ).toHaveAttribute("href", `/producers/${manufacturer?._id}`);
  await visitor.close();

  // The firm's page in Admin shows the visit.
  await expect(page.getByText(/^Deschideri: 1, ultima pe/)).toBeVisible();
});
