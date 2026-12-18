# Tally Direct

This folder holds **Tally Direct**, the firm's own connector to TallyPrime, imported on 18 December 2026 (1.4.0) and now at 1.8.0; see the [CHANGELOG](CHANGELOG.md).

**Not the platform's connector.** On 18 December 2026 the firm decided that nothing is installed on staff or client computers, so the platform gets Tally data from uploaded TallyPrime exports ([Integrations § 4.3](../../docs/04-integrations.md#decided-upload-tallyprime-exports-install-nothing)). The Tally Gateway Agent that was to grow from this folder is set aside. Tally Direct stays a standalone tool the firm can run on its own Tally computers if it chooses to; the platform's export reader reuses its parsing rules. The folder keeps its name so existing links still work.

## What it is today

A zero-dependency Node.js program that runs on the PC where TallyPrime is open. It serves a page and a JSON API on `http://localhost:9100`. The page opens only through a one-time link shown in its console window; other programs use the API key and talks to Tally's XML server on port 9000. It reads trial balances, ledgers, vouchers, outstandings and reports, and exports to Excel. It can also post and edit vouchers and ledgers: every write goes prepare → preview → post, and posting and editing are off until someone turns them on.

How to use it on a Tally PC is in [README.txt](README.txt), which is the original user guide. On Windows, `Start Tally Direct.bat` starts it.

| Part | Status |
|---|---|
| Local mode (this page and API on the Tally PC) | Works. Sign-in tested in a browser against the real server; Tally access not re-tested against TallyPrime, which is not available in this repository's build environment. |
| Uplink to the platform (enrolment, outbound connection, jobs) | **Set aside** (no-install decision) |
| Fix 2 (API key in the page) and fix 3 (settings check) | **Done** in 1.5.0 |
| Fix 4 (Tally only on this computer unless approved in `settings.json`) | **Done** in 1.6.0 |
| Fix 5 (edit backups encrypted; key protected by Windows for the user) | **Done** in 1.7.0. Windows key protection checked only up to the Windows-only step; it needs a test on a Windows PC. No retention period yet. |
| Fix 6 (`api-key.txt` readable only by the account running Tally Direct) | **Done** in 1.8.0. The Windows script is checked for syntax only; it needs a test on a Windows PC. |
| Fixes 7–8 from the review in § 4.3 | **On hold** (no-install decision) |

## Layout

```
app/server.js       local web server and API (127.0.0.1 only, API key, strict page security)
app/core/tally.js   XML, money in paise, dates, and the one-at-a-time transport to Tally
app/core/tools.js   the read tools and their JSON schemas
app/core/edits.js   bulk edits: trial voucher first, backups, undo
app/core/reports.js reports and Excel export
app/core/args.js    checks every request against the tool's schema
app/core/vault.js   encrypts and reads edit backups
app/core/keyfile.js limits api-key.txt to the account running Tally Direct
app/read-backup.js  prints a backup for checking by hand (same Windows user only)
app/page.html       the local page
test/               automated tests (node:test, no Tally needed)
```

## Tests

```bash
npm test -w @firmos/tally-gateway
```

They cover the page sign-in and the this-computer-only rule for Tally (run against the real server), encrypted backups (tampering, renamed files, a missing key, older plain backups, Past edits and undo), XML escaping and parsing, amounts to paise (Dr/Cr, `(-)`, commas, currency conversions), dates and the financial year, request checking, and how a write is judged against a stand-in for Tally: posted only when exactly one record changed, rejected with Tally's reason, or **unclear** when the reply cannot confirm it or the connection dropped after sending. Recorded replies from real TallyPrime releases are still to be added.

## Keep out of git

`api-key.txt` is created here on first start and is ignored by git. Edit backups (encrypted) and Excel exports (not encrypted) are written to the user's profile, outside the repository; they contain client books and must never be committed.
