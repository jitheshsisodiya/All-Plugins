"use strict";
// api-key.txt: only the account running Tally Direct may read it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { protectFile, checkReport } = require("../app/core/keyfile.js");

const ME = "S-1-5-21-111-222-333-1001";
const report = (...lines) => lines.join("\r\n") + "\r\n";

test("the report passes only when the current user alone has access", () => {
  assert.equal(checkReport(report(`me=${ME}`, "protected=True", `rule=${ME}:Allow`)), null);
  assert.match(checkReport(report(`me=${ME}`, "protected=False", `rule=${ME}:Allow`)), /folder's permissions/);
  assert.match(checkReport(report(`me=${ME}`, "protected=True", `rule=${ME}:Allow`, "rule=S-1-5-32-545:Allow")), /other accounts.*S-1-5-32-545/);
  assert.match(checkReport(report(`me=${ME}`, "protected=True", "rule=S-1-1-0:Allow")), /other accounts/);
  assert.match(checkReport(report(`me=${ME}`, "protected=True", `rule=${ME}:Deny`)), /other accounts/);
  assert.match(checkReport(report(`me=${ME}`, "protected=True")), /no access rules/);
  assert.match(checkReport(""), /which account/);
});

test("on Windows it asks PowerShell, passing the path in the environment only", () => {
  let call;
  const run = (cmd, args, opts) => { call = { cmd, args, opts }; return report(`me=${ME}`, "protected=True", `rule=${ME}:Allow`); };
  const file = "C:\\Users\\Asha\\Tally Direct\\api-key.txt";
  assert.equal(protectFile(file, { platform: "win32", run }), null);
  assert.equal(call.cmd, "powershell.exe");
  assert.deepEqual(call.args.slice(0, 3), ["-NoProfile", "-NonInteractive", "-Command"]);
  assert.ok(!call.args.join(" ").includes("Asha"), "the path is not on the command line");
  assert.equal(call.opts.env.TALLY_DIRECT_PROTECT_FILE, file);
  assert.equal(call.opts.windowsHide, true);
  for (const step of ["SetAccessRuleProtection($true,$false)", "RemoveAccessRuleSpecific", "'FullControl','Allow'", "WindowsIdentity]::GetCurrent().User"]) assert.ok(call.args[3].includes(step), step);
});

test("on Windows a failure is reported, not hidden", () => {
  const fail = () => { const e = new Error("Command failed"); e.stderr = "Attempted to perform an unauthorized operation.\r\nmore"; throw e; };
  assert.match(protectFile("x", { platform: "win32", run: fail }), /could not change its permissions \(Attempted to perform an unauthorized operation\.\)/);
  assert.match(protectFile("x", { platform: "win32", run: () => report(`me=${ME}`, "protected=True", `rule=${ME}:Allow`, "rule=S-1-5-11:Allow") }), /other accounts/);
});

test("elsewhere the file mode is set to owner-only", { skip: process.platform === "win32" }, () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tally-key-")), "api-key.txt");
  fs.writeFileSync(file, "k", { mode: 0o644 });
  assert.equal(protectFile(file), null);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.match(protectFile(path.join(path.dirname(file), "missing.txt")), /could not be changed/);
});
