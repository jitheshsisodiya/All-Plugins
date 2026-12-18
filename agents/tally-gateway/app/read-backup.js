"use strict";
// Prints an edit backup as JSON, for checking it by hand. Only the Windows user who made the backups, on the
// same computer, can read them. Usage:  node app\read-backup.js "<backup file>" > backup.json
// The output holds client vouchers in plain text: delete it when done.
const path = require("path");
const file = process.argv[2];
if (!file) { console.error('Usage: node app\\read-backup.js "<backup file>"'); process.exit(2); }
process.env.TALLY_BACKUP_DIR = path.dirname(path.resolve(file)); // the key sits beside the backups
const { readBackup } = require("./core/vault.js");
readBackup(path.resolve(file)).then(
  (b) => process.stdout.write(JSON.stringify(b, null, 1) + "\n"),
  (e) => { console.error(e.message); process.exit(1); });
