import { readFile } from "node:fs/promises";
import type { Download, Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import {
  addCustomItem,
  addNormItem,
  newEstimate,
  type Person,
  publishedNorm,
} from "./support/backend";
import { expect, test } from "./support/test";

/** A Deviz with labour, materials and an article of the firm's own. */
async function tenderEstimate(person: Person) {
  const normId = await publishedNorm(person, {
    code: "FIR-TEN-01",
    title: "Tencuială de var-ciment pe pereți",
    unit: "mp",
    resources: [
      {
        kind: "material",
        name: "Mortar var-ciment",
        unit: "kg",
        quantity: 18,
        referencePrice: 0.6,
      },
      {
        kind: "labor",
        name: "Tencuitor",
        unit: "ora",
        quantity: 0.9,
        referencePrice: 40,
      },
    ],
  });
  const estimateId = await newEstimate(person, "Reabilitare școală");
  await addNormItem(person, estimateId, normId, 120);
  await addCustomItem(person, estimateId, {
    title: "Schelă metalică",
    unit: "luna",
    quantity: 1,
    price: 1800,
  });
  return estimateId;
}

async function saved(download: Download) {
  return await readFile(await download.path());
}

async function downloadFrom(page: Page, click: () => Promise<void>) {
  const download = page.waitForEvent("download");
  await click();
  return await download;
}

test("the client's Deviz downloads as a PDF and as Excel", async ({
  page,
  person,
}) => {
  const estimateId = await tenderEstimate(person);
  await page.goto(`/estimates/${estimateId}`);
  await page.getByRole("button", { name: "Documente", exact: true }).click();

  const pdf = await downloadFrom(page, () =>
    page.getByRole("button", { name: "Descarcă devizul în PDF" }).click(),
  );
  expect(pdf.suggestedFilename()).toBe("DVZ-0001 Reabilitare școală.pdf");
  const document = await PDFDocument.load(await saved(pdf));
  expect(document.getTitle()).toBe("DVZ-0001 · Reabilitare școală");
  expect(document.getAuthor()).toBe(person.firmName);
  expect(document.getPageCount()).toBeGreaterThanOrEqual(1);

  const excel = await downloadFrom(page, () =>
    page.getByRole("button", { name: "Descarcă devizul în Excel" }).click(),
  );
  expect(excel.suggestedFilename()).toBe("DVZ-0001 Reabilitare școală.xlsx");
  const files = unzipSync(new Uint8Array(await saved(excel)));
  const strings = Object.entries(files)
    .filter(([name]) => name.startsWith("xl/"))
    .map(([, bytes]) => strFromU8(bytes))
    .join("\n");
  expect(strings).toContain("Reabilitare școală");
  expect(strings).toContain("Tencuială de var-ciment pe pereți");
  expect(strings).toContain("Schelă metalică");
});

test("the official forms download as one PDF, each from a new page", async ({
  page,
  person,
}) => {
  const estimateId = await tenderEstimate(person);
  await page.goto(`/estimates/${estimateId}`);
  await page.getByRole("button", { name: "Documente", exact: true }).click();
  await page.getByRole("button", { name: "Alege", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Formulare oficiale" });

  // The offer form, F1, F2, F3 and C6–C9 are on; C5 too.
  const c5 = sheet.getByRole("switch", {
    name: "C5 · Lista cantităților de lucrări, detaliată",
  });
  await c5.click();
  await expect(c5).toBeChecked();
  const chosen = await sheet.getByRole("switch", { checked: true }).count();
  // "Cu prețuri și valori" is a switch too.
  const forms = chosen - 1;
  expect(forms).toBe(9);

  await sheet
    .getByRole("textbox", { name: "Valabilitatea ofertei (zile)" })
    .fill("90");
  await sheet
    .getByRole("textbox", { name: "Beneficiar" })
    .fill("Primăria Comunei Test");

  const pdf = await downloadFrom(page, () =>
    sheet.getByRole("button", { name: "Descarcă PDF" }).click(),
  );
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  const document = await PDFDocument.load(await saved(pdf));
  expect(document.getPageCount()).toBeGreaterThanOrEqual(forms);

  // The sheet closes with the download; it opens again as it was left.
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: "Alege", exact: true }).click();
  await expect(c5).toBeChecked();
  const excel = await downloadFrom(page, () =>
    sheet.getByRole("button", { name: "Descarcă Excel" }).click(),
  );
  expect(excel.suggestedFilename()).toMatch(/\.xlsx$/);
  const files = unzipSync(new Uint8Array(await saved(excel)));
  const sheets = Object.keys(files).filter((name) =>
    /^xl\/worksheets\/sheet\d+\.xml$/.test(name),
  );
  expect(sheets.length).toBe(forms);
  const workbook = strFromU8(files["xl/workbook.xml"] ?? new Uint8Array());
  for (const form of ["F1", "F2", "F3", "C5", "C6", "C7", "C8", "C9"]) {
    expect(workbook).toContain(form);
  }
});
