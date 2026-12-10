import { test as base, expect } from "@playwright/test";
import { Backend, type Person, signedInStorage } from "./backend";

type Options = {
  /**
   * Who the page belongs to: nobody (signed out), someone who just made an
   * account ("new": no username, no firm yet), or someone with a firm.
   */
  account: "none" | "new" | "firm";
};

type Fixtures = {
  /** The person the page is signed in as. */
  person: Person;
  signedIn: Person | undefined;
};

type WorkerFixtures = { backend: Backend };

export const test = base.extend<Options & Fixtures, WorkerFixtures>({
  account: ["firm", { option: true }],
  backend: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures a fixture needs from its first parameter.
    async ({}, use) => {
      await use(new Backend());
    },
    { scope: "worker" },
  ],
  signedIn: async ({ backend, account }, use) => {
    await use(
      account === "none"
        ? undefined
        : await backend.newPerson(
            account === "new" ? { username: false, firm: false } : {},
          ),
    );
  },
  person: async ({ signedIn }, use) => {
    if (!signedIn) {
      throw new Error('This test is signed out (account: "none").');
    }
    await use(signedIn);
  },
  // Signed in from the first page: the session is in the browser's storage
  // before the app starts, as after signing in once.
  storageState: async ({ signedIn, backend, baseURL }, use) => {
    if (!signedIn || !baseURL) {
      await use(undefined);
      return;
    }
    const tokens = await backend.session(signedIn.userId);
    await use(signedInStorage(baseURL, backend.url, tokens));
  },
});

export { expect };
