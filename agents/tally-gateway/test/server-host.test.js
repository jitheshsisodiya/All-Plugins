"use strict";
// Which Tally the local server will talk to: this computer only, unless settings.json approves one other.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");

const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
const homes = [];
// Starts server.js with these settings; resolves when it is running (with a sign-in link) or has exited.
async function start(extra) {
  const port = await freePort();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "tally-direct-host-")); homes.push(home);
  fs.writeFileSync(path.join(home, "settings.json"), JSON.stringify({ tally_host: "localhost", tally_port: 9, app_port: port, allow_posting: false, allow_editing: false, seconds_to_wait_for_tally: 10, ...extra }));
  const child = spawn(process.execPath, [path.join(__dirname, "..", "app", "server.js")], { env: { ...process.env, TALLY_DIRECT_HOME: home, TALLY_BACKUP_DIR: path.join(home, "backups"), TALLY_EXPORT_DIR: path.join(home, "exports"), NO_OPEN: "1" }, stdio: ["pipe", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", (d) => { output += d; });
  child.stderr.on("data", (d) => { output += d; });
  const code = await new Promise((ok) => {
    child.on("exit", (c) => ok(c));
    const poll = setInterval(() => { if (/\/open\/[0-9a-f]{64}/.test(output)) { clearInterval(poll); ok(null); } }, 50);
    child.on("exit", () => clearInterval(poll));
  });
  return { child, port, home, code, out: () => output };
}
test.after(() => { for (const h of homes) fs.rmSync(h, { recursive: true, force: true }); });

test("refuses to start with Tally on another computer that was not approved", async () => {
  const s = await start({ tally_host: "192.168.1.20" });
  assert.equal(s.code, 1);
  assert.match(s.out(), /only to Tally on this computer/);
});

test("refuses an approved host that is not a computer name", async () => {
  const s = await start({ approved_remote_tally_host: "http://x" });
  assert.equal(s.code, 1);
  assert.match(s.out(), /approved_remote_tally_host/);
});

test("starts with an approved computer, and warns in the window", async () => {
  const s = await start({ tally_host: "tally-server", approved_remote_tally_host: "tally-server" });
  try {
    assert.equal(s.code, null);
    assert.match(s.out(), /WARNING: Tally is on another computer \(tally-server\)/);
  } finally { s.child.kill(); }
});

test("the page cannot move Tally to another computer", async () => {
  const s = await start({});
  try {
    assert.equal(s.code, null);
    assert.doesNotMatch(s.out(), /WARNING/);
    const base = `http://localhost:${s.port}`;
    const link = s.out().match(/http:\/\/localhost:\d+(\/open\/[0-9a-f]{64})/)[1];
    const cookie = (await fetch(base + link, { redirect: "manual" })).headers.get("set-cookie").split(";")[0];
    const save = (tally_host) => fetch(`${base}/api/settings`, { method: "POST", headers: { "Content-Type": "application/json", "X-Tally-Direct": "page", Cookie: cookie, Origin: base }, body: JSON.stringify({ tally_host }) });
    const refused = await save("192.168.1.20");
    assert.equal(refused.status, 400);
    assert.match((await refused.json()).error, /only to Tally on this computer/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(s.home, "settings.json"), "utf8")).tally_host, "localhost", "nothing saved");
    assert.equal((await save("127.0.0.1")).status, 200);
    const approve = await fetch(`${base}/api/settings`, { method: "POST", headers: { "Content-Type": "application/json", "X-Tally-Direct": "page", Cookie: cookie, Origin: base }, body: JSON.stringify({ approved_remote_tally_host: "192.168.1.20" }) });
    assert.equal(approve.status, 400, "the approval cannot be set from the page");
  } finally { s.child.kill(); }
});

test("on start, older plain backups are encrypted", async () => {
  const port = await freePort();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "tally-direct-host-")); homes.push(home);
  const backups = path.join(home, "backups"); fs.mkdirSync(backups);
  fs.writeFileSync(path.join(backups, "2026-10-01 edit 0000abcd.json"), JSON.stringify({ edit_id: "0000abcd", kind: "edit", company: "Demo", made: "2026-10-01T00:00:00Z", items: [] }));
  fs.writeFileSync(path.join(home, "settings.json"), JSON.stringify({ tally_host: "localhost", tally_port: 9, app_port: port }));
  const child = spawn(process.execPath, [path.join(__dirname, "..", "app", "server.js")], { env: { ...process.env, TALLY_DIRECT_HOME: home, TALLY_BACKUP_DIR: backups, NO_OPEN: "1" }, stdio: ["pipe", "pipe", "pipe"] });
  let output = ""; child.stdout.on("data", (d) => { output += d; }); child.stderr.on("data", (d) => { output += d; });
  try {
    for (let i = 0; i < 100 && !/Encrypted 1 edit backup/.test(output); i++) await new Promise((r) => setTimeout(r, 50));
    assert.match(output, /Encrypted 1 edit backup/);
    assert.deepEqual(fs.readdirSync(backups).sort(), ["2026-10-01 edit 0000abcd.tdbak", "backup-key.dat"]);
  } finally { child.kill(); }
});

test("an api-key.txt copied from an older version is kept and locked down", { skip: process.platform === "win32" }, async () => {
  const port = await freePort();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "tally-direct-host-")); homes.push(home);
  const key = "ab".repeat(24);
  fs.writeFileSync(path.join(home, "api-key.txt"), key, { mode: 0o644 });
  fs.writeFileSync(path.join(home, "settings.json"), JSON.stringify({ tally_host: "localhost", tally_port: 9, app_port: port }));
  const child = spawn(process.execPath, [path.join(__dirname, "..", "app", "server.js")], { env: { ...process.env, TALLY_DIRECT_HOME: home, TALLY_BACKUP_DIR: path.join(home, "b"), NO_OPEN: "1" }, stdio: ["pipe", "pipe", "pipe"] });
  let output = ""; child.stdout.on("data", (d) => { output += d; });
  try {
    for (let i = 0; i < 100 && !/\/open\//.test(output); i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(fs.readFileSync(path.join(home, "api-key.txt"), "utf8"), key);
    assert.equal(fs.statSync(path.join(home, "api-key.txt")).mode & 0o777, 0o600);
    assert.equal((await fetch(`http://localhost:${port}/api/info`, { headers: { "X-Api-Key": key } })).status, 200);
  } finally { child.kill(); }
});
