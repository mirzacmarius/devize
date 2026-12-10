import { addCustomItem, newEstimate } from "./support/backend";
import { expect, test } from "./support/test";

test("the client opens the Ofertă's link without an account, signs it, and the firm sees it accepted", async ({
  page,
  person,
  browser,
  request,
}) => {
  const estimateId = await newEstimate(person, "Renovare baie");
  await addCustomItem(person, estimateId, {
    title: "Demontare faianță veche",
    unit: "mp",
    quantity: 24,
    price: 25,
  });
  await addCustomItem(person, estimateId, {
    title: "Evacuare moloz cu container",
    unit: "buc",
    quantity: 1,
    price: 450,
  });

  // The firm makes the link.
  await page.goto(`/estimates/${estimateId}`);
  await page.getByRole("button", { name: "Creează oferta" }).click();
  const dialog = page.getByRole("dialog", { name: "Link pentru client" });
  await dialog
    .getByRole("textbox", { name: "Mesaj pentru client" })
    .fill("Bună ziua, vă trimit oferta pentru baie.");
  await dialog.getByRole("button", { name: "Creează linkul" }).click();
  const link = page.getByRole("textbox", { name: "Linkul clientului" });
  await expect(link).toHaveValue(/\/o\/[\w-]{20,}$/);
  const address = await link.inputValue();
  await expect(page.getByText(/^Trimis clientului/)).toBeVisible();
  // The Deviz is locked while the client decides.
  await expect(
    page.getByRole("button", { name: "Creează o revizie" }),
  ).toBeVisible();

  // A chat's link preview names the firm (the Worker, from Convex).
  const preview = await request.get(address, {
    headers: { Accept: "text/html", "User-Agent": "WhatsApp/2.24" },
  });
  expect(preview.ok()).toBe(true);
  const html = await preview.text();
  expect(html).toContain(`content="Ofertă de la ${person.firmName}"`);
  expect(html).toContain('content="Renovare baie"');
  expect(preview.headers()["cache-control"]).toBe("no-store");

  // The client, on a phone, signed in nowhere.
  const phone = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const client = await phone.newPage();
  await client.goto(address);
  await expect(
    client.getByRole("heading", { level: 1, name: "Renovare baie" }),
  ).toBeVisible();
  await expect(client.getByRole("banner")).toContainText(person.firmName ?? "");
  await expect(
    client.getByText("Bună ziua, vă trimit oferta pentru baie."),
  ).toBeVisible();
  // 600 + 450 lei of works, 10% indirect, 5% profit, then 21% VAT.
  await expect(client.getByRole("complementary")).toContainText(
    /Total cu TVA\s*1\.467,43 lei/,
  );

  // On a phone, the answer buttons stay in a bar at the bottom too.
  await client.getByRole("button", { name: "Accept oferta" }).last().click();
  const accept = client.getByRole("dialog", { name: "Accepți oferta" });
  await accept.getByRole("textbox", { name: "Numele tău" }).fill("Maria Pop");
  // A signature, drawn with a finger.
  const pad = accept.getByRole("img", { name: "Chenarul pentru semnătură" });
  const box = await pad.boundingBox();
  if (!box) throw new Error("No signature pad");
  await client.mouse.move(box.x + 20, box.y + box.height * 0.6);
  await client.mouse.down();
  for (const [x, y] of [
    [0.25, 0.3],
    [0.4, 0.7],
    [0.55, 0.35],
    [0.7, 0.65],
    [0.85, 0.4],
  ] as const) {
    await client.mouse.move(box.x + box.width * x, box.y + box.height * y, {
      steps: 4,
    });
  }
  await client.mouse.up();
  await expect(accept.getByRole("button", { name: "Șterge" })).toBeEnabled();
  await accept
    .getByRole("checkbox", { name: /Am citit oferta și o accept/ })
    .check();
  await accept.getByRole("button", { name: "Semnează și acceptă" }).click();
  await expect(
    client.getByText(
      `Ai acceptat oferta. Am anunțat firma ${person.firmName}.`,
    ),
  ).toBeVisible();

  // The firm's page knows at once.
  await expect(page.getByText(/^Acceptat de client/)).toBeVisible();
  await phone.close();
});

test("the firm's own look at the link is a preview: nothing it does counts", async ({
  page,
  person,
}) => {
  const estimateId = await newEstimate(person, "Renovare bucătărie");
  await addCustomItem(person, estimateId, {
    title: "Montaj mobilier",
    unit: "buc",
    quantity: 1,
    price: 900,
  });
  await page.goto(`/estimates/${estimateId}`);
  await page.getByRole("button", { name: "Creează oferta" }).click();
  await page
    .getByRole("dialog", { name: "Link pentru client" })
    .getByRole("button", { name: "Creează linkul" })
    .click();
  // It opens in a tab of its own.
  const opened = page.context().waitForEvent("page");
  await page.getByRole("link", { name: "Vezi ca clientul" }).click();
  const preview = await opened;

  await expect(preview).toHaveURL(/\/o\/[\w-]{20,}$/);
  await expect(preview.getByRole("note")).toContainText("Previzualizare");
  await expect(
    preview.getByRole("button", { name: "Accept oferta" }),
  ).toBeDisabled();
  await expect(
    preview.getByRole("button", { name: "Nu accept" }),
  ).toBeDisabled();
});
