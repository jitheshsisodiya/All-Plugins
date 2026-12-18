import { describe, expect, it } from "vitest";
import { daysBetween, financialYear, formatCompact, formatDate, formatDrCr, formatMoney, relativeDue } from "./format";

describe("formatMoney", () => {
  it("groups digits the Indian way", () => {
    expect(formatMoney(1234567)).toBe("₹12,34,567");
    expect(formatMoney(1234567.5, { decimals: 2 })).toBe("₹12,34,567.50");
  });
  it("groups digits the international way on request", () => {
    expect(formatMoney(1234567, { style: "international" })).toBe("₹1,234,567");
  });
  it("puts negatives in brackets for financial tables", () => {
    expect(formatMoney(-45000, { brackets: true })).toBe("(₹45,000)");
    expect(formatMoney(-45000)).toBe("-₹45,000");
  });
  it("never prints NaN", () => {
    expect(formatMoney(Number.NaN)).toBe("–");
  });
});

describe("formatCompact", () => {
  it("uses crore and lakh", () => {
    expect(formatCompact(48200000)).toBe("₹4.82 Cr");
    expect(formatCompact(3650000)).toBe("₹36.5 L");
    expect(formatCompact(100000)).toBe("₹1 L");
    expect(formatCompact(82400)).toBe("₹82.4K");
    expect(formatCompact(950)).toBe("₹950");
  });
  it("uses millions in international style", () => {
    expect(formatCompact(48200000, "international")).toBe("₹48.2M");
  });
  it("keeps the sign", () => {
    expect(formatCompact(-3650000)).toBe("-₹36.5 L");
  });
});

describe("formatDrCr", () => {
  it("marks debits and credits", () => {
    expect(formatDrCr(125000)).toBe("1,25,000.00 Dr");
    expect(formatDrCr(-125000)).toBe("1,25,000.00 Cr");
    expect(formatDrCr(0)).toBe("0.00");
  });
});

describe("dates", () => {
  it("formats date-only strings without time-zone shifts", () => {
    expect(formatDate("2026-09-30")).toBe("30 Sep 2026");
    expect(formatDate("2026-04-01", { year: false })).toBe("1 Apr");
  });
  it("counts days and describes due dates", () => {
    expect(daysBetween("2026-12-18", "2026-12-21")).toBe(3);
    expect(relativeDue("2026-12-18", "2026-12-18")).toBe("Due today");
    expect(relativeDue("2026-12-19", "2026-12-18")).toBe("Due tomorrow");
    expect(relativeDue("2026-12-15", "2026-12-18")).toBe("3 days overdue");
  });
  it("derives the Indian financial year", () => {
    expect(financialYear("2026-12-18")).toBe("2026-27");
    expect(financialYear("2027-03-31")).toBe("2026-27");
    expect(financialYear("2027-04-01")).toBe("2027-28");
  });
});
