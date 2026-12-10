import { describe, expect, test } from "bun:test";
import { romanianDayStart, romanianMonthStart } from "./time";

describe("Romanian day and month starts", () => {
  test("winter: midnight in Romania is 22:00 UTC the day before", () => {
    const noon = Date.parse("2026-12-10T12:00:00Z");
    expect(new Date(romanianDayStart(noon)).toISOString()).toBe(
      "2026-12-09T22:00:00.000Z",
    );
    expect(new Date(romanianMonthStart(noon)).toISOString()).toBe(
      "2026-11-30T22:00:00.000Z",
    );
  });

  test("summer: 21:00 UTC, and late evening UTC is already tomorrow", () => {
    const late = Date.parse("2026-07-31T21:30:00Z");
    expect(new Date(romanianDayStart(late)).toISOString()).toBe(
      "2026-07-31T21:00:00.000Z",
    );
    expect(new Date(romanianMonthStart(late)).toISOString()).toBe(
      "2026-07-31T21:00:00.000Z",
    );
  });
});
