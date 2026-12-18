"use strict";
// Tally's own reports: a pick list, readable columns, and Excel export.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const T = require("./tally.js");
const { CONFIG, TallyError, drPaise, drcr, fromTallyDate, esc } = T;

// [group, title, Tally report name, variable it needs, tool that reads it better]
const CATALOGUE = [
  ["Financial statements", "Balance Sheet", "Balance Sheet"],
  ["Financial statements", "Profit & Loss", "Profit and Loss"],
  ["Financial statements", "Trial Balance", "Trial Balance", null, "tally_trial_balance"],
  ["Financial statements", "Cash Flow", "Cash Flow"],
  ["Financial statements", "Funds Flow", "Funds Flow"],
  ["Financial statements", "Ratio Analysis", "Ratio Analysis"],
  ["Books and registers", "Day Book", "Day Book", null, "tally_list_vouchers"],
  ["Books and registers", "Sales, Purchase, Journal and other registers", "Voucher Register", "VOUCHERTYPENAME", "tally_list_vouchers"],
  ["Books and registers", "Ledger account", "Ledger Vouchers", "LEDGERNAME", "tally_ledger_statement"],
  ["Books and registers", "Group Summary", "Group Summary", "GROUPNAME"],
  ["Books and registers", "Statistics", "Statistics"],
  ["Outstandings", "Bills Receivable", "Bills Receivable", null, "tally_outstandings"],
  ["Outstandings", "Bills Payable", "Bills Payable", null, "tally_outstandings"],
  ["Outstandings", "Ledger Outstandings", "Ledger Outstandings", "LEDGERNAME"],
  ["Outstandings", "Group Outstandings", "Group Outstandings", "GROUPNAME"],
  ["Stock", "Stock Summary", "Stock Summary"],
  ["Stock", "Godown Summary", "Godown Summary"],
  ["Cost centres", "Category Summary", "Category Summary"],
].map(([group, title, report, needs, better]) => ({ group, title, report, needs, better }));

// Tally field tag -> [heading, kind]. dr/cr columns become positive numbers; signed ones say Dr or Cr.
const LABELS = {
  DSPDISPNAME: ["Name"], DSPOPDRAMTA: ["Opening debit", "dr"], DSPOPCRAMTA: ["Opening credit", "cr"], DSPDRAMTA: ["Debit", "dr"], DSPCRAMTA: ["Credit", "cr"], DSPCLDRAMTA: ["Closing debit", "dr"], DSPCLCRAMTA: ["Closing credit", "cr"],
  BSSUBAMT: ["Detail", "signed"], BSMAINAMT: ["Total", "signed"], PLSUBAMT: ["Detail", "signed"],
  DSPCLQTY: ["Closing quantity"], DSPCLRATE: ["Closing rate"], DSPCLAMTA: ["Closing value", "signed"],
  BILLDATE: ["Bill date", "date"], BILLREF: ["Bill no."], BILLPARTY: ["Party"], BILLCL: ["Pending", "signed"], BILLDUE: ["Due date", "date"], BILLOVERDUE: ["Days overdue"],
  DSPVCHDATE: ["Date", "date"], DSPVCHLEDACCOUNT: ["Particulars"], DSPVCHTYPE: ["Voucher type"], DSPVCHNUMBER: ["Voucher no."], DSPEXPLVCHNUMBER: ["Voucher no."], DSPVCHDRAMT: ["Debit", "dr"], DSPVCHCRAMT: ["Credit", "cr"],
};
// Unknown tags (custom TDL reports) are passed through exactly as Tally sent them.
function tidy(row) {
  const out = {};
  for (const [tag, v] of Object.entries(row)) {
    const [label, kind] = LABELS[tag] || [tag];
    let x = v;
    if (kind === "date") x = fromTallyDate(v);
    else if (kind) { const p = drPaise(v); if (p !== null) x = kind === "signed" ? drcr(p) : T.rupees(kind === "dr" ? p : -p); }
    out[out[label] === undefined ? label : `${label} (${tag})`] = x;
  }
  return out;
}

// ---------- minimal .xlsx writer ----------
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text, "utf8"), z = zlib.deflateRawSync(data), n = Buffer.from(name), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc32(data), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42);
    parts.push(h, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, e]);
}
const colName = (i) => (i >= 26 ? colName(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
const DRCR = /^(\d+(?:\.\d+)?) (Dr|Cr)$/, ISO = /^\d{4}-\d{2}-\d{2}$/;
const serial = (iso) => Math.round(Date.parse(iso) / 864e5) + 25569;
// Works out columns: "123.45 Dr" columns split into Dr and Cr so every figure is a positive number.
function columns(rows) {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))], cols = [];
  for (const k of keys) {
    const vals = rows.map((r) => r[k]).filter((v) => v !== undefined && v !== "" && v !== null), head = /[a-z]/.test(k) ? (k[0].toUpperCase() + k.slice(1)).replace(/_/g, " ") : k;
    if (vals.some((v) => DRCR.test(v)) && vals.every((v) => DRCR.test(v) || v === "0.00"))
      for (const side of ["Dr", "Cr"]) cols.push({ head: `${head} ${side}`, kind: "money", get: (r) => { const m = DRCR.exec(r[k] ?? ""); return m && m[2] === side ? Number(m[1]) : null; } });
    else if (vals.length && vals.every((v) => typeof v === "number")) cols.push({ head, kind: /days|count/i.test(k) ? "int" : "money", get: (r) => r[k] ?? null });
    else if (vals.length && vals.every((v) => ISO.test(v))) cols.push({ head, kind: "date", get: (r) => (r[k] ? serial(r[k]) : null) });
    else cols.push({ head, kind: "text", get: (r) => (r[k] === undefined || r[k] === null || r[k] === "" ? null : String(r[k])) });
  }
  return cols;
}
function workbook(title, info, rows, withTotal) {
  const cols = columns(rows), STYLE = { money: 3, date: 4, int: 0, text: 0 }, out = []; let n = 0;
  const str = (ref, v, s) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v).slice(0, 32000))}</t></is></c>`; // always text, so nothing can run as a formula
  const row = (cells) => { out.push(`<row r="${++n}">${cells(n)}</row>`); };
  row((r) => str(`A${r}`, title, 1));
  for (const line of info) row((r) => str(`A${r}`, line, 0));
  row(() => "");
  row((r) => cols.map((c, i) => str(colName(i) + r, c.head, 2)).join(""));
  const head = n;
  for (const x of rows) row((r) => cols.map((c, i) => { const v = c.get(x), ref = colName(i) + r; return v === null ? "" : c.kind === "text" ? str(ref, v, 0) : `<c r="${ref}" s="${STYLE[c.kind]}"><v>${v}</v></c>`; }).join(""));
  const last = n;
  if (withTotal && rows.length) row((r) => cols.map((c, i) => {
    const ref = colName(i) + r;
    if (c.kind !== "money") return i ? "" : str(ref, "Total", 5);
    const sum = rows.reduce((s, x) => s + Math.round((c.get(x) || 0) * 100), 0) / 100;
    return `<c r="${ref}" s="5"><f>SUM(${colName(i)}${head + 1}:${colName(i)}${last})</f><v>${sum}</v></c>`;
  }).join(""));
  const width = (c) => Math.min(60, Math.max(c.head.length + 4, c.kind === "money" ? 18 : c.kind === "date" ? 13 : 10, ...rows.slice(0, 500).map((r) => (c.kind === "text" ? (c.get(r) || "").length + 2 : 0))));
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", P = "http://schemas.openxmlformats.org/package/2006";
  const inr = "[&gt;=10000000]##\\,##\\,##\\,##0.00;[&gt;=100000]##\\,##\\,##0.00;##,##0.00";
  const buf = zip([
    ["[Content_Types].xml", `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `${X}<styleSheet xmlns="${M}"><numFmts count="2"><numFmt numFmtId="164" formatCode="${inr}"/><numFmt numFmtId="165" formatCode="dd\\-mmm\\-yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7E6E6"/></patternFill></fill></fills><borders count="2"><border/><border><top style="thin"/><bottom style="double"/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf/><xf fontId="1" applyFont="1"/><xf fontId="2" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="164" fontId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ["xl/worksheets/sheet1.xml", `${X}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols.length ? `<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${width(c)}" customWidth="1"/>`).join("")}</cols>` : ""}<sheetData>${out.join("")}</sheetData>${rows.length ? `<autoFilter ref="A${head}:${colName(cols.length - 1)}${last}"/>` : ""}<pageSetup orientation="landscape" paperSize="9"/></worksheet>`],
  ]);
  return buf;
}
function save(name, buf) {
  fs.mkdirSync(CONFIG.exportDir, { recursive: true });
  const base = name.replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  for (let i = 1; i < 1000; i++) {
    const f = path.join(CONFIG.exportDir, `${base}${i > 1 ? ` (${i})` : ""}.xlsx`);
    try { fs.writeFileSync(f, buf, { flag: "wx" }); return f; } catch (e) { if (e.code !== "EEXIST") throw new TallyError(`Could not save the file in ${CONFIG.exportDir}: ${e.message}`); }
  }
  throw new TallyError("Too many files with this name already.");
}

const tools = ({ S, COMPANY, FROM, TO, READ, pickCompany, byName }) => [
  {
    name: "tally_list_reports", title: "List Tally's own reports", annotations: READ,
    description: "The menu of Tally's built-in reports, grouped, for the user to pick from to view in chat or export to Excel. Show it when they ask what reports there are. Names come from common Tally usage; with test_on_my_tally true each is tried on the open company and marked as working or not. GST, TDS and payroll report names vary by release and are not listed; the user's own TDL reports can be asked for by name.",
    schema: { company: COMPANY, test_on_my_tally: { type: "boolean", description: "Try each report for today only. Default false. Ask first: an unknown name could show a message in Tally." } },
    run: async (a) => {
      const groups = {}; let company, sample = {};
      if (a.test_on_my_tally) {
        company = await pickCompany(a.company);
        const led = await T.collection("Ledger", ["Name"], { company }), vt = await T.collection("VoucherType", ["Name"], { company });
        sample = { LEDGERNAME: led[0] && T.nameOf(led[0]), GROUPNAME: "Sundry Debtors", VOUCHERTYPENAME: vt[0] && T.nameOf(vt[0]) };
      }
      const names = { LEDGERNAME: "a ledger", GROUPNAME: "a group", VOUCHERTYPENAME: "a voucher type" };
      for (const r of CATALOGUE) {
        const x = { report: r.title, ...(r.title !== r.report ? { tally_name: r.report } : {}), ...(r.needs ? { needs: `${names[r.needs]} (variable ${r.needs})` } : {}), ...(r.better ? { best_read_with: r.better } : {}) };
        if (company) {
          try { await T.exportReport(r.report, { company, from: T.today(), to: T.today(), extra: r.needs ? { [r.needs]: sample[r.needs] || "" } : {} }); x.on_your_tally = "works"; }
          catch (e) { if (/reach Tally|did not answer/.test(e.message)) throw e; x.on_your_tally = `not available: ${e.message}`; }
        }
        (groups[r.group] ||= []).push(x);
      }
      return { ...(company ? { company } : {}), reports: groups, export: "Any of these, and custom TDL reports, can be saved to Excel with tally_export_to_excel." };
    },
  },
  {
    name: "tally_export_to_excel", title: "Export a report to Excel", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    description: "Save a complete report (all rows) as an Excel file on this PC, in Downloads > Tally Reports, and return where it is. Never overwrites a file. Use a 'view' for the checked versions; use view 'report' with 'report' for any other Tally or TDL report by name.",
    schema: { view: S("What to export.", { enum: ["report", "trial_balance", "ledger_statement", "receivable", "payable", "vouchers"] }), report: S("Exact Tally report name, for view 'report'."), company: COMPANY, from_date: FROM, to_date: TO,
      ledger: S("Ledger, for ledger_statement; or a filter for vouchers."), voucher_type: S("Filter for vouchers, e.g. Sales for a sales register."), group: S("Group filter for vouchers, with its sub-groups."), level: S("For trial_balance.", { enum: ["ledger", "group"] }), detailed: { type: "boolean", description: "Expand the report, for view 'report'." },
      variables: { type: "object", additionalProperties: { type: ["string", "boolean", "number"] }, description: "Tally variables, for view 'report', e.g. {\"GROUPNAME\": \"Sundry Debtors\"}." } }, required: ["view"],
    run: async (a) => {
      const base = { company: a.company, from_date: a.from_date, to_date: a.to_date, limit: 1e6 };
      const [tool, args, title] = {
        report: ["tally_get_report", { ...base, report: a.report, detailed: a.detailed, variables: a.variables }, a.report],
        trial_balance: ["tally_trial_balance", { ...base, level: a.level }, "Trial Balance"],
        ledger_statement: ["tally_ledger_statement", { ...base, ledger: a.ledger }, "Ledger Statement"],
        receivable: ["tally_outstandings", { company: a.company, as_on: a.to_date, kind: "receivable", limit: 1e6 }, "Bills Receivable"],
        payable: ["tally_outstandings", { company: a.company, as_on: a.to_date, kind: "payable", limit: 1e6 }, "Bills Payable"],
        vouchers: ["tally_list_vouchers", { ...base, voucher_type: a.voucher_type, ledger: a.ledger, group: a.group }, a.voucher_type ? `${a.voucher_type} Register` : "Day Book"],
      }[a.view];
      if (a.view === "report" && !a.report) throw new TallyError("Give the report name.");
      if (a.view === "ledger_statement" && !a.ledger) throw new TallyError("Give the ledger name.");
      const d = await byName(tool).run(args); let rows = d.rows;
      if (!rows.length) return { saved: false, note: "The report is empty for this period, so no file was made.", company: d.company };
      if (a.view === "vouchers") rows = rows.flatMap(({ id, amount, lines, ...v }) => (lines.length ? lines : [""]).map((l) => {
        const i = l.lastIndexOf(": "), m = DRCR.exec(l.slice(i + 2));
        return { date: v.date, type: v.type, number: v.number, party: v.party, reference: v.reference || "", narration: v.narration || "", ledger: l.slice(0, Math.max(i, 0)), amount: m ? m[0] : l.slice(i + 2), status: v.cancelled ? "Cancelled" : v.optional ? "Optional" : "" };
      }));
      const when = d.as_on ? `As on ${d.as_on}` : `${d.from} to ${d.to}`, name = d.ledger ? `${title} - ${d.ledger}` : title;
      const info = [d.company, when, ...["opening", "closing", "total"].filter((k) => d[k]).map((k) => `${k[0].toUpperCase() + k.slice(1)}: ${d[k]}`), ...[d.warning, ...(d.warnings || [])].filter(Boolean).map((w) => `Note: ${w}`)];
      const file = save(`${d.company} - ${name} - ${when}`, workbook(name, info, rows, a.view !== "report"));
      return { saved: true, file, company: d.company, report: name, period: when, rows: rows.length, ...(d.warning || d.warnings ? { warnings: [d.warning, ...(d.warnings || [])].filter(Boolean) } : {}) };
    },
  },
];
module.exports = { tidy, tools };
