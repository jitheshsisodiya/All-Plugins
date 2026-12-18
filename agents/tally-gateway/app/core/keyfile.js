"use strict";
// api-key.txt lets any program post to Tally, so only the account running Tally Direct may read it. On Windows the
// file mode means nothing and the file inherits its folder's permissions (often readable by every user of the
// computer), so its access list is replaced with a single rule: full control for the current Windows user. It stays
// plain text, because Excel and PowerShell read it as it is. Applied at every start, so a key copied from an older
// version is covered too.
const fs = require("fs");
const { execFileSync } = require("child_process");

// Windows PowerShell 5.1 (on every supported Windows). The path is passed in the environment, never in the script.
const SCRIPT = [
  "$ErrorActionPreference='Stop'",
  "$f=Get-Item -LiteralPath $env:TALLY_DIRECT_PROTECT_FILE",
  "$me=[Security.Principal.WindowsIdentity]::GetCurrent().User",
  "$acl=$f.GetAccessControl('Access')",
  "$acl.SetAccessRuleProtection($true,$false)",
  "foreach($r in @($acl.GetAccessRules($true,$false,[Security.Principal.SecurityIdentifier]))){[void]$acl.RemoveAccessRuleSpecific($r)}",
  "$acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($me,'FullControl','Allow')))",
  "$f.SetAccessControl($acl)",
  "$after=(Get-Item -LiteralPath $env:TALLY_DIRECT_PROTECT_FILE).GetAccessControl('Access')",
  "'me='+$me.Value",
  "'protected='+$after.AreAccessRulesProtected",
  "foreach($r in @($after.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))){'rule='+$r.IdentityReference.Value+':'+$r.AccessControlType}",
].join(";");

// Reads the script's report: protected from inheritance, and every rule allows the current user only.
function checkReport(out) {
  const lines = String(out).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const me = lines.find((l) => l.startsWith("me="))?.slice(3);
  const rules = lines.filter((l) => l.startsWith("rule=")).map((l) => l.slice(5));
  if (!me) return "Windows did not say which account is running Tally Direct.";
  if (!lines.includes("protected=True")) return "the file still takes its folder's permissions.";
  if (!rules.length) return "the file has no access rules at all.";
  const others = rules.filter((r) => r !== `${me}:Allow`);
  if (others.length) return `other accounts still have access (${others.join(", ")}).`;
  return null;
}

// Returns null when only the current user can read the file, otherwise what is wrong.
function protectFile(file, { platform = process.platform, run = execFileSync } = {}) {
  if (platform === "win32") {
    let out;
    try {
      out = run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", SCRIPT],
        { env: { ...process.env, TALLY_DIRECT_PROTECT_FILE: file }, windowsHide: true, timeout: 60000, encoding: "utf8" });
    } catch (e) { return `Windows could not change its permissions (${String(e.stderr || e.message).trim().split(/\r?\n/)[0]}).`; }
    return checkReport(out);
  }
  try { fs.chmodSync(file, 0o600); } catch (e) { return `its permissions could not be changed (${e.message}).`; }
  const mode = fs.statSync(file).mode & 0o077;
  return mode ? "other accounts can still read it." : null;
}

module.exports = { protectFile, checkReport, SCRIPT };
