# Changelog

## 1.5.0
- **Security: the page no longer contains the API key.** Before, anyone signed in to the same computer could open http://localhost:9100 and read the key from the page; on a shared Remote Desktop server that meant every user, who could then post or edit vouchers if posting was on. Now the page opens only through a one-time link that the black window opens or shows (press Enter for a new one). The link is exchanged for a session cookie that scripts cannot read, and the page's calls need that cookie plus a page-only header. Sessions end when Tally Direct stops or after 12 idle hours.
- Settings can be changed only from a signed-in page. Before, the check relied on an `Origin` header that any local program could send.
- The API key works as before for Excel, PowerShell and other programs.
- Tests for the sign-in (`test/server.test.js`), run against the real server.

## Imported
- Imported into the CA Firm OS repository unchanged, with automated tests for the Tally core (`test/`), a `package.json`, and `api-key.txt` ignored by git.

## 1.4.0
- The version uploaded on 18 December 2026 (the zip was named 1.3.0; `README.txt` and `server.js` say 1.4.0).
