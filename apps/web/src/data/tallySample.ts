// A fictitious TallyPrime Trial Balance export, for trying the upload in the prototype
// (the artifact viewer blocks downloads, so the sample is built here rather than offered as a file).
// Laid out the way TallyPrime writes the report: a DSPACCNAME row, then DSPACCINFO with the closing
// debit (negative, Tally's sign) or credit, saved as UTF-16LE with a byte-order mark.

const debits: [string, string][] = [
  ["Plant & Machinery", "48,75,000.00"], ["Furniture & Fixtures", "6,40,250.00"], ["Stock-in-Hand", "32,18,400.00"],
  ["Sundry Debtors", "41,62,375.50"], ["HDFC Bank Current A/c", "8,94,120.25"], ["Cash", "1,26,480.00"],
  ["Purchases", "1,12,45,600.00"], ["Wages", "18,36,000.00"], ["Power & Fuel", "9,72,340.00"], ["Rent", "7,20,000.00"],
  ["Input CGST", "2,14,560.00"], ["Input SGST", "2,14,560.00"],
];
const credits: [string, string][] = [
  ["Share Capital", "50,00,000.00"], ["Reserves & Surplus", "22,48,915.75"], ["Term Loan - SBI", "28,60,000.00"],
  ["Sundry Creditors", "36,71,204.00"], ["Output CGST", "3,81,420.00"], ["Output SGST", "3,81,420.00"],
  ["Duties & Taxes Payable", "64,000.00"], ["Sales", "1,45,12,726.00"],
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const row = (name: string, dr: string, cr: string) =>
  `<DSPACCNAME>\r\n <DSPDISPNAME>${esc(name)}</DSPDISPNAME>\r\n</DSPACCNAME>\r\n<DSPACCINFO>\r\n <DSPCLDRAMT>\r\n  <DSPCLDRAMTA>${dr}</DSPCLDRAMTA>\r\n </DSPCLDRAMT>\r\n <DSPCLCRAMT>\r\n  <DSPCLCRAMTA>${cr}</DSPCLCRAMTA>\r\n </DSPCLCRAMT>\r\n</DSPACCINFO>\r\n`;

export const SAMPLE_EXPORT_NAME = "TrialBal-sample.xml";

export function sampleExportXml(): string {
  const body = [...debits.map(([n, a]) => row(n, `-${a}`, "")), ...credits.map(([n, a]) => row(n, "", a))].join("");
  return `<ENVELOPE>\r\n${body}</ENVELOPE>\r\n`;
}

/** The sample as TallyPrime saves it: UTF-16LE with a byte-order mark. */
export function sampleExportBytes(): Uint8Array {
  const text = "\uFEFF" + sampleExportXml();
  const out = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); out[i * 2] = c & 0xff; out[i * 2 + 1] = c >> 8; }
  return out;
}

/* ---------- the same sample as an Excel export ---------- */

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** A zip file. Entries are stored, or deflated when `deflated` holds the raw deflate data. */
export function makeZip(entries: { name: string; data: Uint8Array; deflated?: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder(), locals: Uint8Array[] = [], centrals: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name), body = e.deflated ?? e.data, method = e.deflated ? 8 : 0, crc = crc32(e.data);
    const head = (size: number, sig: number) => { const b = new Uint8Array(size); const v = new DataView(b.buffer); v.setUint32(0, sig, true); return { b, v }; };
    const l = head(30 + name.length, 0x04034b50);
    l.v.setUint16(4, 20, true); l.v.setUint16(8, method, true); l.v.setUint32(14, crc, true); l.v.setUint32(18, body.length, true); l.v.setUint32(22, e.data.length, true); l.v.setUint16(26, name.length, true); l.b.set(name, 30);
    const c = head(46 + name.length, 0x02014b50);
    c.v.setUint16(4, 20, true); c.v.setUint16(6, 20, true); c.v.setUint16(10, method, true); c.v.setUint32(16, crc, true); c.v.setUint32(20, body.length, true); c.v.setUint32(24, e.data.length, true); c.v.setUint16(28, name.length, true); c.v.setUint32(42, offset, true); c.b.set(name, 46);
    locals.push(l.b, body); centrals.push(c.b);
    offset += l.b.length + body.length;
  }
  const cdSize = centrals.reduce((s, b) => s + b.length, 0);
  const end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, entries.length, true); v.setUint16(10, entries.length, true); v.setUint32(12, cdSize, true); v.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, end], out = new Uint8Array(parts.reduce((s, b) => s + b.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (a: string) => String(Number(a.replace(/,/g, "")));

/** The parts of a workbook laid out like TallyPrime's Excel export of the Trial Balance. */
export function sampleExcelParts(company: string): { name: string; data: Uint8Array }[] {
  const strings: string[] = [];
  const s = (t: string) => { let i = strings.indexOf(t); if (i < 0) { i = strings.length; strings.push(t); } return i; };
  const cell = (ref: string, v: string | number) => (typeof v === "number" ? `<c r="${ref}" t="s"><v>${v}</v></c>` : `<c r="${ref}"><v>${v}</v></c>`);
  const rows: string[] = [];
  const row = (r: number, cells: string[]) => rows.push(`<row r="${r}">${cells.join("")}</row>`);
  row(1, [cell("A1", s(company))]);
  row(2, [cell("A2", s("Ring Road, Surat"))]);
  row(4, [cell("A4", s("Trial Balance"))]);
  row(5, [cell("A5", s("1-Apr-26 to 30-Nov-26"))]);
  row(7, [cell("A7", s("Particulars")), cell("B7", s("Closing Balance"))]);
  row(8, [cell("B8", s("Debit")), cell("C8", s("Credit"))]);
  let r = 9, dr = 0, cr = 0;
  for (const [n, a] of debits) { row(r, [cell(`A${r}`, s(n)), cell(`B${r}`, num(a))]); dr += Math.round(Number(num(a)) * 100); r++; }
  for (const [n, a] of credits) { row(r, [cell(`A${r}`, s(n)), cell(`C${r}`, num(a))]); cr += Math.round(Number(num(a)) * 100); r++; }
  row(r, [cell(`A${r}`, s("Grand Total")), cell(`B${r}`, String(dr / 100)), cell(`C${r}`, String(cr / 100))]);

  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const enc = new TextEncoder(), x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return [
    { name: "[Content_Types].xml", data: enc.encode(`${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`) },
    { name: "_rels/.rels", data: enc.encode(`${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: "xl/workbook.xml", data: enc.encode(`${x}<workbook ${ns} xmlns:r="${rel}"><sheets><sheet name="Trial Balance" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: "xl/_rels/workbook.xml.rels", data: enc.encode(`${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`) },
    { name: "xl/worksheets/sheet1.xml", data: enc.encode(`${x}<worksheet ${ns}><sheetData>${rows.join("")}</sheetData></worksheet>`) },
    { name: "xl/sharedStrings.xml", data: enc.encode(`${x}<sst ${ns} count="${strings.length}" uniqueCount="${strings.length}">${strings.map((t) => `<si><t>${xmlEsc(t)}</t></si>`).join("")}</sst>`) },
  ];
}

export const SAMPLE_EXCEL_NAME = "TrialBal-sample.xlsx";
/** The sample trial balance as an .xlsx workbook, headed with the given company name. */
export const sampleExcelBytes = (company: string) => makeZip(sampleExcelParts(company));
