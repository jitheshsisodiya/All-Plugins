"use strict";
// The local server's sign-in: the page never carries the API key, opens only through a one-time link
// printed in the console, and settings change only from a signed-in page. Runs the real server.js
// in a temporary folder, with no Tally behind it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");

let child, port, home, key, output = "";
const base = () => `http://localhost:${port}`;
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
const links = () => [...output.matchAll(/http:\/\/localhost:\d+\/open\/[0-9a-f]{64}/g)].map((m) => m[0]);
async function waitFor(check, what) {
  for (let i = 0; i < 100; i++) { const v = check(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error(`timed out waiting for ${what}; output so far:\n${output}`);
}
const get = (p, headers = {}) => fetch(base() + p, { headers, redirect: "manual" });
async function signIn() {
  const link = await waitFor(() => links().at(-1), "a link");
  const r = await get(link.slice(base().length));
  assert.equal(r.status, 303);
  return r.headers.get("set-cookie").split(";")[0];
}

test.before(async () => {
  port = await freePort();
  const tally = await freePort(); // nothing listens there
  home = fs.mkdtempSync(path.join(os.tmpdir(), "tally-direct-"));
  fs.writeFileSync(path.join(home, "settings.json"), JSON.stringify({ tally_host: "localhost", tally_port: tally, app_port: port, default_company: "", allow_posting: false, allow_editing: false, seconds_to_wait_for_tally: 10 }));
  child = spawn(process.execPath, [path.join(__dirname, "..", "app", "server.js")], { env: { ...process.env, TALLY_DIRECT_HOME: home, TALLY_BACKUP_DIR: path.join(home, "backups"), TALLY_EXPORT_DIR: path.join(home, "exports"), NO_OPEN: "1" }, stdio: ["pipe", "pipe", "pipe"] });
  child.stdout.on("data", (d) => { output += d; });
  child.stderr.on("data", (d) => { output += d; });
  await waitFor(() => links().length, "the server to start");
  key = fs.readFileSync(path.join(home, "api-key.txt"), "utf8").trim();
});
test.after(() => { child.kill(); fs.rmSync(home, { recursive: true, force: true }); });

test("api-key.txt is readable by this account only", { skip: process.platform === "win32" }, () => {
  assert.equal(fs.statSync(path.join(home, "api-key.txt")).mode & 0o777, 0o600);
  assert.doesNotMatch(output, /WARNING: api-key/);
});

test("the console shows a one-time link and no key", () => {
  assert.equal(links().length, 1);
  assert.ok(!output.includes(key));
});

test("without signing in, the page is locked and holds no key", async () => {
  const r = await get("/");
  assert.equal(r.status, 401);
  const html = await r.text();
  assert.ok(!html.includes(key));
  assert.match(html, /press <b>Enter<\/b>/);
});

test("a link signs the browser in once, with a cookie scripts cannot read", async () => {
  const link = links().at(-1).slice(base().length);
  const r = await get(link);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get("location"), "/");
  const cookie = r.headers.get("set-cookie");
  assert.match(cookie, new RegExp(`^tally_direct_${port}=[0-9a-f]{64}; HttpOnly; SameSite=Strict; Path=/$`));
  assert.equal((await get(link)).status, 403, "a used link does not work again");
  const page = await get("/", { Cookie: cookie.split(";")[0] });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(!html.includes(key), "the page does not carry the key");
  assert.ok(!html.includes("__KEY__"));
});

test("made-up and missing links are refused", async () => {
  assert.equal((await get(`/open/${"0".repeat(64)}`)).status, 403);
  assert.equal((await get("/open")).status, 403);
  assert.equal((await get("/open/")).status, 403);
  assert.equal((await get("/", { Cookie: `tally_direct_${port}=${"0".repeat(64)}` })).status, 401);
});

test("Enter in the console gives a new link", async () => {
  const before = links().length;
  child.stdin.write("\n");
  await waitFor(() => links().length > before, "a new link");
  assert.ok(await signIn());
});

test("the page's API calls need the cookie and the page header together", async () => {
  const cookie = await (async () => { child.stdin.write("\n"); await waitFor(() => links().length > 2, "a link"); return signIn(); })();
  assert.equal((await get("/api/info", { "X-Tally-Direct": "page", Cookie: cookie })).status, 200);
  assert.equal((await get("/api/info", { Cookie: cookie })).status, 401, "cookie alone");
  const stale = await get("/api/info", { "X-Tally-Direct": "page" });
  assert.equal(stale.status, 401, "header alone");
  assert.match((await stale.json()).error, /no longer signed in/);
  assert.equal((await get("/api/info", { "X-Tally-Direct": "page", Cookie: cookie, Origin: "http://evil.example" })).status, 403);
});

test("other programs still use the API key", async () => {
  assert.equal((await get("/api/info", { "X-Api-Key": key })).status, 200);
  assert.equal((await get("/api/info", { "X-Api-Key": "f".repeat(48) })).status, 401);
  assert.equal((await get("/api/info")).status, 401);
});

test("settings change only from a signed-in page, not with the key", async () => {
  const post = (headers) => fetch(`${base()}/api/settings`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ seconds_to_wait_for_tally: 30 }) });
  const withKey = await post({ "X-Api-Key": key, Origin: base() });
  assert.equal(withKey.status, 403);
  child.stdin.write("\n");
  await waitFor(() => links().length > 3, "a link");
  const cookie = await signIn();
  const fromPage = await post({ "X-Tally-Direct": "page", Cookie: cookie, Origin: base() });
  assert.equal(fromPage.status, 200);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, "settings.json"), "utf8")).seconds_to_wait_for_tally, 30);
});

test("requests naming another host are refused (DNS rebinding)", async () => {
  const status = await new Promise((ok, no) => require("node:http").get({ host: "127.0.0.1", port, path: "/", headers: { Host: `evil.example:${port}` } }, (r) => { r.resume(); ok(r.statusCode); }).on("error", no));
  assert.equal(status, 403);
});
