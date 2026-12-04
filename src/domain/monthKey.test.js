import { describe, expect, it } from "vitest";
import { formatMonthKey, shiftMonthKey } from "./monthKey";

describe("formatMonthKey", () => {
  it("ゼロ埋めして YYYY-MM にする", () => {
    expect(formatMonthKey(new Date(2026, 0, 15))).toBe("2026-01");
    expect(formatMonthKey(new Date(2026, 11, 1))).toBe("2026-12");
  });
});

describe("shiftMonthKey", () => {
  it("月を前後にずらす", () => {
    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
    expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
    expect(shiftMonthKey("2026-06", 0)).toBe("2026-06");
    expect(shiftMonthKey("2026-06", -12)).toBe("2025-06");
  });
});
