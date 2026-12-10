import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import {
  acceptedOffer,
  addCustomItem,
  newClient,
  newEstimate,
} from "./support/backend";
import { expect, test } from "./support/test";

/** The amount a fact of the invoice page shows, such as "Total cu TVA". */
function fact(page: Page, term: string) {
  return page
    .getByRole("term")
    .filter({ hasText: new RegExp(`^${term}$`) })
    .locator("xpath=following-sibling::*[1]");
}

test("the accepted Ofertă is billed: the advance, then the final invoice with the advance taken off", async ({
  page,
  backend,
  person,
}) => {
  const clientId = await newClient(person, {
    kind: "company",
    name: "Beneficiar Test SRL",
    cui: "RO12345674",
    address: "Str. Fabricii 10, Cluj-Napoca, jud. Cluj",
  });
  const estimateId = await newEstimate(person, "Renovare birouri", clientId);
  await addCustomItem(person, estimateId, {
    title: "Zugrăveli lavabile",
    unit: "mp",
    quantity: 100,
    price: 30,
  });
  await acceptedOffer(backend, person, estimateId, {
    depositPercent: 30,
    signer: "Ion Pop",
  });

  // The Deviz offers the advance the Ofertă asked: 30% of 3.465,00 lei.
  await page.goto(`/estimates/${estimateId}`);
  await expect(page.getByText(/^Acceptat de client/)).toBeVisible();
  await page
    .getByRole("button", { name: "Factură de avans 30%" })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Factură (ciornă)" }),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Denumire" })).toHaveValue(
    /^Avans 30% pentru lucrarea „Renovare birouri”/,
  );
  await expect(fact(page, "Total fără TVA")).toHaveText("1.039,50 lei");
  await expect(fact(page, "Total cu TVA")).toHaveText("1.257,80 lei");
  const invoiceUrl = page.url();

  // The firm's own details are missing, so the draft can't be issued yet.
  await expect(page.getByText("4 de rezolvat")).toBeVisible();
  await page.getByRole("button", { name: "Emite factura" }).click();
  const issue = page.getByRole("dialog", { name: "Emite factura" });
  await expect(issue.getByRole("alert")).toContainText(
    "Sunt 4 probleme de rezolvat",
  );
  await issue.getByRole("button", { name: "Închide" }).click();

  // Setări → Firmă.
  await page.goto("/settings/firm");
  await page.getByRole("textbox", { name: "CUI" }).fill("RO76543210");
  await page
    .getByRole("textbox", { name: "Adresa sediului" })
    .fill("Str. Fabricii nr. 12, Cluj-Napoca");
  await page.getByRole("combobox", { name: "Județ" }).click();
  await page.getByRole("option", { name: "Cluj", exact: true }).click();
  await page.getByRole("button", { name: "Salvează" }).click();
  await expect(page.getByText("Datele firmei au fost salvate.")).toBeVisible();
  // The form shows the CUI as the firm keeps it, and nothing unsaved.
  await expect(page.getByRole("textbox", { name: "CUI" })).toHaveValue(
    "76543210",
  );
  await expect(page.getByRole("button", { name: "Salvează" })).toBeHidden();

  // Setări → Facturare: where the client pays.
  await page.getByRole("link", { name: "Facturare" }).click();
  await page
    .getByRole("textbox", { name: "IBAN" })
    .fill("RO49 AAAA 1B31 0075 9384 0000");
  await page.getByRole("textbox", { name: "Banca" }).fill("Banca Exemplu");
  await page.getByRole("textbox", { name: "Capital social (lei)" }).fill("200");
  await page.getByRole("button", { name: "Salvează" }).first().click();
  await expect(
    page.getByText("Datele de facturare au fost salvate."),
  ).toBeVisible();

  // Nothing left to fix: the advance gets the series' first number.
  await page.goto(invoiceUrl);
  await expect(
    page.getByText(/^Totul e în regulă: factura poate fi emisă/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Emite factura" }).click();
  await expect(issue.getByText("DVZ · următorul număr 1")).toBeVisible();
  await issue.getByRole("button", { name: "Emite", exact: true }).click();
  await expect(page.getByText("Factura DVZ-0001 a fost emisă.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/DVZ-0001/);

  const pdf = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descarcă PDF" }).click();
  const download = await pdf;
  expect(download.suggestedFilename()).toMatch(/^Factura-DVZ-0001.*\.pdf$/);
  const document = await PDFDocument.load(
    await readFile(await download.path()),
  );
  expect(document.getPageCount()).toBeGreaterThanOrEqual(1);

  // Back on the Deviz, what's left to bill is the final invoice.
  await page.goto(`/estimates/${estimateId}`);
  await page.getByRole("button", { name: "Factură finală" }).first().click();
  await expect(
    page.getByRole("heading", { name: "Factură (ciornă)" }),
  ).toBeVisible();
  // The works, less the advance already invoiced.
  const lines = page.getByRole("textbox", { name: "Denumire" });
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(1)).toHaveValue(/^Storno avans factura DVZ-0001/);
  await expect(
    page.getByRole("textbox", { name: "Cantitate" }).nth(1),
  ).toHaveValue("-1");
  await expect(fact(page, "Total fără TVA")).toHaveText("2.425,50 lei");
  await expect(fact(page, "Total cu TVA")).toHaveText("2.934,86 lei");
  await page.getByRole("button", { name: "Emite factura" }).click();
  await expect(issue.getByText("DVZ · următorul număr 2")).toBeVisible();
  await issue.getByRole("button", { name: "Emite", exact: true }).click();
  await expect(page.getByText("Factura DVZ-0002 a fost emisă.")).toBeVisible();

  // Nothing left to bill on the Deviz; both invoices in Facturi.
  await page.goto(`/estimates/${estimateId}`);
  await expect(
    page.getByRole("button", { name: "Factură finală" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Facturi" }).first().click();
  await expect(page.getByRole("heading", { name: "Facturi" })).toBeVisible();
  await expect(
    page.getByRole("row", {
      name: /^DVZ-0002 Factură finală .* Emisă 2\.934,86 2\.934,86/,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", {
      name: /^DVZ-0001 Factură de avans .* Emisă 1\.257,80 1\.257,80/,
    }),
  ).toBeVisible();
  await expect(page.getByText("4.192,66", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ciorne" }).click();
  await expect(page.getByText("Nicio factură aici.")).toBeVisible();
});
