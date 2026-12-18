import { describe, expect, it } from "vitest";
import { cellAmount, parseTrialBalanceSheets, readTrialBalanceXlsx, tallyDate } from "./tallyExcel";
import { columnIndex, columnName, readXlsx, MAX_UNZIPPED_BYTES } from "./xlsx";
import { hasIssues, importRuleError, readTrialBalance, TallyImportError } from "./tallyImport";
import { makeZip, sampleExcelBytes, sampleExcelParts, sampleExportBytes } from "../data/tallySample";

const code = async (p: Promise<unknown>) => p.then(() => "no error", (e) => (e as TallyImportError).code);
async function deflate(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
}
const grid = (...rows: (string | undefined)[][]) => [{ name: "Sheet1", rows: rows.map((r) => r.map((c) => c ?? "")) }];

describe("cells", () => {
  it("reads amounts as Excel saves them and as Tally text", () => {
    expect(cellAmount("4162375.5")).toEqual({ paise: 416237550 });
    expect(cellAmount("1.2E+7")).toEqual({ paise: 1200000000 });
    expect(cellAmount("-0.1")).toEqual({ paise: -10 });
    expect(cellAmount("41,62,375.50 Dr")).toEqual({ paise: 416237550, side: "Dr" });
    expect(cellAmount("₹ 900.00 Cr")).toEqual({ paise: 90000, side: "Cr" });
    expect(cellAmount("")).toEqual({ paise: 0 });
    expect(cellAmount("#N/A")).toBeNull();
  });
  it("reads Tally dates with two- or four-digit years, and refuses impossible ones", () => {
    expect(tallyDate("30", "Nov", "26")).toBe("2026-11-30");
    expect(tallyDate("31", "March", "2027")).toBe("2027-03-31");
    expect(tallyDate("31", "Nov", "26")).toBeNull();
  });
  it("converts column letters both ways", () => {
    expect([columnIndex("A1"), columnIndex("Z9"), columnIndex("AB12")]).toEqual([0, 25, 27]);
    expect([columnName(0), columnName(25), columnName(27)]).toEqual(["A", "Z", "AB"]);
  });
});

describe("the sample Excel export", () => {
  it("unzips, finds the layout and matches the XML sample row for row", async () => {
    const xl = await readTrialBalanceXlsx(sampleExcelBytes("Sharma Textiles Pvt Ltd"));
    const xml = readTrialBalance(sampleExportBytes());
    expect(xl.format).toBe("Excel");
    expect(xl.rows).toEqual(xml.rows);
    expect(xl.debit).toBe(xml.debit);
    expect(xl.excel).toEqual({
      sheet: "Trial Balance", headerRow: 8, firstRow: 9, lastRow: 28, columns: { name: "A", debit: "B", credit: "C" },
      company: "Sharma Textiles Pvt Ltd", periodTo: "2026-11-30", grandTotal: { debit: 2911968575, credit: 2911968575, agrees: true },
    });
    expect(hasIssues(xl)).toBe(false);
  });
  it("reads deflated parts the same as stored ones", async () => {
    const parts = await Promise.all(sampleExcelParts("X").map(async (p) => ({ ...p, deflated: await deflate(p.data) })));
    const a = await readTrialBalanceXlsx(makeZip(parts)), b = await readTrialBalanceXlsx(sampleExcelBytes("X"));
    expect(a).toEqual(b);
  });
  it("reads inline strings and namespaced tags", async () => {
    const parts = sampleExcelParts("X").map((p) => p.name === "xl/worksheets/sheet1.xml"
      ? { ...p, data: new TextEncoder().encode('<x:worksheet xmlns:x="m"><x:sheetData><x:row r="2"><x:c r="A2" t="inlineStr"><x:is><x:t>Particulars</x:t></x:is></x:c><x:c r="B2" t="inlineStr"><x:is><x:t>Debit</x:t></x:is></x:c><x:c r="C2" t="inlineStr"><x:is><x:t>Credit</x:t></x:is></x:c></x:row><x:row r="3"><x:c r="A3" t="inlineStr"><x:is><x:r><x:t>Cash </x:t></x:r><x:r><x:t>&amp; Bank</x:t></x:r></x:is></x:c><x:c r="B3"><x:v>12.5</x:v></x:c></x:row></x:sheetData></x:worksheet>') }
      : p);
    const r = await readTrialBalanceXlsx(makeZip(parts));
    expect(r.rows).toEqual([{ name: "Cash & Bank", closing: 1250 }]);
  });
});

describe("finding the trial balance in a sheet", () => {
  it("takes the Closing Balance pair when opening and closing columns are both present", () => {
    const r = parseTrialBalanceSheets(grid(
      ["Particulars", "Opening Balance", "", "Closing Balance"],
      ["", "Debit", "Credit", "Debit", "Credit"],
      ["Cash", "100", "", "250", ""],
      ["Capital", "", "100", "", "250"],
      ["Grand Total", "100", "100", "250", "250"],
    ));
    expect(r.rows).toEqual([{ name: "Cash", closing: 25000 }, { name: "Capital", closing: -25000 }]);
    expect(r.excel?.columns).toEqual({ name: "A", debit: "D", credit: "E" });
  });
  it("reads a single Closing Balance column only where it says Dr or Cr", () => {
    const r = parseTrialBalanceSheets(grid(["Particulars", "Closing Balance"], ["Cash", "1,000.00 Dr"], ["Capital", "1,000.00 Cr"], ["Suspense", "50"], ["Nil", ""]));
    expect(r.rows).toEqual([{ name: "Cash", closing: 100000 }, { name: "Capital", closing: -100000 }, { name: "Nil", closing: 0 }]);
    expect(r.unreadable).toEqual(["Suspense"]);
  });
  it("flags a Grand Total that the rows do not add up to, as when groups and ledgers are mixed", () => {
    const r = parseTrialBalanceSheets(grid(
      ["Particulars", "Debit", "Credit"],
      ["Current Assets", "300", ""], ["Cash", "100", ""], ["Bank", "200", ""],
      ["Capital", "", "300"], ["Grand Total", "300", "300"],
    ));
    expect(r.excel?.grandTotal).toEqual({ debit: 30000, credit: 30000, agrees: false });
    expect(r.difference).toBe(30000);
    expect(hasIssues(r)).toBe(true);
    expect(importRuleError({ sha256: "x", asAt: "2026-11-30", ...r }, [], "2026-12-18")).toBe("NOT-ACKNOWLEDGED");
  });
  it("names unreadable rows, including amounts with no name", () => {
    const r = parseTrialBalanceSheets(grid(["Particulars", "Debit", "Credit"], ["Cash", "#REF!", ""], ["", "5", ""], ["Capital", "", "0"]));
    expect(r.unreadable).toEqual(["Cash", "(row 3, no name)"]);
    expect(r.excel?.grandTotal).toBeUndefined();
  });
  it("skips sheets without a trial balance and refuses a workbook with none", () => {
    const r = parseTrialBalanceSheets([{ name: "Notes", rows: [["Read me"]] }, ...grid(["Ledger", "Debit", "Credit"], ["Cash", "1", ""])]);
    expect(r.excel?.sheet).toBe("Sheet1");
    let c = "";
    try { parseTrialBalanceSheets(grid(["Name", "Amount"], ["Cash", "1"])); } catch (e) { c = (e as TallyImportError).code; }
    expect(c).toBe("NO-COLUMNS");
  });
});

describe("refusing files that are not a readable .xlsx", () => {
  it("names old .xls files and password-protected workbooks", async () => {
    expect(await code(readTrialBalanceXlsx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])))).toBe("OLD-EXCEL");
  });
  it("refuses text, an empty file, and a zip that is not a workbook", async () => {
    expect(await code(readTrialBalanceXlsx(new TextEncoder().encode("Name,Debit\nCash,100")))).toBe("NOT-XLSX");
    expect(await code(readTrialBalanceXlsx(new Uint8Array(0)))).toBe("EMPTY");
    expect(await code(readXlsx(makeZip([{ name: "readme.txt", data: new TextEncoder().encode("hi") }])))).toBe("NOT-XLSX");
  });
  it("refuses a truncated workbook", async () => {
    const b = sampleExcelBytes("X");
    expect(await code(readTrialBalanceXlsx(b.slice(0, b.length - 40)))).toBe("NOT-XLSX");
  });
  it("stops reading a part that expands past the limit (zip bomb)", async () => {
    const big = new Uint8Array(MAX_UNZIPPED_BYTES + 1024).fill(32);
    const parts = sampleExcelParts("X").map((p) => (p.name === "xl/sharedStrings.xml" ? { name: p.name, data: big } : p));
    const zipped = makeZip(await Promise.all(parts.map(async (p) => ({ ...p, deflated: await deflate(p.data) }))));
    expect(zipped.length).toBeLessThan(1024 * 1024);
    expect(await code(readTrialBalanceXlsx(zipped))).toBe("UNZIPPED-TOO-LARGE");
  });
});
