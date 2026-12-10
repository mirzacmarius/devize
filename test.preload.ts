// Loaded before every test file (bunfig.toml [test] preload). After each test
// it puts back what tests change on the process, so no test sees another's
// leftovers whatever order they run in (`bun test --randomize`).
import { afterEach, setSystemTime } from "bun:test";

// Tests never reach the network. A test that talks to a server installs a fake
// fetch; anything else, such as an email a finished test scheduled, fails here
// instead of calling a real API.
const offline = (async (input: string | URL | Request) => {
  const url = input instanceof Request ? input.url : String(input);
  throw new Error(
    `A test called fetch(${url}) with no fake fetch installed: tests never reach the network.`,
  );
}) as unknown as typeof fetch;
globalThis.fetch = offline;

const environment = { ...process.env };

afterEach(() => {
  globalThis.fetch = offline;
  setSystemTime();
  for (const name of Object.keys(process.env)) {
    if (!(name in environment)) {
      delete process.env[name];
    }
  }
  Object.assign(process.env, environment);
});
