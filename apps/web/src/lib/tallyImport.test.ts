import { describe, expect, it } from "vitest";
import { importRuleError, sameCompany, decodeExport, drPaise, formatDrCr, parseTrialBalance, rawPaise, readTrialBalance, sha256Hex, TallyImportError, unesc, MAX_EXPORT_BYTES } from "./tallyImport";
import { sampleExportBytes, sampleExportXml } from "../data/tallySample";

const row = (name: string, dr: string, cr: string) =>
  `<DSPACCNAME><DSPDISPNAME>${name}</DSPDISPNAME></DSPACCNAME><DSPACCINFO><DSPCLDRAMT><DSPCLDRAMTA>${dr}</DSPCLDRAMTA></DSPCLDRAMT><DSPCLCRAMT><DSPCLCRAMTA>${cr}</DSPCLCRAMTA></DSPCLCRAMT></DSPACCINFO>`;
const tb = (...rows: string[]) => `<ENVELOPE>${rows.join("")}</ENVELOPE>`;
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as TallyImportError).code; } return "no error"; };

describe("amounts", () => {
  it("reads Tally's amounts as whole paise with Tally's sign (debit negative)", () => {
    expect(rawPaise("-1,250.50")).toBe(-125050);
    expect(rawPaise("₹ 3,81,420.00")).toBe(38142000);
    expect(rawPaise("(-)10.5")).toBe(-1050);
    expect(rawPaise("100.00 Dr")).toBe(-10000);
    expect(rawPaise("100.00 Cr")).toBe(10000);
    expect(rawPaise("$10 @ ₹83/$ = ₹830")).toBe(83000);
    expect(rawPaise("0.005")).toBe(1);
    expect(rawPaise("")).toBe(0);
    expect(rawPaise("twelve")).toBeNull();
  });
  it("turns debit positive for display, without a negative zero", () => {
    expect(drPaise("-48,75,000.00")).toBe(487500000);
    expect(drPaise("64,000.00")).toBe(-6400000);
    expect(Object.is(drPaise("0"), 0)).toBe(true);
    expect(drPaise("n/a")).toBeNull();
  });
  it("formats with Indian digit grouping", () => {
    expect(formatDrCr(1451272600)).toBe("1,45,12,726.00 Dr");
    expect(formatDrCr(-125050)).toBe("1,250.50 Cr");
    expect(formatDrCr(0)).toBe("0.00");
  });
});

describe("text", () => {
  it("decodes UTF-16LE with a byte-order mark, as TallyPrime saves it", () => {
    const bytes = new Uint8Array([0xff, 0xfe, ...[..."<A>₹</A>"].flatMap((c) => [c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8])]);
    expect(decodeExport(bytes)).toBe("<A>₹</A>");
  });
  it("decodes UTF-8 and drops its byte-order mark", () => {
    expect(decodeExport(new TextEncoder().encode("\uFEFF<A>Café</A>"))).toBe("<A>Café</A>");
  });
  it("drops the control characters Tally writes and keeps ordinary entities", () => {
    expect(unesc("&#4; Primary &amp; &lt;x&gt; &#x20B9;")).toBe(" Primary & <x> ₹");
  });
});

describe("parseTrialBalance", () => {
  it("reads the closing balance of each row, debit positive, with totals", () => {
    const r = parseTrialBalance(tb(row("Cash &amp; Bank", "-1,000.00", ""), row("&#4;Capital", "", "1,000.00")));
    expect(r.rows).toEqual([{ name: "Cash & Bank", closing: 100000 }, { name: "Capital", closing: -100000 }]);
    expect(r).toMatchObject({ debit: 100000, credit: 100000, difference: 0, unreadable: [] });
  });
  it("keeps rows with a nil balance and reports a difference between debits and credits", () => {
    const r = parseTrialBalance(tb(row("Cash", "-500.00", ""), row("Suspense", "", ""), row("Capital", "", "400.00")));
    expect(r.rows).toHaveLength(3);
    expect(r.difference).toBe(10000);
  });
  it("leaves unreadable balances out of every total and names them", () => {
    const r = parseTrialBalance(tb(row("Cash", "-500.00", ""), row("Odd", "abc", ""), "<DSPACCNAME><DSPDISPNAME>Orphan</DSPDISPNAME></DSPACCNAME>"));
    expect(r.unreadable).toEqual(["Odd", "Orphan"]);
    expect(r.debit).toBe(50000);
  });
  it("finds rows inside wrapper elements and tolerates stray closing tags", () => {
    const r = parseTrialBalance(`<?xml version="1.0"?><ENVELOPE><BODY><DATA>${row("Cash", "-1.00", "")}</X></DATA></BODY></ENVELOPE>`);
    expect(r.rows).toEqual([{ name: "Cash", closing: 100 }]);
  });
  it("refuses files that are not a TallyPrime trial balance", () => {
    expect(code(() => parseTrialBalance("   "))).toBe("EMPTY");
    expect(code(() => parseTrialBalance("Name,Debit\nCash,100"))).toBe("NOT-XML");
    expect(code(() => parseTrialBalance("<ENVELOPE><BSNAME>Capital</BSNAME></ENVELOPE>"))).toBe("NOT-TRIAL-BALANCE");
    expect(code(() => parseTrialBalance("<ENVELOPE><HEADER><STATUS>0</STATUS></HEADER><BODY><DATA><DESC>Could not find Report</DESC></DATA></BODY></ENVELOPE>"))).toBe("TALLY-ERROR");
    expect(code(() => parseTrialBalance("<ENVELOPE><LINEERROR>No company</LINEERROR></ENVELOPE>"))).toBe("TALLY-ERROR");
  });
  it("refuses files over the size limit before reading them", () => {
    expect(code(() => readTrialBalance(new Uint8Array(MAX_EXPORT_BYTES + 1)))).toBe("TOO-LARGE");
    expect(code(() => readTrialBalance(new Uint8Array(0)))).toBe("EMPTY");
  });
});

describe("the built-in sample export", () => {
  it("is a balanced trial balance in UTF-16LE, read the same as its text", () => {
    const fromBytes = readTrialBalance(sampleExportBytes());
    expect(fromBytes).toEqual(parseTrialBalance(sampleExportXml()));
    expect(fromBytes.rows).toHaveLength(20);
    expect(fromBytes.difference).toBe(0);
    expect(fromBytes.debit).toBe(2911968575);
  });
  it("has a stable fingerprint, so a second upload of the same file is caught", async () => {
    const a = await sha256Hex(sampleExportBytes()), b = await sha256Hex(sampleExportBytes());
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(b);
    expect(await sha256Hex(new TextEncoder().encode(sampleExportXml()))).not.toBe(a);
  });
});

describe("importRuleError", () => {
  const ok = { sha256: "a".repeat(64), asAt: "2026-11-30", difference: 0, unreadable: [] as string[] };
  it("accepts a balanced import with a past date", () => expect(importRuleError(ok, [], "2026-12-18")).toBeNull());
  it("refuses the same file twice for a client", () => expect(importRuleError(ok, [{ sha256: ok.sha256 }], "2026-12-18")).toBe("DUPLICATE-FILE"));
  it("refuses missing, impossible and future dates", () => {
    expect(importRuleError({ ...ok, asAt: "" }, [], "2026-12-18")).toBe("BAD-DATE");
    expect(importRuleError({ ...ok, asAt: "2026-02-30" }, [], "2026-12-18")).toBe("BAD-DATE");
    expect(importRuleError({ ...ok, asAt: "2026-12-19" }, [], "2026-12-18")).toBe("BAD-DATE");
  });
  it("needs an acknowledgement when totals differ or rows are unreadable", () => {
    expect(importRuleError({ ...ok, difference: 100 }, [], "2026-12-18")).toBe("NOT-ACKNOWLEDGED");
    expect(importRuleError({ ...ok, unreadable: ["Odd"], acknowledged: "  " }, [], "2026-12-18")).toBe("NOT-ACKNOWLEDGED");
    expect(importRuleError({ ...ok, difference: 100, acknowledged: "differ by 1.00 Dr" }, [], "2026-12-18")).toBeNull();
  });
});

describe("sameCompany", () => {
  it("matches names that differ only in form, and flags a different company", () => {
    expect(sameCompany("SHARMA TEXTILES PRIVATE LIMITED", "Sharma Textiles Pvt Ltd")).toBe(true);
    expect(sameCompany("Sharma Tex (2025-26)", "Sharma Textiles Pvt Ltd")).toBe(true);
    expect(sameCompany("Kaveri Agro Foods Pvt Ltd", "Sharma Textiles Pvt Ltd")).toBe(false);
  });
});
