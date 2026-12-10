import { describe, expect, test } from "bun:test";
import { username } from "./validators";

describe("username", () => {
  test("is stored in lower case without surrounding spaces", () => {
    expect(username("  Marius ")).toBe("marius");
  });

  test("counts its length after trimming", () => {
    expect(username("  ab  ")).toBeUndefined();
    expect(username("a".repeat(32))).toBe("a".repeat(32));
    expect(username("a".repeat(33))).toBeUndefined();
  });

  test("only allows letters and digits", () => {
    expect(username("ana-maria")).toBeUndefined();
    expect(username("ana maria")).toBeUndefined();
    expect(username("constructii2026")).toBe("constructii2026");
  });
});
