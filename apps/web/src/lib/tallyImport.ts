// Reads a Trial Balance exported from TallyPrime as XML, entirely in the browser.
// Ported from Tally Direct (agents/tally-gateway/app/core/tally.js): the same tolerant XML reader,
// the same amount rules (raw Tally amounts are negative for debit) and the same report layout
// (DSPACCNAME rows followed by DSPACCINFO with DSPCLDRAMTA / DSPCLCRAMTA closing amounts).
// Nothing here talks to Tally; a person exports the report and uploads the file.

export const MAX_EXPORT_BYTES = 20 * 1024 * 1024;
export const MAX_LEDGERS = 20000;

export type TallyImportErrorCode = "TOO-LARGE" | "EMPTY" | "NOT-XML" | "TALLY-ERROR" | "NOT-TRIAL-BALANCE" | "TOO-MANY-ROWS"
  | "NOT-XLSX" | "OLD-EXCEL" | "UNZIPPED-TOO-LARGE" | "NO-COLUMNS";
export class TallyImportError extends Error {
  constructor(public code: TallyImportErrorCode, public detail = "") { super(code); }
}

/** What each failure means to the person uploading, in plain words. */
export const importErrorText: Record<TallyImportErrorCode, string> = {
  "TOO-LARGE": "The file is larger than 20 MB. Export the trial balance only, not a full data backup.",
  EMPTY: "The file is empty.",
  "NOT-XML": "This is not an XML export from TallyPrime. In the export screen, choose the XML (Data Interchange) format.",
  "TALLY-ERROR": "TallyPrime wrote an error into this file instead of a report.",
  "NOT-TRIAL-BALANCE": "This XML file has no trial balance rows. It may be a different report or a data export of masters or vouchers.",
  "TOO-MANY-ROWS": `The file has more than ${MAX_LEDGERS.toLocaleString("en-IN")} rows, more than a trial balance should have.`,
  "NOT-XLSX": "This is not a readable Excel workbook (.xlsx). Export it again from TallyPrime in Excel format.",
  "OLD-EXCEL": "This is an old-style .xls file or a password-protected workbook. Open it in Excel and save it as .xlsx without a password, or export XML from TallyPrime.",
  "UNZIPPED-TOO-LARGE": "The workbook is far larger once opened than a trial balance should be. Export the trial balance only.",
  "NO-COLUMNS": "No Debit and Credit (or Closing Balance) columns were found near the top of any sheet. Upload the Trial Balance exactly as TallyPrime exported it, without changing its layout.",
};

/* ---------- text ---------- */

/** TallyPrime writes UTF-16LE with a byte-order mark by default; other tools write UTF-8. */
export function decodeExport(bytes: Uint8Array): string {
  const utf16 = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes.length > 3 && bytes[0] === 0x3c && bytes[1] === 0);
  return new TextDecoder(utf16 ? "utf-16le" : "utf-8").decode(bytes).replace(/^\uFEFF/, "");
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** Tally writes control characters such as &#4; (before "Primary", for example); they are dropped. */
export const unesc = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()];
    const c = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return c < 32 && c !== 9 && c !== 10 && c !== 13 ? "" : c <= 0x10ffff ? String.fromCodePoint(c) : "";
  });

export interface XmlNode { tag: string; attrs: Record<string, string>; kids: XmlNode[]; text: string }

/** Tolerant of the small irregularities in Tally output: tag names are upper-cased, stray closing tags are ignored. */
export function parseXml(src: string): XmlNode {
  const root: XmlNode = { tag: "#ROOT", attrs: {}, kids: [], text: "" };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<[?!][^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) {
      const t = m[2].toUpperCase();
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === t) { stack.length = i; break; }
    } else if (m[3]) {
      const node: XmlNode = { tag: m[3].toUpperCase(), attrs: {}, kids: [], text: "" };
      for (const a of (m[4] || "").matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[a[1].toUpperCase()] = unesc(a[2] ?? a[3]);
      top.kids.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6]) top.text += unesc(m[6]);
  }
  return root;
}

function findAll(node: XmlNode, tag: string, out: XmlNode[] = []): XmlNode[] {
  for (const k of node.kids) { if (k.tag === tag) out.push(k); else findAll(k, tag, out); }
  return out;
}
const firstText = (n: XmlNode, tag: string) => (findAll(n, tag)[0]?.text ?? "").trim();

/* ---------- money: whole paise, debit positive ---------- */

/** Raw Tally amount in paise (Tally's sign: debit negative). null when the text is not a readable amount. */
export function rawPaise(text: string | undefined | null): number | null {
  let s = String(text ?? "").trim();
  if (!s) return 0;
  if (s.includes("=")) s = s.slice(s.lastIndexOf("=") + 1); // "$10 @ ₹83/$ = ₹830"
  s = s.replace(/[₹,\s]/g, "").replace(/^Rs\.?/i, "");
  let sign = 1;
  if (/^\(-\)/.test(s)) { sign = -1; s = s.slice(3); }
  const suffix = s.match(/(Dr|Cr)\.?$/i);
  if (suffix) { s = s.slice(0, suffix.index); sign = /dr/i.test(suffix[1]) ? -1 : 1; }
  const m = s.match(/^([+-]?)(\d*)(?:\.(\d+))?$/);
  if (!m || (!m[2] && !m[3])) return null;
  const frac = ((m[3] || "") + "000").slice(0, 3);
  const p = Number(m[2] || 0) * 100 + Math.round(Number(frac) / 10);
  return (m[1] === "-" ? -1 : 1) * sign * p;
}
/** The same amount with debit positive, the way accountants read a trial balance. */
export const drPaise = (t: string | undefined | null) => { const r = rawPaise(t); return r === null ? null : r === 0 ? 0 : -r; };

/* ---------- the trial balance ---------- */

export interface TbRow { name: string; closing: number } // paise, debit positive
/** Where an Excel trial balance was found, shown to the person so they can confirm it was read correctly. */
export interface ExcelLayout {
  sheet: string;
  headerRow: number; firstRow: number; lastRow: number; // as Excel numbers rows, from 1
  columns: { name: string; debit?: string; credit?: string; closing?: string }; // column letters
  company?: string; // first line of the sheet, usually the company name
  periodTo?: string; // ISO date from a "1-Apr-26 to 30-Nov-26" line, when there is one
  grandTotal?: { debit: number; credit: number; agrees: boolean }; // the file's own Grand Total row
}
export interface ParsedTrialBalance {
  format: "XML" | "Excel";
  rows: TbRow[];
  unreadable: string[]; // names whose closing balance could not be read; left out of every total
  debit: number; // paise
  credit: number; // paise
  difference: number; // debit less credit, paise
  excel?: ExcelLayout;
}
/** Something the person must acknowledge before importing: the books do not balance, rows were unreadable, or the file's Grand Total disagrees. */
export const hasIssues = (t: { difference: number; unreadable: string[]; excel?: { grandTotal?: { agrees: boolean } } }) =>
  t.difference !== 0 || t.unreadable.length > 0 || t.excel?.grandTotal?.agrees === false;
export const totals = (rows: TbRow[]) => {
  const debit = rows.reduce((s, r) => s + Math.max(r.closing, 0), 0), credit = rows.reduce((s, r) => s + Math.max(-r.closing, 0), 0);
  return { debit, credit, difference: debit - credit };
};

/**
 * Pairs each DSPACCNAME with the DSPACCINFO after it, in document order.
 * Throws TallyImportError when the text is not a TallyPrime trial balance.
 */
export function parseTrialBalance(text: string): ParsedTrialBalance {
  if (!text.trim()) throw new TallyImportError("EMPTY");
  const doc = parseXml(text);
  const envelope = doc.kids.find((k) => k.tag === "ENVELOPE");
  if (!envelope) throw new TallyImportError("NOT-XML");
  const tallyError = firstText(envelope, "LINEERROR") || (firstText(envelope, "STATUS") === "0" ? firstText(envelope, "DESC") : "");
  if (tallyError) throw new TallyImportError("TALLY-ERROR", tallyError.slice(0, 200));

  const seq: XmlNode[] = [];
  const walk = (n: XmlNode) => { for (const k of n.kids) { if (k.tag === "DSPACCNAME" || k.tag === "DSPACCINFO") seq.push(k); else walk(k); } };
  walk(envelope);
  const names = seq.filter((n) => n.tag === "DSPACCNAME").length;
  if (!names) throw new TallyImportError("NOT-TRIAL-BALANCE");
  if (names > MAX_LEDGERS) throw new TallyImportError("TOO-MANY-ROWS");

  const rows: TbRow[] = [], unreadable: string[] = [];
  for (let i = 0; i < seq.length; i++) {
    if (seq[i].tag !== "DSPACCNAME") continue;
    const name = firstText(seq[i], "DSPDISPNAME") || "(no name)";
    const info = seq[i + 1]?.tag === "DSPACCINFO" ? seq[i + 1] : null;
    if (!info) { unreadable.push(name); continue; }
    const dr = drPaise(firstText(info, "DSPCLDRAMTA")), cr = drPaise(firstText(info, "DSPCLCRAMTA"));
    if (dr === null || cr === null) { unreadable.push(name); continue; }
    rows.push({ name, closing: dr + cr });
  }
  return { format: "XML", rows, unreadable, ...totals(rows) };
}

/** Reads an uploaded XML file: size check, decode, parse. */
export function readTrialBalance(bytes: Uint8Array): ParsedTrialBalance {
  if (bytes.length > MAX_EXPORT_BYTES) throw new TallyImportError("TOO-LARGE");
  if (!bytes.length) throw new TallyImportError("EMPTY");
  return parseTrialBalance(decodeExport(bytes));
}

/** Fingerprint of the file, so the same export is not imported twice for a client. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** "12,34,567.80 Dr", Indian grouping, for display. */
export function formatDrCr(paise: number): string {
  if (paise === 0) return "0.00";
  const r = (Math.abs(paise) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${r} ${paise > 0 ? "Dr" : "Cr"}`;
}

/**
 * The rules an import must pass before it is saved, enforced in the data layer as well as the dialog:
 * the same file is never imported twice for a client, the date is real and not in the future, and a
 * difference, unreadable rows or a Grand Total that disagrees must have been acknowledged by the person importing.
 * Returns an error code, or null when the import may be saved.
 */
export function importRuleError(
  a: { sha256: string; asAt: string; difference: number; unreadable: string[]; excel?: { grandTotal?: { agrees: boolean } }; acknowledged?: string },
  existingForClient: { sha256: string }[], today: string,
): "DUPLICATE-FILE" | "BAD-DATE" | "NOT-ACKNOWLEDGED" | null {
  if (existingForClient.some((t) => t.sha256 === a.sha256)) return "DUPLICATE-FILE";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(a.asAt);
  const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (!m || !d || d.getUTCDate() !== +m[3] || a.asAt > today) return "BAD-DATE";
  if (hasIssues(a) && !a.acknowledged?.trim()) return "NOT-ACKNOWLEDGED";
  return null;
}

const FILLER = new Set(["pvt", "private", "ltd", "limited", "llp", "the", "and", "co", "company", "india", "m/s", "ms"]);
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9/ ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !FILLER.has(w)));
/** Whether a company name in a file plausibly names the client: they share a significant word. Tally names often differ slightly, so this only warns. */
export function sameCompany(inFile: string, client: string): boolean {
  const a = words(inFile), b = words(client);
  return [...a].some((w) => b.has(w));
}
