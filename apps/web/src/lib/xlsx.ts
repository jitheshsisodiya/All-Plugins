// A small, read-only .xlsx reader for uploaded Tally exports: no dependency, nothing executed.
// An .xlsx file is a zip of XML parts. This reads the zip directory, inflates only the parts it needs
// with the platform's DecompressionStream, and returns each sheet's cells as text.
// Formulas are never evaluated (the value Excel saved is used) and macros are never read.
import { parseXml, TallyImportError, type XmlNode } from "./tallyImport";

export const MAX_UNZIPPED_BYTES = 60 * 1024 * 1024; // guards against zip bombs
const MAX_SHEETS = 10;

export interface Sheet { name: string; rows: string[][] } // rows[r][c], both from 0; "" for an empty cell

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

interface Entry { name: string; method: number; compSize: number; size: number; local: number; encrypted: boolean }

function directory(b: Uint8Array): Map<string, Entry> {
  if (b.length >= 4 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) throw new TallyImportError("OLD-EXCEL");
  if (b.length < 22 || u32(b, 0) !== 0x04034b50) throw new TallyImportError("NOT-XLSX");
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new TallyImportError("NOT-XLSX");
  const count = u16(b, eocd + 10), offset = u32(b, eocd + 16);
  if (count === 0xffff || offset === 0xffffffff) throw new TallyImportError("NOT-XLSX"); // zip64: never needed at 20 MB
  const out = new Map<string, Entry>();
  let p = offset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > b.length || u32(b, p) !== 0x02014b50) throw new TallyImportError("NOT-XLSX");
    const nameLen = u16(b, p + 28), extra = u16(b, p + 30), comment = u16(b, p + 32);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen));
    out.set(name.replace(/^\//, ""), { name, encrypted: (u16(b, p + 8) & 1) === 1, method: u16(b, p + 10), compSize: u32(b, p + 20), size: u32(b, p + 24), local: u32(b, p + 42) });
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader(), parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) { await reader.cancel(); throw new TallyImportError("UNZIPPED-TOO-LARGE"); }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const part of parts) { out.set(part, o); o += part.length; }
  return out;
}

class Zip {
  private used = 0;
  constructor(private b: Uint8Array, private entries: Map<string, Entry>) {}
  has(path: string) { return this.entries.has(path); }
  async text(path: string): Promise<string | null> {
    const e = this.entries.get(path);
    if (!e) return null;
    if (e.encrypted) throw new TallyImportError("OLD-EXCEL");
    const b = this.b, at = e.local;
    if (at + 30 > b.length || u32(b, at) !== 0x04034b50) throw new TallyImportError("NOT-XLSX");
    const start = at + 30 + u16(b, at + 26) + u16(b, at + 28);
    const raw = b.subarray(start, start + e.compSize);
    if (raw.length !== e.compSize) throw new TallyImportError("NOT-XLSX");
    const left = MAX_UNZIPPED_BYTES - this.used;
    let data: Uint8Array;
    if (e.method === 0) { if (raw.length > left) throw new TallyImportError("UNZIPPED-TOO-LARGE"); data = raw; }
    else if (e.method === 8) {
      try { data = await inflate(raw, left); } catch (err) { if (err instanceof TallyImportError) throw err; throw new TallyImportError("NOT-XLSX"); }
    } else throw new TallyImportError("NOT-XLSX");
    this.used += data.length;
    return new TextDecoder().decode(data).replace(/^\uFEFF/, "");
  }
}

/* ---------- workbook parts ---------- */

const local = (n: XmlNode) => n.tag.replace(/^.*:/, "");
function all(n: XmlNode, tag: string, out: XmlNode[] = []): XmlNode[] {
  for (const k of n.kids) { if (local(k) === tag) out.push(k); else all(k, tag, out); }
  return out;
}
const attr = (n: XmlNode, name: string) => n.attrs[name] ?? Object.entries(n.attrs).find(([k]) => k.replace(/^.*:/, "") === name)?.[1];
/** Text of a cell or shared string: every <t> run, without phonetic guides. */
function runs(n: XmlNode): string {
  let s = "";
  for (const k of n.kids) { const t = local(k); if (t === "T") s += k.text; else if (t !== "RPH") s += runs(k); }
  return s;
}
/** "AB12" -> 27 (column index from 0). */
export function columnIndex(ref: string): number {
  const m = /^([A-Z]+)/i.exec(ref);
  if (!m) return -1;
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
export const columnName = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

function sheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  let next = 0;
  for (const row of all(parseXml(xml), "ROW")) {
    const r = Number(attr(row, "R")) - 1;
    const ri = Number.isInteger(r) && r >= 0 ? r : next;
    next = ri + 1;
    const cells: string[] = [];
    let col = 0;
    for (const c of row.kids.filter((k) => local(k) === "C")) {
      const ref = attr(c, "R"), ci = ref ? columnIndex(ref) : col;
      col = ci + 1;
      const type = attr(c, "T") ?? "n";
      const v = c.kids.find((k) => local(k) === "V")?.text ?? "";
      let value: string;
      if (type === "s") value = shared[Number(v)] ?? "";
      else if (type === "inlineStr") { const is = c.kids.find((k) => local(k) === "IS"); value = is ? runs(is) : ""; }
      else if (type === "b") value = v === "1" ? "TRUE" : "FALSE";
      else value = v; // numbers, formula strings (str) and errors (e) as saved
      if (ci >= 0) cells[ci] = value.trim();
    }
    rows[ri] = Array.from(cells, (x) => x ?? "");
  }
  return Array.from(rows, (x) => x ?? []);
}

/** Reads every sheet of an .xlsx file (up to ten) as text cells. */
export async function readXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  const zip = new Zip(bytes, directory(bytes));
  const wbXml = await zip.text("xl/workbook.xml");
  if (!wbXml) throw new TallyImportError("NOT-XLSX");
  const relsXml = await zip.text("xl/_rels/workbook.xml.rels");
  const rels = new Map<string, { target: string; type: string }>();
  if (relsXml) for (const r of all(parseXml(relsXml), "RELATIONSHIP")) rels.set(attr(r, "ID") ?? "", { target: attr(r, "TARGET") ?? "", type: attr(r, "TYPE") ?? "" });
  const path = (target: string) => (target.startsWith("/") ? target.slice(1) : "xl/" + target).replace(/\/\.\//g, "/");

  const sharedTarget = [...rels.values()].find((r) => r.type.endsWith("/sharedStrings"))?.target;
  const sharedXml = await zip.text(sharedTarget ? path(sharedTarget) : "xl/sharedStrings.xml");
  const shared = sharedXml ? all(parseXml(sharedXml), "SI").map(runs) : [];

  const sheets: Sheet[] = [];
  for (const s of all(parseXml(wbXml), "SHEET").slice(0, MAX_SHEETS)) {
    const rel = rels.get(attr(s, "ID") ?? "");
    if (!rel || !rel.type.endsWith("/worksheet")) continue;
    const xml = await zip.text(path(rel.target));
    if (xml) sheets.push({ name: attr(s, "NAME") ?? "Sheet", rows: sheetRows(xml, shared) });
  }
  if (!sheets.length) throw new TallyImportError("NOT-XLSX");
  return sheets;
}
