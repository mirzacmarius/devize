import { romanianDate } from "../../lib/dates";

const HOUR_MS = 60 * 60 * 1000;

/**
 * The first moment of the day or month, in Romania's time, that holds
 * `timestamp`: midnight there is 22:00 or 21:00 UTC the day before.
 */
function startOf(timestamp: number, length: 7 | 10): number {
  const label = romanianDate(timestamp).slice(0, length);
  const [year, month, day] = [
    Number(label.slice(0, 4)),
    Number(label.slice(5, 7)),
    length === 10 ? Number(label.slice(8, 10)) : 1,
  ];
  const midnightUtc = Date.UTC(year, month - 1, day);
  for (const offset of [3, 2]) {
    const start = midnightUtc - offset * HOUR_MS;
    if (
      romanianDate(start).slice(0, length) === label &&
      romanianDate(start - 1).slice(0, length) !== label
    ) {
      return start;
    }
  }
  return midnightUtc - 2 * HOUR_MS;
}

export function romanianDayStart(timestamp: number): number {
  return startOf(timestamp, 10);
}

export function romanianMonthStart(timestamp: number): number {
  return startOf(timestamp, 7);
}
