// Reads a Trial Balance that TallyPrime exported in Excel format.
// TallyPrime writes the company name and period at the top, a header with "Particulars" and the
// closing balance as Debit and Credit columns, one row per ledger or group, and a Grand Total row.
// The layout is found rather than assumed, and shown back to the person, so a different layout is
// either read correctly or refused with a plain reason. The file's own Grand Total is used as a check.
import { MAX_EXPORT_BYTES, MAX_LEDGERS, rawPaise, TallyImportError, totals, type ExcelLayout, type ParsedTrialBalance, type TbRow } from "./tallyImport";
import { columnName, readXlsx, type Sheet } from "./xlsx";

const HEADER_SCAN = 40;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A cell as an amount in paise, with the side when the text says Dr or Cr.
 * Numbers as Excel saves them ("4162375.5", "1.2E+7") or as text ("41,62,375.50 Dr"). null when unreadable.
 */
export function cellAmount(text: string): { paise: number; side?: "Dr" | "Cr" } | null {
  const s = text.trim();
  if (!s || s === "-") return { paise: 0 };
  if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) && Math.abs(n) < 1e13 ? { paise: Math.round(n * 100) } : null;
  }
  const side = /(Dr|Cr)\.?$/i.exec(s)?.[1];
  const raw = rawPaise(s); // Tally's sign: a Dr suffix makes it negative
  if (raw === null) return null;
  return side ? { paise: Math.abs(raw), side: /dr/i.test(side) ? "Dr" : "Cr" } : { paise: raw };
}

/** "30-Nov-26" or "30-Nov-2026" to "2026-11-30"; null when it is not a real date. */
export function tallyDate(d: string, mon: string, y: string): string | null {
  const m = MONTHS.indexOf(mon.slice(0, 3).toLowerCase());
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  const date = new Date(Date.UTC(year, m, Number(d)));
  if (m < 0 || date.getUTCDate() !== Number(d)) return null;
  return date.toISOString().slice(0, 10);
}
const PERIOD = /(\d{1,2})-([A-Za-z]{3,9})-(\d{4}|\d{2})\s*to\s*(\d{1,2})-([A-Za-z]{3,9})-(\d{4}|\d{2})/i;
const AS_AT = /as\s+(?:at|on)\s+(\d{1,2})-([A-Za-z]{3,9})-(\d{4}|\d{2})/i;

interface Columns { name: number; debit?: number; credit?: number; closing?: number; headerRow: number }

/** Finds the header row and the columns to read, in the first rows of a sheet. */
function findColumns(rows: string[][]): Columns | null {
  const is = (re: RegExp) => (r: number) => (rows[r] ?? []).flatMap((v, c) => (re.test(v) ? [c] : []));
  const debitIn = is(/^debit\b/i), creditIn = is(/^credit\b/i), closingIn = is(/closing\s*bal/i), nameIn = is(/^(particulars|ledger( name)?|name of (the )?ledger|account( name)?)$/i);
  const above = (r: number, f: (r: number) => number[]) => [r, r - 1, r - 2].filter((x) => x >= 0).flatMap(f);
  for (let r = 0; r < Math.min(rows.length, HEADER_SCAN); r++) {
    const name = above(r, nameIn)[0] ?? 0;
    const dr = debitIn(r), cr = creditIn(r);
    if (dr.length && cr.length) {
      // With opening, transaction and closing columns, take the pair under "Closing Balance", else the last pair.
      const closingAt = above(r, closingIn)[0];
      const debit = closingAt !== undefined ? dr.find((c) => c >= closingAt) ?? dr[dr.length - 1] : dr[dr.length - 1];
      const credit = cr.find((c) => c > debit) ?? cr[cr.length - 1];
      if (debit !== name && credit !== name && debit !== credit) return { name, debit, credit, headerRow: r };
    }
    const single = closingIn(r).filter((c) => c !== name);
    if (single.length && !debitIn(r + 1).length) return { name, closing: single[single.length - 1], headerRow: r };
  }
  return null;
}

function readSheet(sheet: Sheet): ParsedTrialBalance | null {
  const { rows } = sheet;
  const cols = findColumns(rows);
  if (!cols) return null;
  const top = rows.slice(0, cols.headerRow).flat().filter(Boolean);
  const period = top.map((v) => PERIOD.exec(v)).find(Boolean), asAt = top.map((v) => AS_AT.exec(v)).find(Boolean);
  const periodTo = period ? tallyDate(period[4], period[5], period[6]) : asAt ? tallyDate(asAt[1], asAt[2], asAt[3]) : null;
  const company = (rows[0] ?? []).find(Boolean);

  const out: TbRow[] = [], unreadable: string[] = [];
  let grand: { debit: number; credit: number } | null = null, firstRow = 0, lastRow = 0;
  const amountCols = [cols.debit, cols.credit, cols.closing].filter((c): c is number => c !== undefined);
  for (let r = cols.headerRow + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const name = (row[cols.name] ?? "").trim();
    const blank = amountCols.every((c) => !(row[c] ?? "").trim());
    if (!name && blank) continue;
    if (/^(debit|credit)$/i.test(name)) continue; // a second header line
    const label = name || `(row ${r + 1}, no name)`;
    let closing: number | null = 0;
    if (cols.closing !== undefined) {
      const a = cellAmount(row[cols.closing] ?? "");
      // A single closing column must say Dr or Cr; a bare number could be either side.
      closing = !a ? null : a.side ? (a.side === "Dr" ? a.paise : -a.paise) : a.paise === 0 ? 0 : null;
    } else {
      const d = cellAmount(row[cols.debit!] ?? ""), c = cellAmount(row[cols.credit!] ?? "");
      if (!d || !c) closing = null;
      else closing = (d.side === "Cr" ? -d.paise : d.paise) - (c.side === "Dr" ? -c.paise : c.paise);
    }
    if (/^grand\s*total$/i.test(name)) {
      if (closing !== null && cols.debit !== undefined) {
        const d = cellAmount(row[cols.debit] ?? "")!, c = cellAmount(row[cols.credit!] ?? "")!;
        grand = { debit: d.paise, credit: c.paise };
      } else if (closing !== null) grand = { debit: Math.max(closing, 0), credit: Math.max(-closing, 0) };
      break;
    }
    if (!firstRow) firstRow = r + 1;
    lastRow = r + 1;
    if (!name || closing === null) unreadable.push(label);
    else out.push({ name, closing });
    if (out.length + unreadable.length > MAX_LEDGERS) throw new TallyImportError("TOO-MANY-ROWS");
  }
  if (!out.length && !unreadable.length) return null;
  const t = totals(out);
  const layout: ExcelLayout = {
    sheet: sheet.name, headerRow: cols.headerRow + 1, firstRow, lastRow,
    columns: { name: columnName(cols.name), ...(cols.closing !== undefined ? { closing: columnName(cols.closing) } : { debit: columnName(cols.debit!), credit: columnName(cols.credit!) }) },
    ...(company ? { company } : {}), ...(periodTo ? { periodTo } : {}),
    ...(grand ? { grandTotal: { ...grand, agrees: grand.debit === t.debit && grand.credit === t.credit } } : {}),
  };
  return { format: "Excel", rows: out, unreadable, ...t, excel: layout };
}

/** Reads the first sheet that holds a trial balance. */
export function parseTrialBalanceSheets(sheets: Sheet[]): ParsedTrialBalance {
  for (const sheet of sheets) { const r = readSheet(sheet); if (r) return r; }
  throw new TallyImportError("NO-COLUMNS");
}

/** Reads an uploaded .xlsx file: size check, unzip, find the trial balance. */
export async function readTrialBalanceXlsx(bytes: Uint8Array): Promise<ParsedTrialBalance> {
  if (bytes.length > MAX_EXPORT_BYTES) throw new TallyImportError("TOO-LARGE");
  if (!bytes.length) throw new TallyImportError("EMPTY");
  return parseTrialBalanceSheets(await readXlsx(bytes));
}
