import { describe, expect, test } from "vitest";
import {
  cn,
  formatINR,
  formatWeddingDate,
  formatWeddingDateTime,
  formatWeddingTime,
} from "../../src/lib/format";

describe("formatINR", () => {
  test("formats integer paise with Indian digit grouping", () => {
    expect(formatINR(0)).toBe("₹0");
    expect(formatINR(124500000)).toBe("₹12,45,000");
    expect(formatINR(174250000)).toBe("₹17,42,500");
    expect(formatINR(1000000000)).toBe("₹1,00,00,000");
  });

  test("handles fractional paise, explicit showPaise, and negative values", () => {
    expect(formatINR(124500050)).toBe("₹12,45,000.50");
    expect(formatINR(50000, { showPaise: true })).toBe("₹500.00");
    expect(formatINR(50050, { showPaise: false })).toBe("₹501");
    expect(formatINR(-50000)).toBe("-₹500");
  });

  test("rejects non-finite amounts", () => {
    expect(() => formatINR(Number.NaN)).toThrow(RangeError);
    expect(() => formatINR(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("wedding date and time formatting", () => {
  test("formats date-only strings without timezone drift", () => {
    expect(formatWeddingDate("2027-02-14", "Asia/Kolkata")).toBe("14 February 2027");
    expect(formatWeddingDate("2027-02-14", "America/Los_Angeles")).toBe("14 February 2027");
  });

  test("converts UTC timestamps into wedding timezone", () => {
    // 2027-02-14T14:30:00Z is 8:00 PM IST on 14 February 2027.
    expect(formatWeddingDate("2027-02-14T14:30:00.000Z", "Asia/Kolkata")).toBe("14 February 2027");
    expect(formatWeddingTime("2027-02-14T14:30:00.000Z", "Asia/Kolkata")).toBe("8:00 PM");
    expect(formatWeddingDateTime("2027-02-14T14:30:00.000Z", "Asia/Kolkata")).toBe(
      "14 February 2027 · 8:00 PM",
    );

    // 2027-02-13T20:00:00Z is 1:30 AM IST on 14 February 2027.
    expect(formatWeddingDate("2027-02-13T20:00:00.000Z", "Asia/Kolkata")).toBe("14 February 2027");
  });

  test("rejects invalid dates", () => {
    expect(() => formatWeddingDate("not-a-date")).toThrow(RangeError);
    expect(() => formatWeddingTime(new Date("invalid"))).toThrow(RangeError);
  });
});

describe("cn", () => {
  test("joins truthy class names", () => {
    expect(cn("a", false, null, undefined, "b")).toBe("a b");
  });
});
