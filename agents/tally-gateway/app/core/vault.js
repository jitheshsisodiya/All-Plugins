"use strict";
// Edit backups are full copies of client vouchers, so they are encrypted at rest: compressed, then AES-256-GCM,
// bound to their edit_id so one file cannot stand in for another. The data key sits beside them in
// backup-key.dat, itself protected: on Windows by DPAPI for the Windows user who runs Tally Direct, so other users
// of the same computer, or anyone who copies the folder, cannot read the backups; elsewhere by file permissions.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");
const { execFile } = require("child_process");
const { CONFIG, TallyError } = require("./tally.js");

const KEY_FILE = "backup-key.dat", FORMAT = "tally-direct-backup", EXT = ".tdbak";
const NAME = / edit ([0-9a-f]{8})\.(json|tdbak)$/; // .json: a backup from before 1.7.0, not encrypted

// DPAPI through Windows PowerShell, which every supported Windows has. The secret goes in on stdin, never on the
// command line, where other users could see it.
function powershell(op, input) {
  const script = "Add-Type -AssemblyName System.Security;" +
    "$d=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim());" +
    "$e=[Text.Encoding]::UTF8.GetBytes('Tally Direct edit backups');" +
    `[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${op}($d,$e,[Security.Cryptography.DataProtectionScope]::CurrentUser))`;
  return new Promise((ok, no) => {
    const child = execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 60000 },
      (e, out) => (e ? no(e) : ok(Buffer.from(String(out).trim(), "base64"))));
    child.stdin.end(input.toString("base64"));
  });
}
const protectors = {
  "dpapi-user": { protect: (b) => powershell("Protect", b), unprotect: (b) => powershell("Unprotect", b) },
  "file-permissions": { protect: async (b) => b, unprotect: async (b) => b },
};
let protectWith = process.platform === "win32" ? "dpapi-user" : "file-permissions";

const keyFile = () => path.join(CONFIG.backupDir, KEY_FILE);
async function loadKey(retry = true) {
  const file = keyFile();
  let saved;
  try { saved = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { if (e.code !== "ENOENT") throw new TallyError(`The backup key ${file} cannot be read (${e.message}).`); }
  if (saved) {
    const p = saved.v === 1 && protectors[saved.protect];
    if (!p) throw new TallyError(`The backup key ${file} is not one this version understands.`);
    let key;
    try { key = await p.unprotect(Buffer.from(String(saved.key), "base64")); }
    catch { throw new TallyError(`The backup key ${file} can be unlocked only by the Windows user who made it, on this computer. Run Tally Direct as that user.`); }
    if (key.length !== 32) throw new TallyError(`The backup key ${file} is damaged.`);
    return key;
  }
  fs.mkdirSync(CONFIG.backupDir, { recursive: true, mode: 0o700 });
  const key = crypto.randomBytes(32);
  let wrapped;
  try { wrapped = await protectors[protectWith].protect(key); }
  catch (e) { throw new TallyError(`Windows could not protect the backup key, so no backup was made (${e.message}).`); }
  try { fs.writeFileSync(file, JSON.stringify({ v: 1, protect: protectWith, key: wrapped.toString("base64"), made: new Date().toISOString() }) + "\n", { flag: "wx", mode: 0o600 }); }
  catch (e) { if (e.code === "EEXIST" && retry) return loadKey(false); throw new TallyError(`The backup key could not be saved in ${CONFIG.backupDir} (${e.message}).`); }
  return key;
}
let keyPromise = null, keyFor = "";
function dataKey() {
  if (keyFor !== CONFIG.backupDir) { keyPromise = null; keyFor = CONFIG.backupDir; }
  return (keyPromise ||= loadKey().catch((e) => { keyPromise = null; throw e; }));
}

const aad = (editId) => Buffer.from(`${FORMAT}:${editId}`);
const fileFor = (day, editId) => path.join(CONFIG.backupDir, `${day} edit ${editId}${EXT}`);

// Writes a new backup; never overwrites one.
async function writeBackup(file, editId, obj) {
  if (!/^[0-9a-f]{8}$/.test(editId)) throw new TallyError("Not a valid edit_id.");
  const key = await dataKey(), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(aad(editId));
  const data = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(obj), "utf8"))), c.final()]);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify({ format: FORMAT, v: 1, alg: "AES-256-GCM", edit_id: editId, iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") }) + "\n", { flag: "wx", mode: 0o600 });
}

// Reads a backup of either kind. The edit_id comes from the file name, which the contents must match.
async function readBackup(file) {
  const m = NAME.exec(path.basename(file));
  if (!m) throw new TallyError(`${path.basename(file)} is not a backup file.`);
  let env;
  try { env = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw new TallyError(`The backup ${file} cannot be read (${e.message}).`); }
  if (m[2] === "json") return env;
  if (env.format !== FORMAT || env.v !== 1 || env.alg !== "AES-256-GCM") throw new TallyError(`The backup ${file} is not in a format this version understands.`);
  const key = await dataKey();
  let obj;
  try {
    const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(env.iv, "base64"));
    d.setAAD(aad(m[1]));
    d.setAuthTag(Buffer.from(env.tag, "base64"));
    obj = JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(Buffer.from(env.data, "base64")), d.final()])).toString("utf8"));
  } catch { throw new TallyError(`The backup ${file} cannot be decrypted: it was changed, or it was made with another backup key.`); }
  if (obj.edit_id !== m[1]) throw new TallyError(`The backup ${file} does not belong to edit ${m[1]}.`);
  return obj;
}

// Backup files in the folder, newest first. An edit with both kinds (mid-conversion) is listed once, encrypted.
function listBackups() {
  let names = [];
  try { names = fs.readdirSync(CONFIG.backupDir).filter((f) => NAME.test(f)); } catch { return []; }
  const by = new Map();
  for (const f of names) { const id = NAME.exec(f)[1]; if (!by.has(id) || f.endsWith(EXT)) by.set(id, f); }
  return [...by].map(([editId, f]) => ({ editId, file: path.join(CONFIG.backupDir, f), t: fs.statSync(path.join(CONFIG.backupDir, f)).mtimeMs })).sort((x, y) => y.t - x.t);
}
const findBackup = (editId) => listBackups().find((b) => b.editId === editId)?.file;

// Replaces backups from before 1.7.0 with encrypted ones. A plain file is removed only after its encrypted copy
// has been read back and matches it exactly.
async function encryptOldBackups() {
  let names = [];
  try { names = fs.readdirSync(CONFIG.backupDir).filter((f) => / edit [0-9a-f]{8}\.json$/.test(f)); } catch { return { encrypted: 0, failed: [] }; }
  let encrypted = 0; const failed = [];
  for (const f of names) {
    const plain = path.join(CONFIG.backupDir, f), id = NAME.exec(f)[1], target = plain.slice(0, -".json".length) + EXT;
    try {
      const obj = JSON.parse(fs.readFileSync(plain, "utf8"));
      if (!fs.existsSync(target)) await writeBackup(target, id, obj);
      if (JSON.stringify(await readBackup(target)) !== JSON.stringify(obj)) throw new Error("the encrypted copy does not match");
      const { mtime } = fs.statSync(plain);
      fs.utimesSync(target, mtime, mtime); // keep its place in Past edits
      fs.unlinkSync(plain);
      encrypted++;
    } catch (e) { failed.push(`${f}: ${e.message}`); }
  }
  return { encrypted, failed };
}

module.exports = { writeBackup, readBackup, listBackups, findBackup, fileFor, encryptOldBackups, KEY_FILE, EXT,
  _useProtector(name, impl) { if (impl) protectors[name] = impl; protectWith = name; keyPromise = null; } }; // for tests
