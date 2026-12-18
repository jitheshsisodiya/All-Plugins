"use strict";
// Talks to Tally's built-in HTTP server: XML building, parsing, money, requests.
const http = require("http");
const os = require("os");
const path = require("path");

const env = (k, d) => {
  const v = process.env[k];
  return v === undefined || v === "" || v.startsWith("${") ? d : v;
};
const CONFIG = {
  host: env("TALLY_HOST", "localhost"),
  approvedRemoteHost: env("TALLY_APPROVED_REMOTE_HOST", ""),
  port: Number(env("TALLY_PORT", "9000")),
  company: env("TALLY_COMPANY", ""),
  allowPush: String(env("TALLY_ALLOW_PUSH", "true")).toLowerCase() === "true",
  allowEdit: String(env("TALLY_ALLOW_EDIT", "true")).toLowerCase() === "true",
  backupDir: env("TALLY_BACKUP_DIR", path.join(os.homedir(), "Tally Connector Backups")),
  exportDir: env("TALLY_EXPORT_DIR", path.join(os.homedir(), "Downloads", "Tally Reports")),
  timeoutMs: Number(env("TALLY_TIMEOUT_SECONDS", "90")) * 1000,
};

// Tally's XML server has no sign-in and no encryption: a request to another computer would carry the books
// across the network in clear text. So only Tally on this computer is used, unless an administrator approved
// one other computer by name in settings.json (approved_remote_tally_host), which the page cannot change.
function isLoopback(host) {
  const h = String(host).toLowerCase();
  if (h === "localhost") return true;
  const m = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  return !!m && m.slice(1).every((n) => Number(n) <= 255);
}
const hostAllowed = (host) => isLoopback(host) || (!!CONFIG.approvedRemoteHost && String(host).toLowerCase() === CONFIG.approvedRemoteHost.toLowerCase());
const HOST_RULE = "Tally Direct talks only to Tally on this computer (localhost), because Tally's connection has no password or encryption. To use Tally on another computer, an administrator must put that computer's name in settings.json as approved_remote_tally_host.";

class TallyError extends Error {
  constructor(message, { uncertain = false } = {}) {
    super(message);
    this.uncertain = uncertain; // true when the request may have reached Tally
  }
}

// ---------- XML ----------
const esc = (s) =>
  String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
// Tally writes control characters such as &#4; (for example before "Primary"); drop them.
const unesc = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()];
    const c = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return c < 32 && c !== 9 && c !== 10 && c !== 13 ? "" : c <= 0x10ffff ? String.fromCodePoint(c) : "";
  });

// Node: { tag, attrs, kids, text }. Tolerant of the small irregularities in Tally output.
function parseXml(src) {
  const root = { tag: "#root", attrs: {}, kids: [], text: "", raw: "" };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<[?!][^>]*>|<\/([^\s>]+)\s*>|<([^\s\/>]+)((?:\s+[^\s=>\/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|</g;
  let m;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) { top.text += m[1]; top.raw += esc(m[1]); }
    else if (m[2]) {
      const t = m[2].toUpperCase();
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === t) { stack.length = i; break; }
    } else if (m[3]) {
      const node = { tag: m[3].toUpperCase(), attrs: {}, kids: [], text: "", raw: "" };
      for (const a of (m[4] || "").matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
        node.attrs[a[1].toUpperCase()] = unesc(a[2] ?? a[3]);
      top.kids.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6]) { top.text += unesc(m[6]); top.raw += m[6]; } // raw keeps codes like &#4; for sending back
  }
  return root;
}
function findAll(node, tag, out = []) {
  for (const k of node.kids) { if (k.tag === tag) out.push(k); else findAll(k, tag, out); }
  return out;
}
const child = (n, tag) => n.kids.find((k) => k.tag === tag);
const childText = (n, tag) => (child(n, tag)?.text || "").trim();
const firstText = (n, tag) => (findAll(n, tag)[0]?.text || "").trim();

// ---------- money: whole paise, Dr positive ----------
// Raw Tally amounts are negative for debit. Returns null when the text is not a readable amount.
function rawPaise(text) {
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
const drPaise = (t) => { const r = rawPaise(t); return r === null ? null : r === 0 ? 0 : -r; };
const rupees = (p) => (p === null ? null : p / 100);
const drcr = (p) => (p === null ? "unreadable" : p === 0 ? "0.00" : (Math.abs(p) / 100).toFixed(2) + (p > 0 ? " Dr" : " Cr"));

// ---------- dates ----------
const pad = (n) => String(n).padStart(2, "0");
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function isoDate(s, label = "date") {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (!m || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3])
    throw new TallyError(`${label} must be a real date written YYYY-MM-DD; got "${s}".`);
  return s;
}
const compact = (iso) => iso.replace(/-/g, "");
function fromTallyDate(t) {
  const s = String(t || "").trim();
  let m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[-\s\/]([A-Za-z]{3})[A-Za-z]*[-\s\/](\d{2}|\d{4})$/.exec(s);
  const mi = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
  return mi >= 0 ? `${m[3].length === 2 ? "20" + m[3] : m[3]}-${pad(mi + 1)}-${pad(+m[1])}` : s;
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function period(args) {
  const to = args.to_date ? isoDate(args.to_date, "to_date") : today();
  const y = +to.slice(0, 4), mth = +to.slice(5, 7);
  const from = args.from_date ? isoDate(args.from_date, "from_date") : `${mth >= 4 ? y : y - 1}-04-01`;
  if (from > to) throw new TallyError(`from_date ${from} is after to_date ${to}.`);
  return { from, to };
}

// ---------- transport (one request at a time: Tally is single-threaded) ----------
let chain = Promise.resolve();
const send = (xml, method = "POST") => {
  const run = chain.then(() => rawSend(xml, method));
  chain = run.catch(() => {});
  return run;
};
function decode(buf, type) {
  const cs = /charset=([\w-]+)/i.exec(type || "")?.[1]?.toLowerCase();
  if ((buf[0] === 0xff && buf[1] === 0xfe) || cs === "utf-16" || cs === "utf-16le" || (buf.length > 3 && buf[0] === 0x3c && buf[1] === 0))
    return buf.toString("utf16le").replace(/^\uFEFF/, "");
  return buf.toString("utf8").replace(/^\uFEFF/, "");
}
function rawSend(xml, method) {
  const where = `${CONFIG.host}:${CONFIG.port}`;
  if (!hostAllowed(CONFIG.host)) return Promise.reject(new TallyError(`Not sent to ${where}. ${HOST_RULE}`));
  return new Promise((resolve, reject) => {
    const body = Buffer.from(xml || "", "utf8");
    let connected = false, done = false;
    const fail = (msg) => { if (!done) { done = true; clearTimeout(timer); reject(new TallyError(msg, { uncertain: connected && method === "POST" })); } };
    const req = http.request(
      { host: CONFIG.host, port: CONFIG.port, method, path: "/", agent: false,
        headers: method === "POST" ? { "Content-Type": "text/xml; charset=utf-8", "Content-Length": body.length } : {} },
      (res) => {
        const parts = [];
        res.on("data", (d) => parts.push(d));
        res.on("error", (e) => fail(`Tally broke off its reply (${e.code || e.message}).`));
        res.on("aborted", () => fail("Tally broke off its reply."));
        res.on("end", () => { if (!done) { done = true; clearTimeout(timer); resolve(decode(Buffer.concat(parts), res.headers["content-type"])); } });
      });
    const timer = setTimeout(() => {
      fail(`Tally did not answer within ${CONFIG.timeoutMs / 1000} seconds. Look at the Tally window: a message box or a half-finished entry blocks it. For a heavy report, ask for a shorter period.`);
      req.destroy();
    }, CONFIG.timeoutMs);
    req.on("socket", (s) => s.once("connect", () => { connected = true; }));
    req.on("error", (e) => fail(
      connected ? `The connection to Tally dropped (${e.code || e.message}).`
        : `Cannot reach Tally at ${where} (${e.code || e.message}). Open Tally, load the company, then check F1 > Settings > Connectivity > Client/Server configuration: "TallyPrime acts as" should be Both or Server, port ${CONFIG.port}.`));
    req.end(body);
  });
}

function checkError(doc) {
  const line = findAll(doc, "LINEERROR").map((n) => n.text.trim()).filter(Boolean);
  if (line.length) throw new TallyError(`Tally said: ${line.join("; ")}`);
  const resp = doc.kids.find((k) => k.tag === "RESPONSE");
  if (resp && !resp.kids.length && resp.text.trim()) throw new TallyError(`Tally said: ${resp.text.trim()}`);
  const header = findAll(doc, "HEADER")[0];
  if (header && childText(header, "STATUS") === "0") {
    const data = findAll(doc, "DATA")[0];
    const why = data && (firstText(data, "DESC") || data.text.trim());
    throw new TallyError(`Tally refused the request${why ? `: ${why}` : ". Check the report name and that the company is open."}`);
  }
}

function statics({ company, from, to, extra = {} }) {
  let s = "<SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>";
  if (company) s += `<SVCURRENTCOMPANY>${esc(company)}</SVCURRENTCOMPANY>`;
  if (from) s += `<SVFROMDATE TYPE="Date">${compact(from)}</SVFROMDATE>`;
  if (to) s += `<SVTODATE TYPE="Date">${compact(to)}</SVTODATE>`;
  for (const [k, v] of Object.entries(extra)) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(k)) throw new TallyError(`"${k}" is not a valid Tally variable name.`);
    s += `<${k.toUpperCase()}>${esc(v === true ? "Yes" : v === false ? "No" : v)}</${k.toUpperCase()}>`;
  }
  return `<STATICVARIABLES>${s}</STATICVARIABLES>`;
}
async function exportReport(name, opts) {
  const xml = `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Data</TYPE><ID>${esc(name)}</ID></HEADER><BODY><DESC>${statics(opts)}</DESC></BODY></ENVELOPE>`;
  const doc = parseXml(await send(xml));
  checkError(doc);
  return doc;
}
async function collection(type, fetch, opts = {}) {
  const filter = opts.filter;
  const xml = `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>JTC Collection</ID></HEADER><BODY><DESC>${statics(opts)}<TDL><TDLMESSAGE>` +
    `<COLLECTION NAME="JTC Collection" ISMODIFY="No" ISFIXED="No" ISINITIALIZE="No" ISOPTION="No" ISINTERNAL="No"><TYPE>${esc(type)}</TYPE>${opts.childOf ? `<CHILDOF>"${esc(opts.childOf)}"</CHILDOF>${opts.below ? "<BELONGSTO>Yes</BELONGSTO>" : ""}` : ""}<FETCH>${fetch.join(", ")}</FETCH>${filter ? "<FILTERS>JTCFilter</FILTERS>" : ""}</COLLECTION>` +
    `${filter ? `<SYSTEM TYPE="Formulae" NAME="JTCFilter">${esc(filter)}</SYSTEM>` : ""}</TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`;
  const doc = parseXml(await send(xml));
  checkError(doc);
  // Tally also sends a CMPINFO block of bare counters with the same tag names; those are not records.
  return findAll(doc, type.startsWith("Vouchers : ") ? "VOUCHER" : type.replace(/\s/g, "").toUpperCase()).filter((n) => n.attrs.NAME || n.kids.length);
}
// Vouchers of a period. Tally finds those of one ledger, group (with its sub-groups) or type by itself,
// which is far quicker than reading every voucher. ids narrows it to particular vouchers.
async function vouchersOf(company, fetch, { from, to, ledger, group, type, ids }) {
  const [kind, childOf] = ledger ? ["Vouchers : Ledger", ledger] : group ? ["Vouchers : Group", group] : type ? ["Vouchers : VoucherType", type] : ["Voucher", ""];
  const plain = childOf.includes('"'); // a name with a quotation mark cannot be passed safely, so read all and let the caller sift
  let filter = "$Date >= ##SVFromDate AND $Date <= ##SVToDate";
  if (ids) filter += ` AND (${ids.map((i) => `$MasterID = ${Number(i)}`).join(" OR ")})`;
  const found = await collection(plain ? "Voucher" : kind, fetch, { company, from, to, filter, ...(plain ? {} : { childOf, below: !ledger && !!group }) });
  const seen = new Set(); // a voucher that touches two ledgers of one group must count once
  return found.filter((v) => { const id = childText(v, "MASTERID"); if (!id) return true; if (seen.has(id)) return false; seen.add(id); return true; });
}
// How many vouchers of each type a period holds, from Tally's own Statistics. Quick for any size of company.
async function voucherCounts(company, from, to) {
  // Statistics also counts ledgers, groups and other masters, so only names that are voucher types are kept.
  const known = new Set((await collection("VoucherType", ["Name"], { company })).map(nameOf));
  const doc = await exportReport("Statistics", { company, from, to }), env = doc.kids.find((k) => k.tag === "ENVELOPE") || doc, types = []; let name = "";
  for (const k of env.kids) {
    if (k.tag === "STATNAME") name = k.text.trim();
    else if (k.tag === "STATVALUE" && name) { if (known.has(name)) types.push({ name, count: Number((firstText(k, "STATDIRECT") || "0").replace(/[^\d]/g, "")) || 0 }); name = ""; }
  }
  return types;
}
const TOO_MANY = 15000;
async function guardSize(company, { from, to, ledger, group, type }) {
  if (ledger || group) return;
  let types; try { types = await voucherCounts(company, from, to); } catch { return; } // only a safeguard
  const n = types.filter((t) => !type || t.name.toLowerCase() === type.toLowerCase()).reduce((s, t) => s + t.count, 0);
  if (n > TOO_MANY) throw new TallyError(`That is ${n.toLocaleString("en-IN")} vouchers, which would keep Tally busy for minutes. Choose a ledger, a group or a voucher type, or a shorter period.`);
}
const nameOf = (n) => (n.attrs.NAME || childText(n, "NAME") || firstText(n, "NAME")).trim();

// Sends one import. Success only when Tally reports exactly one record created (or altered) and nothing wrong.
async function importOne(company, reportId, message, want = "created") {
  const xml = `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>${reportId}</ID></HEADER><BODY><DESC><STATICVARIABLES><SVCURRENTCOMPANY>${esc(company)}</SVCURRENTCOMPANY></STATICVARIABLES></DESC><DATA><TALLYMESSAGE xmlns:UDF="TallyUDF">${message}</TALLYMESSAGE></DATA></BODY></ENVELOPE>`;
  const doc = parseXml(await send(xml));
  const has = (t) => findAll(doc, t).length > 0;
  const num = (t) => Number(firstText(doc, t) || 0);
  const r = { created: num("CREATED"), altered: num("ALTERED"), cancelled: num("CANCELLED"), ignored: num("IGNORED"), errors: num("ERRORS"), exceptions: num("EXCEPTIONS"),
    id: firstText(doc, "LASTVCHID") || null, messages: findAll(doc, "LINEERROR").map((n) => n.text.trim()).filter(Boolean) };
  // Tally may count a cancellation as cancelled or as altered; the read-back settles it.
  const hit = want === "cancelled" ? Math.max(r.cancelled, r.altered) : r[want];
  const stray = want === "created" ? r.altered + r.cancelled : want === "altered" ? r.created + r.cancelled : r.created;
  if (hit === 1 && !stray && !r.errors && !r.exceptions && !r.messages.length) return { status: "posted", ...r };
  if (r.created || r.altered || r.cancelled || !has("CREATED") && !r.messages.length) {
    if (!has("CREATED") && !has("ALTERED")) { try { checkError(doc); } catch (e) { return { status: "rejected", ...r, messages: [e.message] }; } }
    return { status: "unclear", ...r, messages: r.messages.length ? r.messages : [want !== "created" && r.created ? "Tally CREATED a new voucher instead of changing the existing one." : `Tally's reply did not confirm that exactly one record was ${want}.`] };
  }
  if (!r.messages.length) r.messages.push(r.exceptions
    ? "Tally held it as an import exception (check its import exceptions report). Usual causes: a date outside the books or financial year, or Educational mode, which accepts only some dates."
    : `No record was ${want} and Tally gave no reason. Check the date, voucher type and ledgers.`);
  return { status: "rejected", ...r };
}

module.exports = { CONFIG, TallyError, isLoopback, hostAllowed, HOST_RULE, esc, parseXml, findAll, child, childText, firstText, rawPaise, drPaise, rupees, drcr, isoDate, compact, fromTallyDate, today, period, send, exportReport, collection, vouchersOf, voucherCounts, guardSize, nameOf, importOne };
