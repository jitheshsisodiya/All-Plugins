TALLY DIRECT 1.8.0
A page and an API on your own PC that talk straight to Tally. No AI and no internet.

START
1. Extract the whole folder first; do not run it from inside the zip.
2. Open TallyPrime and your company (Client/Server configuration: Both, port 9000).
3. Double-click "Start Tally Direct.bat". The page opens by itself.
4. Keep the black window open while you use it.
5. To open the page again (another browser, after closing it, or after a restart),
   press Enter in the black window. Each link it opens or shows works once, so other
   people signed in to the same computer cannot open your page.
Excel files are saved in Downloads\Tally Reports.

POSTING AND EDITING ARE OFF UNTIL YOU TURN THEM ON
Press Settings at the top right of the page, or open "Edit entries" or "Import vouchers"
and press the Turn on button. It works at once and is remembered. Try it on a dummy
company first and take a Tally backup. Import posts accounting lines only: no stock items,
cost centres, or GST/TDS detail fields.

EDITING ENTRIES ALREADY PASSED
- Choose a group (with its sub-groups), a ledger or a voucher type and press Load vouchers.
  Small companies load by themselves. Large ones load in parts, and you can press Stop.
- Entries split over several cost centres: Fill many rows, Cost centre, Move from one
  centre to another.
- Click a cell in a shaded column and type. Enter goes down, Tab goes across, Esc cancels.
- After typing, choose who else should get the same value: ticked, same party, rows below,
  only blank ones, or all shown.
- The arrow on each heading filters that column. Click the heading itself to sort.
- "Fill many rows" sets, copies, adds to, finds and replaces, or moves dates.
- Paste a block copied from Excel straight onto a cell, or use "Use Excel".
- Nothing reaches Tally until you press Review changes and then Change. One voucher is
  changed first so you can check it in Tally, then the rest.
- "Past edits" can undo an earlier edit in Tally.
Backups for this are kept in your user folder, "Tally Connector Backups". They are encrypted:
only your Windows account on this computer can read them, through "Past edits" or the steps
below. backup-key.dat in that folder unlocks them; do not delete it. If your Windows account
is removed or its password is reset by an administrator, these backups can no longer be
read, so always take a Tally backup first as well. Cost centres must be switched on in the company (F11)
and in the ledger's master.

READING A BACKUP BY HAND
Open Command Prompt in the Tally Direct folder, as the same Windows user, and run
  node app\read-backup.js "C:\Users\<you>\Tally Connector Backups\<date> edit <id>.tdbak" > backup.json
backup.json then holds the vouchers in plain text: delete it when you are done.

TALLY ON ANOTHER COMPUTER
Tally Direct talks only to Tally on this computer (localhost), because Tally's
connection has no password or encryption. If Tally runs on another computer in the
office, an administrator must approve that one computer: close Tally Direct, open
settings.json in Notepad and add a line such as
  "approved_remote_tally_host": "TALLY-SERVER",
and put the same name in "tally_host". The page cannot change the approved computer.
Use this only on the office network, never over the internet.

UPDATING FROM AN OLDER VERSION
Close the black window, extract this version to a new folder and start it. Turn on posting
and editing again in Settings. Copy your old api-key.txt across only if Excel or another
program uses the API.
- From 1.5.0 the page no longer opens by typing http://localhost:9100: use the link from
  the black window (press Enter there).
- From 1.6.0, if Tally is on another computer, approve it as described above, or Tally
  Direct will not start.
- From 1.7.0, edit backups made by older versions are encrypted when Tally Direct starts.
- From 1.8.0, api-key.txt is limited to your Windows account each time Tally Direct starts.

USING THE API FROM OTHER PROGRAMS
Address:  http://localhost:9100/api/<call>
Header:   X-Api-Key: the text in api-key.txt (made on first start; only your Windows
          account can open the file; anyone who has the key can use it, so keep it private)
Reading calls accept GET or POST; the rest need POST with JSON.
Settings can be changed only from the page, not with the key.
List of calls and their fields:  GET /api/info

  check_connection   list_reports       get_report         trial_balance
  ledger_statement   outstandings       list_vouchers      list_masters
  export_to_excel    prepare_vouchers   prepare_ledgers    post
  list_for_edit      prepare_bulk_edit  apply_bulk_edit    prepare_undo
  list_edits         voucher_counts

PowerShell example:
  $k = Get-Content api-key.txt
  Invoke-RestMethod "http://localhost:9100/api/trial_balance?company=YOUR COMPANY&from_date=2026-04-01&to_date=2026-12-31" -Headers @{"X-Api-Key"=$k}

Excel Power Query example (Data > Get Data > From Web > Advanced, or a blank query):
  Json.Document(Web.Contents("http://localhost:9100/api/trial_balance",
    [Query=[company="YOUR COMPANY", from_date="2026-04-01", limit="100000"],
     Headers=[#"X-Api-Key"="PASTE KEY HERE"]]))

It answers only on this PC. Other PCs and other web sites cannot use it.
