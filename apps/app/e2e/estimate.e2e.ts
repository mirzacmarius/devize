import type { Page } from "@playwright/test";
import { addNormItem, newEstimate, publishedNorm } from "./support/backend";
import { expect, test } from "./support/test";

/** The Recapitulație row `name`'s value, as the page shows it. */
function recapValue(page: Page, name: string) {
  return page
    .getByRole("table", { name: "Recapitulația devizului, în lei" })
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name, exact: true }) })
    .getByRole("cell")
    .last();
}

test("a firm's norm goes from the catalog into a Deviz", async ({ page }) => {
  // The firm writes a norm of its own and publishes it.
  await page.goto("/catalog/new");
  await page.getByRole("textbox", { name: "Cod" }).fill("FIR-FAI-01");
  await page.getByRole("combobox", { name: "U.M." }).first().fill("mp");
  await page
    .getByRole("textbox", { name: "Denumire" })
    .fill("Placare cu faianță pe pereți");
  const resources = page.getByRole("listitem");
  await resources
    .nth(0)
    .getByRole("textbox", { name: "Resursă" })
    .fill("Adeziv flexibil");
  await resources.nth(0).getByRole("combobox", { name: "U.M." }).fill("kg");
  await resources.nth(0).getByRole("textbox", { name: "Consum" }).fill("5");
  await resources
    .nth(0)
    .getByRole("textbox", { name: "Preț ref. (lei)" })
    .fill("3,20");
  await page.getByRole("button", { name: "Adaugă resursă" }).click();
  await resources.nth(1).getByRole("combobox", { name: "Tip" }).click();
  await page.getByRole("option", { name: "Manoperă" }).click();
  await resources
    .nth(1)
    .getByRole("textbox", { name: "Resursă" })
    .fill("Faianțar");
  await resources.nth(1).getByRole("combobox", { name: "U.M." }).fill("ore");
  await resources.nth(1).getByRole("textbox", { name: "Consum" }).fill("0,8");
  await resources
    .nth(1)
    .getByRole("textbox", { name: "Preț ref. (lei)" })
    .fill("45");
  await expect(page.getByText("Cost de referință: 52,00 lei/mp")).toBeVisible();
  await page.getByRole("button", { name: "Salvează ciorna" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "FIR-FAI-01" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Publică" }).click();
  await page
    .getByRole("dialog", { name: "Publici FIR-FAI-01?" })
    .getByRole("button", { name: "Publică" })
    .click();
  await expect(
    page.locator("header").getByText("Publicată", { exact: true }),
  ).toBeVisible();

  // A new Deviz, from the list.
  await page
    .getByRole("navigation", { name: "Navigație principală" })
    .getByRole("link", { name: "Devize" })
    .click();
  await page.getByRole("button", { name: "Deviz nou" }).click();
  const dialog = page.getByRole("dialog", { name: "Deviz nou" });
  await dialog.getByRole("textbox", { name: "Lucrarea" }).fill("Renovare baie");
  await dialog.getByRole("button", { name: "Creează devizul" }).click();
  await expect(page).toHaveURL(/\/estimates\/[a-z0-9]+$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Renovare baie" }),
  ).toBeVisible();
  await expect(page.getByText(/^Ciornă · DVZ-0001/)).toBeVisible();

  // The norm, found by its code, 12 mp of it.
  await page
    .getByRole("button", { name: "Adaugă din catalog" })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: "Adaugă din catalog" });
  await sheet.getByRole("searchbox").fill("FIR-FAI");
  await sheet
    .getByRole("button", { name: /Placare cu faianță pe pereți FIR-FAI-01/ })
    .click();
  await sheet.getByRole("textbox", { name: "Cantitate" }).fill("12");
  await sheet.getByRole("button", { name: "Adaugă în deviz" }).click();
  await expect(sheet.getByText("Un articol în deviz")).toBeVisible();
  await sheet.getByRole("button", { name: "Gata" }).click();

  // 12 × (5 kg × 3,20 + 0,8 h × 45): CAM 2,25% of labour, 10% indirect,
  // 5% profit, then 21% VAT.
  await expect(recapValue(page, "Materiale")).toHaveText("192,00");
  await expect(recapValue(page, "Manoperă")).toHaveText("432,00");
  await expect(recapValue(page, "CAM")).toHaveText("9,72");
  await expect(recapValue(page, "Total fără TVA")).toHaveText("731,94");
  await expect(recapValue(page, "Total cu TVA")).toHaveText("885,65");
});

// The same Deviz as the test above ends with, made through the backend: one
// long test was the slowest thing the gate ran, and half its time-out.
test("the Recapitulație follows every change to the Deviz", async ({
  page,
  person,
}) => {
  const normId = await publishedNorm(person, {
    code: "FIR-FAI-01",
    title: "Placare cu faianță pe pereți",
    unit: "mp",
    resources: [
      {
        kind: "material",
        name: "Adeziv flexibil",
        unit: "kg",
        quantity: 5,
        referencePrice: 3.2,
      },
      {
        kind: "labor",
        name: "Faianțar",
        unit: "ore",
        quantity: 0.8,
        referencePrice: 45,
      },
    ],
  });
  const estimateId = await newEstimate(person, "Renovare baie");
  await addNormItem(person, estimateId, normId, 12);
  await page.goto(`/estimates/${estimateId}`);
  await expect(recapValue(page, "Materiale")).toHaveText("192,00");
  await expect(recapValue(page, "Manoperă")).toHaveText("432,00");

  // 15 mp instead.
  await page
    .getByRole("button", {
      name: "Acțiuni pentru Placare cu faianță pe pereți",
    })
    .click();
  await page.getByRole("menuitem", { name: "Modifică" }).click();
  const item = page.getByRole("dialog", { name: "Modifică articolul" });
  await item.getByRole("textbox", { name: "Cantitate" }).fill("15");
  await item.getByRole("button", { name: "Salvează" }).click();
  await expect(item).toBeHidden();
  await expect(recapValue(page, "Materiale")).toHaveText("240,00");
  await expect(recapValue(page, "Manoperă")).toHaveText("540,00");

  // The tiler costs 50 lei an hour in this Deviz; the norm stays as it was.
  await page
    .getByRole("button", { name: /^1 Placare cu faianță pe pereți/ })
    .click();
  const price = page.getByRole("textbox", { name: "Prețul pentru Faianțar" });
  // Focused, the field shows the plain number to type over.
  await price.click();
  await expect(price).toHaveValue("45");
  await price.fill("50");
  await price.press("Enter");
  await expect(recapValue(page, "Manoperă")).toHaveText("600,00");

  // An article of its own: a container for the rubble.
  await page.getByRole("button", { name: "Alte feluri de a adăuga" }).click();
  await page.getByRole("menuitem", { name: "Articol propriu" }).click();
  const custom = page.getByRole("dialog", { name: "Articol propriu" });
  await custom
    .getByRole("textbox", { name: "Lucrarea" })
    .fill("Evacuare moloz cu container");
  await custom.getByRole("textbox", { name: "U.M." }).fill("buc");
  await custom.getByRole("textbox", { name: "Cantitate" }).fill("1");
  await custom
    .getByRole("textbox", { name: "Preț pe unitate, fără TVA" })
    .fill("450");
  await custom.getByRole("button", { name: "Adaugă în deviz" }).click();
  await expect(custom).toBeHidden();
  await expect(recapValue(page, "Materiale")).toHaveText("690,00");

  // Profit 8% for this Deviz.
  await page.getByRole("button", { name: "Modifică cotele" }).click();
  const markups = page.getByRole("dialog", { name: "Cotele devizului" });
  await markups.getByRole("textbox", { name: "Profit" }).fill("8");
  await markups.getByRole("button", { name: "Salvează" }).click();
  await expect(markups).toBeHidden();
  // Direct: 690 + 600 + 13,50 CAM = 1.303,50; indirect 130,35; profit 8% of
  // 1.433,85 = 114,71; 1.548,56 before VAT, 1.873,76 with 21%.
  await expect(recapValue(page, "Profit")).toHaveText("114,71");
  await expect(recapValue(page, "Total fără TVA")).toHaveText("1.548,56");
  await expect(recapValue(page, "Total cu TVA")).toHaveText("1.873,76");

  // Saved: the same after a reload.
  await page.reload();
  await expect(recapValue(page, "Total cu TVA")).toHaveText("1.873,76");
  await expect(
    page.getByRole("button", { name: /^2 Evacuare moloz cu container/ }),
  ).toBeVisible();
});

/**
 * Holds back what the page sends to Convex while `slow` is on, in order, as a
 * slow connection does, and notes every resource price the page saves.
 */
async function slowSaves(page: Page) {
  const saves: number[] = [];
  const state = { slow: false };
  let queue = Promise.resolve();
  await page.routeWebSocket(/\/api\/[^/]+\/sync$/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      const request = JSON.parse(String(message)) as {
        type: string;
        udfPath?: string;
        args?: Array<{ unitPrice?: number }>;
      };
      const unitPrice = request.args?.[0]?.unitPrice;
      if (
        request.type === "Mutation" &&
        /updateResource$/.test(request.udfPath ?? "") &&
        unitPrice !== undefined
      ) {
        saves.push(unitPrice);
      }
      const wait = state.slow ? 500 : 0;
      queue = queue.then(async () => {
        if (wait) await new Promise((done) => setTimeout(done, wait));
        server.send(message);
      });
    });
    server.onMessage((message) => socket.send(message));
  });
  return { saves, state };
}

test("a price saved with Enter stays saved when its field is entered again before the save arrives", async ({
  page,
  person,
}) => {
  const normId = await publishedNorm(person, {
    code: "FIR-ZID-01",
    title: "Zidărie din blocuri BCA",
    unit: "mc",
    resources: [
      {
        kind: "labor",
        name: "Zidar",
        unit: "ora",
        quantity: 2,
        referencePrice: 40,
      },
    ],
  });
  const estimateId = await newEstimate(person, "Casă P+1");
  await addNormItem(person, estimateId, normId, 10);
  const connection = await slowSaves(page);

  await page.goto(`/estimates/${estimateId}`);
  await page
    .getByRole("button", { name: /^1 Zidărie din blocuri BCA/ })
    .click();
  const price = page.getByRole("textbox", { name: "Prețul pentru Zidar" });
  await price.click();
  await expect(price).toHaveValue("40");
  await price.fill("50");
  connection.state.slow = true;
  await price.press("Enter");
  // Back in the field at once: the save hasn't arrived, so it shows 40.
  await price.click();
  await expect(price).toHaveValue("40");
  // The save arrives while the field is still open, then the person leaves
  // it without typing: that saves nothing, not the 40 it showed.
  await expect(recapValue(page, "Manoperă")).toHaveText("1.000,00");
  connection.state.slow = false;
  await price.press("Tab");
  await expect(price).toHaveValue("50,00");

  await page.reload();
  await expect(recapValue(page, "Manoperă")).toHaveText("1.000,00");
  expect(connection.saves).toEqual([50]);
});
