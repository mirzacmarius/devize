import type { Page } from "@playwright/test";
import { newEstimate, type Person } from "./support/backend";
import { expect, test } from "./support/test";

/**
 * Replays of what the front-end spec measures: a cold entry, warm
 * navigation, typing while a list searches. Each test notes its numbers in
 * the report (annotations) and holds them to the spec's targets.
 *
 * `E2E_THROTTLE=1` replays them on a slow phone: 150 ms more per request,
 * 1.6 Mbps and a CPU 4× slower. Then only the targets meant for a phone
 * hold: the page's content within 2.5 s and input answered within 200 ms.
 * wrangler dev doesn't compress what it serves, unlike Cloudflare, so a
 * throttled cold entry here is slower than the real one.
 */
const throttled = process.env.E2E_THROTTLE === "1";

const target = {
  /** The Devize list's rows on screen, from the start of the navigation. */
  coldEntryMs: 2500,
  /** A page already visited, on screen after the click (cached navigation). */
  cachedNavigationMs: 200,
  /** The longest a key press waits for the screen (INP). */
  inputMs: 200,
};

/**
 * Watches the page from its first byte: when a text first shows, when the
 * last click or key press happened, and how long each input event took.
 */
async function watch(page: Page) {
  await page.addInitScript(() => {
    const marks = {
      text: "",
      shown: 0,
      lastInput: 0,
      events: [] as number[],
    };
    Object.assign(window, { __e2e: marks });
    const look = () => {
      if (
        marks.text &&
        !marks.shown &&
        document.body?.textContent?.includes(marks.text)
      ) {
        marks.shown = performance.now();
      }
    };
    new MutationObserver(look).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    for (const type of ["pointerdown", "keydown"]) {
      addEventListener(type, () => (marks.lastInput = performance.now()), {
        capture: true,
      });
    }
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) marks.events.push(entry.duration);
    }).observe({
      type: "event",
      buffered: true,
      // Event Timing's option, which TypeScript's DOM types lack.
      durationThreshold: 16,
    } as PerformanceObserverInit);
  });
  if (throttled) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
}

type Marks = {
  text: string;
  shown: number;
  lastInput: number;
  events: number[];
};

/** Starts looking for `text`, which must not be on screen yet. */
async function lookFor(page: Page, text: string) {
  await page.evaluate((text) => {
    const marks = (window as unknown as { __e2e: Marks }).__e2e;
    marks.text = text;
    marks.shown = 0;
    marks.events = [];
  }, text);
}

async function marks(page: Page): Promise<Marks> {
  return await page.evaluate(
    () => (window as unknown as { __e2e: Marks }).__e2e,
  );
}

function note(name: string, ms: number) {
  test.info().annotations.push({
    type: throttled ? `${name} (throttled)` : name,
    description: `${Math.round(ms)} ms`,
  });
}

/** Sixty Devize, so the list has a page of rows and more to search. */
async function manyEstimates(person: Person) {
  for (let i = 1; i <= 60; i++) {
    await newEstimate(person, `Renovare apartament ${i}`);
  }
}

const lastRow = /^Renovare apartament 60(\s|$)/;

test("cold entry: the Devize list opens with its rows", async ({
  page,
  person,
}) => {
  await manyEstimates(person);
  await watch(page);
  await page.addInitScript(() => {
    // Before the app's first byte, so the first row's moment is caught.
    (window as unknown as { __e2e: Marks }).__e2e.text =
      "Renovare apartament 60";
  });
  await page.goto("/estimates");
  await expect(page.getByRole("link", { name: lastRow })).toBeVisible();
  const { shown } = await marks(page);
  const lcp = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new PerformanceObserver((list) => {
          resolve(list.getEntries().at(-1)?.startTime ?? 0);
        }).observe({ type: "largest-contentful-paint", buffered: true });
      }),
  );
  note("rows on screen", shown);
  note("largest contentful paint", lcp);
  if (!throttled) {
    expect(shown).toBeLessThanOrEqual(target.coldEntryMs);
  }
});

test("warm navigation: to Clienți and back to Devize", async ({
  page,
  person,
}) => {
  await manyEstimates(person);
  await watch(page);
  await page.goto("/estimates");
  await expect(page.getByRole("link", { name: lastRow })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Navigație principală" });

  // A page not seen yet: its code loads on intent, as the pointer comes.
  await lookFor(page, "Încă nu ai clienți");
  const clients = nav.getByRole("link", { name: "Clienți" });
  await clients.hover();
  await clients.click();
  await expect(page.getByText("Încă nu ai clienți")).toBeVisible();
  const first = await marks(page);
  note("to Clienți, first time", first.shown - first.lastInput);

  // Back to a page already seen: its code and data are at hand.
  await lookFor(page, "Renovare apartament 60");
  await nav.getByRole("link", { name: "Devize" }).click();
  await expect(page.getByRole("link", { name: lastRow })).toBeVisible();
  const back = await marks(page);
  const cached = back.shown - back.lastInput;
  note("back to Devize (cached)", cached);
  if (!throttled) {
    expect(cached).toBeLessThanOrEqual(target.cachedNavigationMs);
  }
});

test("typing while the Devize list searches", async ({ page, person }) => {
  await manyEstimates(person);
  await watch(page);
  await page.goto("/estimates");
  await expect(page.getByRole("link", { name: lastRow })).toBeVisible();

  await page
    .getByRole("searchbox", { name: "Caută lucrare sau număr" })
    .click();
  await lookFor(page, "");
  await page.keyboard.type("apartament 42", { delay: 60 });
  await expect(
    page.getByRole("link", { name: /^Renovare apartament/ }).first(),
  ).toHaveAccessibleName(/^Renovare apartament 42(\s|$)/);
  const { events } = await marks(page);
  const slowest = Math.max(0, ...events);
  note("slowest key press", slowest);
  expect(slowest).toBeLessThanOrEqual(target.inputMs);
});
