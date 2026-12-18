"use strict";
// Encrypted edit backups: what is on disk, tampering, the key, older plain backups, and the tools that read them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { execFileSync } = require("node:child_process");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tally-backups-"));
process.env.TALLY_BACKUP_DIR = dir;
const T = require("../app/core/tally.js");
const V = require("../app/core/vault.js");
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const sample = (id, company = "Sharma Textiles Pvt Ltd") => ({ edit_id: id, kind: "edit", company, made: "2026-12-18T10:00:00.000Z",
  items: [{ id: "101", before: { date: "2026-11-02", type: "Payment", number: "17", narration: "Paid to Vardhman Yarns" }, change: { narration: "Yarn, Nov" }, original_lines: [] }] });
const fresh = () => { for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f)); V._useProtector("file-permissions"); };

test("a backup is stored encrypted and reads back exactly", async () => {
  fresh();
  const file = V.fileFor("2026-12-18", "1a2b3c4d");
  await V.writeBackup(file, "1a2b3c4d", sample("1a2b3c4d"));
  assert.match(path.basename(file), /^2026-12-18 edit 1a2b3c4d\.tdbak$/);
  const raw = fs.readFileSync(file, "utf8");
  for (const secret of ["Sharma", "Vardhman", "Payment", "narration"]) assert.ok(!raw.includes(secret), secret);
  assert.equal(JSON.parse(raw).alg, "AES-256-GCM");
  assert.deepEqual(await V.readBackup(file), sample("1a2b3c4d"));
  if (process.platform !== "win32") {
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.join(dir, V.KEY_FILE)).mode & 0o777, 0o600);
  }
});

test("a backup is never overwritten", async () => {
  fresh();
  const file = V.fileFor("2026-12-18", "00000001");
  await V.writeBackup(file, "00000001", sample("00000001"));
  await assert.rejects(V.writeBackup(file, "00000001", sample("00000001", "Other")), /EEXIST/);
});

test("a changed backup is refused", async () => {
  fresh();
  const file = V.fileFor("2026-12-18", "00000002");
  await V.writeBackup(file, "00000002", sample("00000002"));
  const env = JSON.parse(fs.readFileSync(file, "utf8"));
  const data = Buffer.from(env.data, "base64"); data[5] ^= 1; env.data = data.toString("base64");
  fs.writeFileSync(file, JSON.stringify(env));
  await assert.rejects(V.readBackup(file), /cannot be decrypted/);
});

test("a backup renamed to another edit is refused", async () => {
  fresh();
  const file = V.fileFor("2026-12-18", "00000003");
  await V.writeBackup(file, "00000003", sample("00000003"));
  const other = V.fileFor("2026-12-18", "00000004");
  fs.renameSync(file, other);
  await assert.rejects(V.readBackup(other), /cannot be decrypted/);
});

test("without its key a backup cannot be read", async () => {
  fresh();
  const file = V.fileFor("2026-12-18", "00000005");
  await V.writeBackup(file, "00000005", sample("00000005"));
  fs.rmSync(path.join(dir, V.KEY_FILE));
  V._useProtector("file-permissions"); // forget the key held in memory
  await assert.rejects(V.readBackup(file), /cannot be decrypted/);
});

test("on Windows the key is stored wrapped, and only the same user can unwrap it", async () => {
  fresh();
  let allowed = true;
  const flip = (b) => Buffer.from(b.map((x) => x ^ 0x5a));
  V._useProtector("dpapi-user", { protect: async (b) => Buffer.concat([Buffer.from("WRAP"), flip(b)]),
    unprotect: async (b) => { if (!allowed) throw new Error("Key not valid for use in specified state."); return flip(b.subarray(4)); } });
  const file = V.fileFor("2026-12-18", "00000006");
  await V.writeBackup(file, "00000006", sample("00000006"));
  const saved = JSON.parse(fs.readFileSync(path.join(dir, V.KEY_FILE), "utf8"));
  assert.equal(saved.protect, "dpapi-user");
  assert.ok(Buffer.from(saved.key, "base64").subarray(0, 4).equals(Buffer.from("WRAP")));
  V._useProtector("dpapi-user"); // as after a restart
  assert.equal((await V.readBackup(file)).company, "Sharma Textiles Pvt Ltd");
  allowed = false; V._useProtector("dpapi-user");
  await assert.rejects(V.readBackup(file), /only by the Windows user who made it/);
  V._useProtector("file-permissions");
});

test("older plain backups are still read, then encrypted in place", async () => {
  fresh();
  const old = path.join(dir, "2026-10-01 edit 0000000a.json");
  fs.writeFileSync(old, JSON.stringify(sample("0000000a"), null, 1));
  fs.utimesSync(old, new Date("2026-10-01"), new Date("2026-10-01"));
  fs.writeFileSync(path.join(dir, "2026-10-02 edit 0000000b.json"), "{ not json");
  await V.writeBackup(V.fileFor("2026-12-18", "0000000c"), "0000000c", sample("0000000c"));
  assert.deepEqual(await V.readBackup(old), sample("0000000a"));
  assert.deepEqual(V.listBackups().map((b) => b.editId), ["0000000c", "0000000b", "0000000a"]);

  const r = await V.encryptOldBackups();
  assert.equal(r.encrypted, 1);
  assert.equal(r.failed.length, 1, "a damaged file is left alone and reported");
  assert.ok(!fs.existsSync(old));
  const now = V.findBackup("0000000a");
  assert.match(now, /edit 0000000a\.tdbak$/);
  assert.ok(!fs.readFileSync(now, "utf8").includes("Sharma"));
  assert.deepEqual(await V.readBackup(now), sample("0000000a"));
  assert.equal(V.listBackups().at(-1).editId, "0000000a", "keeps its place in the list");
});

test("Past edits lists encrypted and older backups, and reports unreadable ones", async () => {
  fresh();
  const { tools } = require("../app/core/tools.js");
  const list = tools.find((t) => t.name === "tally_list_edits");
  await V.writeBackup(V.fileFor("2026-12-18", "0000000d"), "0000000d", sample("0000000d"));
  fs.writeFileSync(path.join(dir, "2026-10-01 edit 0000000e.json"), JSON.stringify(sample("0000000e", "Kaveri Agro Foods")));
  const bad = V.fileFor("2026-12-17", "0000000f");
  fs.writeFileSync(bad, JSON.stringify({ format: "tally-direct-backup", v: 1, alg: "AES-256-GCM", edit_id: "0000000f", iv: "AAAAAAAAAAAAAAAA", tag: "AAAAAAAAAAAAAAAAAAAAAA==", data: "AAAA" }));
  const r = await list.run({});
  assert.deepEqual(r.edits.map((e) => e.edit_id).sort(), ["0000000d", "0000000e"]);
  assert.equal(r.unreadable.length, 1);
  assert.equal((await list.run({ company: "Kaveri Agro Foods" })).edits.length, 1);
});

test("undo decrypts the backup before it asks Tally", async () => {
  fresh();
  const port = await new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
  T.CONFIG.port = port; // nothing listens there
  const { tools } = require("../app/core/tools.js");
  const undo = tools.find((t) => t.name === "tally_prepare_undo");
  const file = V.fileFor("2026-12-18", "00000010");
  await V.writeBackup(file, "00000010", sample("00000010"));
  await assert.rejects(undo.run({ edit_id: "00000010" }), /Cannot reach Tally/, "read the backup, then tried Tally");
  await assert.rejects(undo.run({ edit_id: "00000011" }), /No backup for edit 00000011/);
  const env = JSON.parse(fs.readFileSync(file, "utf8")); env.tag = Buffer.alloc(16).toString("base64"); fs.writeFileSync(file, JSON.stringify(env));
  await assert.rejects(undo.run({ edit_id: "00000010" }), /cannot be decrypted/);
});

test("read-backup prints a backup for the same user", async () => {
  fresh();
  const file = V.fileFor("2026-12-18", "00000012");
  await V.writeBackup(file, "00000012", sample("00000012"));
  const out = execFileSync(process.execPath, [path.join(__dirname, "..", "app", "read-backup.js"), file], { cwd: os.tmpdir(), env: { ...process.env, TALLY_BACKUP_DIR: "" } });
  assert.deepEqual(JSON.parse(out), sample("00000012"));
});
