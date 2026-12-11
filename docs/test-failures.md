# Test failures we fixed

Marius's CI plan (10 December 2026) keeps fewer tests only on evidence. Until 25 December 2026, every test failure fixed in a pull request gets a row here, with its kind:

- **Caught regression**: the test stopped a real bug from reaching main.
- **Change detector**: the test failed only because the code changed on purpose, and was fixed by changing the test to match.
- **Test bug**: the test failed on correct code (a timeout, a leak, an order it leaned on). Fix it at its cause; never retry it, skip it or widen its timeout.

On 25 December the test files whose failures were all change detectors are deleted, and what they did is banned in AGENTS.md. Tests for authorization, privacy, migrations or concurrency are never deleted, whatever their rows say.

| Date       | PR   | Test                                                                               | Kind              | What happened                                                                                                                                                                       |
| ---------- | ---- | ---------------------------------------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-11 | #120 | `tooling/ci/run.test.ts` › compares the time with its limit                        | Test bug          | Hit Bun's 5 s timeout on the iMac at load 27–30: each run started some twenty perl, awk and tail processes. The check runner moved to TypeScript and its tests to made-up outcomes. |
| 2026-12-11 | #124 | `apps/web/src/lib/session-hint.test.ts` › the site reads the cookie the app writes | Caught regression | A probe, on purpose: the app renamed its session cookie and the site didn't. The pre-push selection missed it; the gate's full suite went red. Not merged.                          |
