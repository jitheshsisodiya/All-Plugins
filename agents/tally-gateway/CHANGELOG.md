# Changelog

## 1.8.0
- **Security: api-key.txt is readable only by the account running Tally Direct.** The file was written with mode 0600, which Windows ignores, so it took its folder's permissions; in a folder such as `C:\Tally Direct` every user of the computer could read it. Now, at every start, its access list is replaced with one rule: full control for the current Windows user, nothing inherited. The result is read back; if any other account still has access, the window shows a warning. The key stays plain text, so Excel and PowerShell read it as before.
- A new key is written only after its file has been locked down. A key copied from an older version is kept and locked down too.
- Elsewhere the file is set to 0600 and checked.

## 1.7.0
- **Security: edit backups are encrypted.** They hold full copies of client vouchers and were plain JSON. Each backup is now compressed and encrypted with AES-256-GCM, bound to its edit_id so one file cannot stand in for another, and saved as `<date> edit <id>.tdbak`.
- The key sits beside the backups in `backup-key.dat`. On Windows it is protected by DPAPI for the Windows user running Tally Direct, so other users of the same computer, or anyone who copies the folder, cannot read the backups. Elsewhere it relies on file permissions (0600).
- If the key cannot be protected, no backup is made and the edit does not start.
- Backups from older versions are still read for Past edits and undo, and are encrypted when Tally Direct starts. A plain file is deleted only after its encrypted copy has been read back and matches it.
- `app/read-backup.js` prints a backup for the same Windows user, for checking by hand.
- Excel exports in `Downloads\Tally Reports` are not encrypted: they are meant to be opened.

## 1.6.0
- **Security: Tally Direct talks only to Tally on this computer.** Before, Settings could point it at any computer, and Tally's connection has no password or encryption, so the books would cross the network in clear text. Now `tally_host` must be `localhost` (or `127.x.x.x`) unless an administrator names one other computer in `settings.json` as `approved_remote_tally_host`. The page cannot set that approval.
- The check is made at start-up (Tally Direct will not start with an unapproved host), when saving Settings, and before every request to Tally.
- The window shows a warning while an approved remote computer is in use.

## 1.5.0
- **Security: the page no longer contains the API key.** Before, anyone signed in to the same computer could open http://localhost:9100 and read the key from the page; on a shared Remote Desktop server that meant every user, who could then post or edit vouchers if posting was on. Now the page opens only through a one-time link that the black window opens or shows (press Enter for a new one). The link is exchanged for a session cookie that scripts cannot read, and the page's calls need that cookie plus a page-only header. Sessions end when Tally Direct stops or after 12 idle hours.
- Settings can be changed only from a signed-in page. Before, the check relied on an `Origin` header that any local program could send.
- The API key works as before for Excel, PowerShell and other programs.
- Tests for the sign-in (`test/server.test.js`), run against the real server.

## Imported
- Imported into the CA Firm OS repository unchanged, with automated tests for the Tally core (`test/`), a `package.json`, and `api-key.txt` ignored by git.

## 1.4.0
- The version uploaded on 18 December 2026 (the zip was named 1.3.0; `README.txt` and `server.js` say 1.4.0).
