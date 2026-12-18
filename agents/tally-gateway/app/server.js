"use strict";
// Tally Direct: a local web page and JSON API in front of Tally. No AI, no internet, no extra packages.
const fs = require("fs");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

const HOME = process.env.TALLY_DIRECT_HOME || path.join(__dirname, "..");
let set = {};
try { set = JSON.parse(fs.readFileSync(path.join(HOME, "settings.json"), "utf8").replace(/^\uFEFF/, "")); }
catch (e) { console.error(`settings.json could not be read: ${e.message}`); process.exit(1); }
const give = (k, v) => { if (v !== undefined && v !== "") process.env[k] = String(v); };
give("TALLY_HOST", set.tally_host); give("TALLY_PORT", set.tally_port); give("TALLY_COMPANY", set.default_company); give("TALLY_TIMEOUT_SECONDS", set.seconds_to_wait_for_tally);
process.env.TALLY_APPROVED_REMOTE_HOST = typeof set.approved_remote_tally_host === "string" ? set.approved_remote_tally_host.trim() : ""; // from the file only
process.env.TALLY_ALLOW_PUSH = String(set.allow_posting === true);
process.env.TALLY_ALLOW_EDIT = String(set.allow_editing === true);

const { CONFIG, TallyError, isLoopback, hostAllowed, HOST_RULE } = require("./core/tally.js");
const HOSTNAME = /^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$/;
if (CONFIG.approvedRemoteHost && (!HOSTNAME.test(CONFIG.approvedRemoteHost) || isLoopback(CONFIG.approvedRemoteHost))) {
  console.error(`approved_remote_tally_host in settings.json must be the name or address of one other computer; got "${CONFIG.approvedRemoteHost}".`); process.exit(1);
}
if (!hostAllowed(CONFIG.host)) { console.error(`settings.json has tally_host "${CONFIG.host}". ${HOST_RULE}`); process.exit(1); }
const { tools } = require("./core/tools.js");
const { checkArgs } = require("./core/args.js");
const { protectFile } = require("./core/keyfile.js");
const PORT = Number(set.app_port) || 9100, VERSION = "1.8.0";
const byName = new Map(tools.map((t) => [t.name.replace(/^tally_/, ""), t]));
const allowed = (t) => (CONFIG.allowPush || !t.push) && (CONFIG.allowEdit || !t.edit);

// Other programs must send this key, so a web page you happen to open cannot use your Tally.
const keyFile = path.join(HOME, "api-key.txt");
let KEY = "", keyProblem = null; try { KEY = fs.readFileSync(keyFile, "utf8").trim(); } catch { /* first run */ }
if (!/^[0-9a-f]{48}$/.test(KEY)) {
  KEY = crypto.randomBytes(24).toString("hex");
  fs.writeFileSync(keyFile, "", { mode: 0o600 }); // empty until only this account can read it
  keyProblem = protectFile(keyFile);
  fs.writeFileSync(keyFile, KEY);
} else keyProblem = protectFile(keyFile); // every start: covers a key copied from an older version
const keyOk = (k) => typeof k === "string" && k.length === KEY.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(KEY));
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

// The page never holds the key. Any user signed in to this computer can load a localhost page (on a shared
// Remote Desktop server that means every user), so the page opens only through a one-time link shown in this
// window, which belongs to whoever started Tally Direct. The link is exchanged for a session cookie that the
// page's scripts cannot read. Other programs keep using the key.
const LINK_MINUTES = 10, IDLE_HOURS = 12, MAX_SESSIONS = 20;
const COOKIE = `tally_direct_${PORT}`; // cookies ignore the port, so name it after this one
const links = new Map(), sessions = new Map(); // token -> expiry time
const token = () => crypto.randomBytes(32).toString("hex");
const sameText = (a, b) => typeof a === "string" && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
function newLink() {
  const now = Date.now();
  for (const [t, until] of links) if (until < now) links.delete(t);
  const t = token();
  links.set(t, now + LINK_MINUTES * 60000);
  return `http://localhost:${PORT}/open/${t}`; // letters and digits only, so cmd passes it to the browser as it is
}
function useLink(t) {
  const now = Date.now();
  for (const [k, until] of links) if (typeof t === "string" && sameText(t, k)) { links.delete(k); return until >= now; }
  return false;
}
function newSession() {
  while (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value); // oldest first
  const t = token();
  sessions.set(t, Date.now() + IDLE_HOURS * 3600000);
  return t;
}
function sessionOk(req) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(String(req.headers.cookie || ""));
  if (!m) return false;
  const now = Date.now();
  for (const [t, until] of sessions) {
    if (until < now) { sessions.delete(t); continue; }
    if (sameText(m[1], t)) { sessions.set(t, now + IDLE_HOURS * 3600000); return true; }
  }
  return false;
}
// A request from the page itself: the session cookie plus a header that another web site cannot add
// (the browser would first ask this server, which never agrees), on top of the Origin and Host checks.
const fromPage = (req) => req.headers["x-tally-direct"] === "page" && sessionOk(req);
const LOCKED = (why) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Tally Direct</title><body style="font:16px system-ui,sans-serif;max-width:40em;margin:4em auto;padding:0 1em;color:#222"><h1 style="font-size:1.4em">Tally Direct</h1><p>${why}</p><p>To open the page, go to the black <b>Tally Direct</b> window on this computer and press <b>Enter</b>, or copy the link it shows. Each link works once.</p></body></html>`;
const openPage = (why) => {
  const link = newLink();
  console.log(`\nOpen the page: ${link}\n(${why}The link works once, within ${LINK_MINUTES} minutes. Press Enter here for a new one.)`);
  if (process.platform === "win32" && !process.env.NO_OPEN) spawn("cmd", ["/c", "start", "", link], { detached: true, stdio: "ignore" }).unref();
};

// The Settings button on the page. Takes effect at once and is saved for next time.
const SETTINGS = {
  allow_posting: [(v) => typeof v === "boolean", (v) => { CONFIG.allowPush = v; }],
  allow_editing: [(v) => typeof v === "boolean", (v) => { CONFIG.allowEdit = v; }],
  default_company: [(v) => typeof v === "string" && v.length <= 200, (v) => { CONFIG.company = v; }],
  tally_host: [(v) => typeof v === "string" && HOSTNAME.test(v), (v) => { CONFIG.host = v; }],
  tally_port: [(v) => Number.isInteger(v) && v > 0 && v < 65536 && v !== PORT, (v) => { CONFIG.port = v; }],
  seconds_to_wait_for_tally: [(v) => Number.isInteger(v) && v >= 10 && v <= 3600, (v) => { CONFIG.timeoutMs = v * 1000; }],
};
const settingsNow = () => ({ allow_posting: CONFIG.allowPush, allow_editing: CONFIG.allowEdit, default_company: CONFIG.company, tally_host: CONFIG.host, tally_port: CONFIG.port, seconds_to_wait_for_tally: CONFIG.timeoutMs / 1000 });
function saveSettings(change) {
  for (const [k, v] of Object.entries(change)) if (!SETTINGS[k] || !SETTINGS[k][0](v)) throw new TallyError(`"${k}" is not a setting, or its value is not allowed.`);
  if ("tally_host" in change && !hostAllowed(change.tally_host)) throw new TallyError(`"${change.tally_host}" was not saved. ${HOST_RULE}`);
  const file = path.join(HOME, "settings.json"), next = { ...set, ...change };
  try { fs.writeFileSync(`${file}.new`, JSON.stringify(next, null, 2) + "\n"); fs.renameSync(`${file}.new`, file); }
  catch (e) { throw new TallyError(`The settings could not be saved, so nothing was changed: ${e.message}`); }
  set = next;
  for (const [k, v] of Object.entries(change)) SETTINGS[k][1](v);
  return settingsNow();
}

const fromQuery = (schema, q) => Object.fromEntries([...q].map(([k, v]) => {
  const t = schema.properties[k]?.type;
  return [k, t === "integer" || t === "number" ? Number(v) : t === "boolean" ? v === "true" : t === "object" || t === "array" ? JSON.parse(v) : v];
}));
const body = (req) => new Promise((ok, no) => {
  const parts = []; let n = 0;
  req.on("data", (d) => { n += d.length; if (n > 20e6) { no(new TallyError("That request is too large.")); req.destroy(); } else parts.push(d); });
  req.on("end", () => { try { ok(JSON.parse(Buffer.concat(parts).toString("utf8") || "{}")); } catch { no(new TallyError("The request body is not valid JSON.")); } });
  req.on("error", no);
});

const server = http.createServer(async (req, res) => {
  const send = (code, data, type = "application/json; charset=utf-8", more = {}) => {
    res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", ...more });
    res.end(typeof data === "string" ? data : JSON.stringify(data));
  };
  try {
    const host = String(req.headers.host || "").toLowerCase(), origin = req.headers.origin;
    if (!HOSTS.has(host)) return send(403, { error: "Open this on the Tally computer as http://localhost." });
    if (origin && origin !== `http://${host}`) return send(403, { error: "Requests from other web pages are not allowed." });
    const url = new URL(req.url, `http://${host}`);
    if (url.pathname.startsWith("/open") && req.method === "GET") {
      if (!useLink(/^\/open\/([0-9a-f]{64})$/.exec(url.pathname)?.[1])) return send(403, LOCKED("That link has already been used or has expired."), "text/html; charset=utf-8");
      return send(303, "", "text/plain", { Location: "/", "Set-Cookie": `${COOKIE}=${newSession()}; HttpOnly; SameSite=Strict; Path=/` });
    }
    if (url.pathname === "/" && req.method === "GET") {
      if (!sessionOk(req)) return send(401, LOCKED("This browser is not signed in to Tally Direct."), "text/html; charset=utf-8");
      const nonce = crypto.randomBytes(16).toString("base64");
      return send(200, fs.readFileSync(path.join(__dirname, "page.html"), "utf8").replace("/*EDIT*/", () => fs.readFileSync(path.join(__dirname, "edit.js"), "utf8")).replace(/__NONCE__/g, nonce), "text/html; charset=utf-8",
        { "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, "X-Frame-Options": "DENY" });
    }
    if (!url.pathname.startsWith("/api/")) return send(404, { error: "Not found." });
    const page = fromPage(req);
    if (req.headers["x-tally-direct"] === "page" && !page) return send(401, { error: "This page is no longer signed in (Tally Direct was restarted, or the page was left for many hours). Press Enter in the black Tally Direct window to open it again." });
    if (!page && !keyOk(req.headers["x-api-key"])) return send(401, { error: "Missing or wrong X-Api-Key. It is in api-key.txt." });
    const name = url.pathname.slice(5);
    if (name === "info") return send(200, { version: VERSION, tally: `${CONFIG.host}:${CONFIG.port}`, posting: CONFIG.allowPush, editing: CONFIG.allowPush && CONFIG.allowEdit, settings: settingsNow(), calls: [...byName].filter(([, t]) => allowed(t)).map(([n, t]) => ({ call: n, about: t.title, method: t.annotations.readOnlyHint && !t.push ? "GET or POST" : "POST", fields: t.inputSchema })) });
    if (name === "settings") {
      if (req.method !== "POST" || !/^application\/json/i.test(req.headers["content-type"] || "")) return send(405, { error: "Use POST with JSON." });
      if (!page) return send(403, { error: "Settings can be changed only from the Tally Direct page." });
      return send(200, { settings: saveSettings(await body(req)) });
    }
    const tool = byName.get(name);
    if (!tool) return send(404, { error: `No such call: ${name}. See /api/info.` });
    if (!allowed(tool)) return send(403, { error: "This is switched off. Turn it on with the Settings button on the Tally Direct page." });
    const reads = tool.annotations.readOnlyHint && !tool.push;
    if (req.method !== "POST" && !(req.method === "GET" && reads)) return send(405, { error: "Use POST for this call." });
    if (req.method === "POST" && !/^application\/json/i.test(req.headers["content-type"] || "")) return send(415, { error: "Send JSON (Content-Type: application/json)." });
    const args = req.method === "GET" ? fromQuery(tool.inputSchema, url.searchParams) : await body(req);
    checkArgs(tool.inputSchema, args, "", true);
    const t0 = process.hrtime.bigint(), result = await tool.run(args);
    send(200, { ms: Number((process.hrtime.bigint() - t0) / 1000000n), ...result });
  } catch (e) {
    if (!(e instanceof TallyError) && !(e instanceof SyntaxError)) console.error(e);
    if (!res.headersSent) send(e instanceof TallyError || e instanceof SyntaxError ? 400 : 500, { error: e.message });
  }
});
const show = () => { if (process.platform === "win32" && !process.env.NO_OPEN) spawn("cmd", ["/c", "start", "", `http://localhost:${PORT}`], { detached: true, stdio: "ignore" }).unref(); };
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") { console.error(`Port ${PORT} is in use. If Tally Direct is already running, use that window and press Enter there to open the page; otherwise change app_port in settings.json.`); show(); }
  else console.error(e.message);
  process.exitCode = 1;
});
server.requestTimeout = 0; // a large post can take minutes
server.listen(PORT, "127.0.0.1", () => { console.log(`Tally Direct ${VERSION} is running at http://localhost:${PORT}\nTally: ${CONFIG.host}:${CONFIG.port}   Posting: ${CONFIG.allowPush ? "ON" : "off"}   Editing: ${CONFIG.allowPush && CONFIG.allowEdit ? "ON" : "off"}\nKeep this window open. Close it to stop.`);
  if (!isLoopback(CONFIG.host)) console.warn(`\nWARNING: Tally is on another computer (${CONFIG.host}), approved in settings.json. Its data crosses the network without encryption: use this only on the office network, never over the internet.`);
  process.stdin.on("data", (d) => { if (/[\r\n]/.test(String(d))) openPage(""); }); // only once running, so a failed start still exits
  process.stdin.on("error", () => {}); // no console, as when run by another program
  if (keyProblem) console.warn(`\nWARNING: api-key.txt could not be limited to your account: ${keyProblem}\nOther users of this computer may be able to read the key and use Tally Direct. Keep the Tally Direct folder inside your own user folder (for example Documents) and start it again.`);
  openPage("It opens by itself. ");
  require("./core/vault.js").encryptOldBackups().then(({ encrypted, failed }) => {
    if (encrypted) console.log(`\nEncrypted ${encrypted} edit backup(s) made by an older version.`);
    if (failed.length) console.warn(`\nCould not encrypt ${failed.length} older edit backup(s); they are still in plain text:\n  ${failed.join("\n  ")}`);
  }, (e) => console.warn(`\nOlder edit backups were not encrypted: ${e.message}`));
});
