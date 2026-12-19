# 4. Integration Strategy

> Part of the CA Firm OS blueprint. Index: [README](../README.md)

> **Status rule.** No integration below is operational in this platform yet. Each connector moves through **Not built → In development → Sandbox-tested → Live**, and can be marked Live only after its acceptance tests pass against a real or sandbox account. Tally data comes from uploaded TallyPrime exports, with nothing installed (§ 4.3); the prototype reads a trial balance export, not yet checked against a real one. Your **Tally Direct** connector still works locally, outside this platform.

## 4.1 Integration Hub design

The Integration Hub is a module plus an admin screen. Every connector implements the same interface, so adding one never touches the department modules.

```
Connector interface
  capabilities()     → which objects it can read and write, auth type, rate limits
  test_connection()  → used by the "Test" button; returns a clear pass/fail with the reason
  discover()         → lists companies / organisations / sites available to map
  sync(cursor)       → incremental pull into acctdata.* (or dms.*); returns the new cursor
  write(operation)   → only for connectors that support writing; always idempotent and approval-gated
```

**Admin screen (Admin Control Centre ▸ Integration Hub):**
- Catalogue of connectors with their status label (Not built / In development / Sandbox-tested / Live).
- Per connection: owner, scopes granted, mapped client entities, last sync, next sync, records synced, errors, and a **Test** button.
- Sync log with retry, a pause switch, and an alert when a sync fails twice in a row.
- Credentials are entered once and stored in Key Vault; the database keeps only a reference. Nobody, including admins, can read a stored secret back from the screen.
- Every connection is explicitly **mapped** to a platform client entity. Data for an unmapped company or organisation is refused, never guessed.

**Data flow:** connector → staging tables → validation (balances tie, counts match, no duplicates) → normalised `acctdata` store → `tb.imported` event → audit, MIS and bookkeeping modules.

---

## 4.2 Integration matrix

R = read, W = write. "Local" means a component on the firm's or client's premises; "Cloud" means server-to-server from the platform.

| System | Official API? | Method | Connector | Sync | R/W | Security and licensing notes | Phase |
|---|---|---|---|---|---|---|---|
| **TallyPrime** | Yes, locally: Tally's built-in HTTP server speaks XML with TDL; ODBC also available. No cloud API. | Reports exported from TallyPrime (Trial Balance as XML or Excel first) and uploaded in the website; no software installed (decided 18 Dec 2026, see § 4.3) | File | On demand, when a person uploads an export | R | Tally's port has **no authentication and no encryption**: never expose it beyond the machine or LAN. Needs a licensed TallyPrime with the company open. Educational mode limits dates. | R2 |
| **Zoho Books** | Yes: REST API v3 | REST + OAuth 2.0 (India data centre: `accounts.zoho.in`, `zohoapis.in`); webhooks through workflow rules | Cloud | Scheduled incremental pulls; webhooks for near-real-time events | R + W | Per-organisation authorisation; scoped OAuth; per-minute and daily call limits that depend on the Zoho plan (check current limits) | R3 |
| **Zoho Analytics** | Yes: REST API v2 | REST + OAuth 2.0; bulk import/export | Cloud | Push normalised MIS datasets after each import; pull for reporting | R + W | Plan-based row and API limits. Zoho Analytics also has its own native Zoho Books connector. | R3 |
| **SAP S/4HANA Cloud** | Yes: released OData APIs (SAP Business Accelerator Hub) | OData over HTTPS; communication arrangement with a read-only communication user (OAuth or certificate) | Cloud (client-authorised) | Scheduled pulls of G/L balances and line items | R (W not needed for audit) | Configured by the **client's** SAP team. Third-party access can have SAP licensing implications (digital/indirect access): the client must confirm. | R5 |
| **SAP ECC / S/4HANA on-premise** | Yes, but inside the client network: OData via SAP Gateway, RFC/BAPI | File extracts first; API only through the client's own secure channel | File upload | Per engagement (audit) or monthly (MIS) | R | The firm will rarely get network access. Standard extract templates with completeness checks are the realistic primary path. Same licensing caveat. | R4 (file), R5+ (API) |
| **SAP Business One** | Yes: Service Layer (REST/OData), DI API (Windows COM) | Service Layer REST over HTTPS | Cloud, where the client's Service Layer is reachable over HTTPS; otherwise file extracts | Scheduled | R + W | Service Layer user licensing per SAP B1 terms | R5 |
| **MS Dynamics 365 Business Central** | Yes: API v2.0 (REST/OData) | REST + OAuth 2.0 (Entra app registered in BC) | Cloud | Scheduled incremental (`lastModifiedDateTime`) | R + W | Client registers the app and grants permission sets | R5 |
| **MS Dynamics 365 Finance & Operations** | Yes: OData data entities, Data Management Framework | OData / DMF packages + OAuth | Cloud | Batch exports | R (+ W) | Heavy; client IT involvement needed | R5+ |
| **Microsoft 365 (Outlook, SharePoint, OneDrive, Excel, Teams)** | Yes: Microsoft Graph | REST + OAuth (Entra app); change notifications (webhooks) | Cloud | Event-driven (webhooks) plus delta queries | R + W | Least privilege: `Sites.Selected` for SharePoint; mail restricted to named mailboxes. Covered by existing M365 licences. | R3 |
| **WhatsApp Business** | Yes: WhatsApp Business Platform (Cloud API) | REST + webhooks | Cloud | Send on events; receive replies by webhook | W (send) + R (inbound) | Meta business verification, pre-approved templates, recipient opt-in, per-message pricing by category. **Never send confidential documents**; send portal links. | R5 |
| **Email** | Yes: Graph (firm mailboxes) or a transactional email service | Graph `sendMail`; SMTP API for system mail | Cloud | Event-driven | W + R (inbound filing) | SPF, DKIM, DMARC on the firm domain | R1 |
| **GST (GSTN)** | Not directly for firms. Access through licensed **GST Suvidha Providers (GSPs)**. | GSP REST APIs; taxpayer enables API access on the GST portal and authorises with OTP | Cloud via GSP | On demand per period (2A/2B, return status) | R (+ W for filing via GSP) | Commercial GSP agreement; per-GSTIN or per-call fees; the taxpayer's consent window expires. Filing stays human-initiated with EVC/DSC. | R2 file-based → R5 GSP |
| **Income Tax** | Restricted: API filing for registered e-Return Intermediaries (ERI) | ERI APIs (if registered or through an ERI partner); otherwise file-based | Cloud | On demand | R + W (if ERI) | ERI registration and approval required; evaluate a partner rather than registering | R1 tracking, R5+ ERI |
| **TRACES (TDS)** | No public API | Official utilities (RPU/FVU) and portal downloads | File | Per quarter | – | The platform prepares data and checklists; filing uses the official utilities | R2 tracking |
| **MCA (ROC)** | No public filing API for third parties | Track SRNs and attach filed forms | Manual + file | Per filing | – | – | R2 tracking |
| **UDIN (ICAI)** | No public API known | Record UDIN with format validation and reminders | Manual | Per attest document | – | Generation stays on the ICAI portal | R3 (with audit) |
| **Banks** | Account Aggregator framework exists, but the data receiver (FIU) must be a regulated entity. Corporate API banking is per bank and per client. | Statement upload (PDF / Excel / CSV / MT940) + extraction; client-authorised bank APIs where available | File, cloud | Monthly / on demand | R | A CA firm generally cannot be an FIU in its own right. Password-protected PDFs handled in memory only. | R3 |
| **E-signature** | Yes: Aadhaar eSign through CCA-licensed providers; DocuSign / Adobe Acrobat Sign / Zoho Sign APIs; DSC tokens via local signing | REST + webhooks; DSC via local PKCS#11 component | Cloud; local for DSC | Event-driven | W | Per-signature fees; DSC private keys never leave the token, so signing with a USB-token DSC needs software on the signer's computer. Under the no-install decision (§ 4.3) only cloud signing is planned. | R5 |
| **Cloud storage (Google Drive, Dropbox)** | Yes | REST + OAuth, client-initiated, read-only | Cloud | On demand | R | Only for clients who prefer to share that way | R5+ |

---

## 4.3 TallyPrime: evaluation and recommended architecture

### How Tally can be reached

| Option | What it is | Verdict |
|---|---|---|
| **XML over HTTP (Tally's built-in server)** | Tally listens on a port (default 9000) when set to act as Server or Both. Requests are XML envelopes; TDL collections give fine-grained reads; XML import posts masters and vouchers. | **Recommended.** Full read and write, and it is what Tally Direct already uses well. |
| ODBC | Tally acts as an ODBC server; read-only SQL-like access | Useful for Excel or Power BI on the same machine. Read-only and less controllable. Not the primary path. |
| TDL add-on inside Tally | Custom TDL that pushes data out | Powerful but harder to deploy and support on client machines. Keep for later, special cases. |
| Manual exports (Excel / XML) | User exports reports from Tally | **Chosen** (decided 18 Dec 2026). Nothing is installed; a person exports the report and uploads it. |
| Exposing port 9000 to the internet or VPN | – | **Never.** No authentication, no encryption, full write access to the books. |

### Decided: upload TallyPrime exports, install nothing

**Decided 18 December 2026.** The firm will not install anything on staff or client computers; Tally data reaches the platform as reports exported from TallyPrime and uploaded in the website. A website cannot reach a TallyPrime on someone's desktop without a program installed next to it, so the gateway agent below is set aside and kept only as a record of the option considered.

How the upload works:

| Step | What happens |
|---|---|
| Export | In TallyPrime: Display More Reports, Trial Balance, set the period, Alt+E (Export), format **XML (Data Interchange)** or **Excel (Spreadsheet)**. |
| Upload | On the client's **Tally data** tab, by someone with access to that client. Files up to 20 MB. |
| Read | **XML:** the file is decoded (TallyPrime writes UTF-16LE) and each row's closing balance is read in whole paise, debit positive, with the rules Tally Direct already uses against the same report. **Excel (.xlsx):** read by a small built-in reader with no third-party library; formulas are not evaluated (the saved value is used) and macros are never read. The header row and the Debit and Credit (or single Closing Balance) columns are found, not assumed, and shown back to the person: sheet, rows and columns read, and the company name at the top of the sheet. The period line at the top fills in the "as at" date, which the person can change. Old .xls files and password-protected workbooks are refused with a plain reason. |
| Checks before import | Not a Tally export, a Tally error or a different report: refused with a plain reason. Excel: the file's own Grand Total must match what the rows add up to (a mismatch usually means groups and their ledgers were both exported), and a company name that does not look like the client is flagged. Debits ≠ credits or unreadable rows: shown, and the person must acknowledge them; the acknowledgement is kept with the import. The same file (SHA-256 fingerprint) cannot be imported twice for a client. The XML export does not record its period, so the "as at" date is entered; it cannot be in the future. A workbook that expands past 60 MB is refused (zip-bomb guard). |
| Record | Who uploaded, when, the file name and fingerprint, and every row as read. The import goes to the activity log; ledger names are not sent to AI. |

In production the file is checked again on the server (the browser's reading is a preview, not the authority), stored in the client's document folder under the retention policy, and the import is then mapped to the lead schedule. Day Book and ledger-voucher exports follow the trial balance. Writing back to Tally is not possible without an install; if needed later, the platform can prepare a Tally XML import file for a person to import in TallyPrime.

**Not yet verified:** the XML reader follows the layout Tally Direct reads from TallyPrime's Trial Balance report, and the Excel reader follows TallyPrime's usual Excel layout (company and period at the top, Particulars with Debit and Credit under Closing Balance, Grand Total). The Excel reader was tested with workbooks written by openpyxl and LibreOffice, not by TallyPrime. Both have to be checked against real exports from the TallyPrime releases the firm and its clients use before they are relied on.

### Considered and set aside: Tally Gateway Agent (evolved from Tally Direct)

*Set aside on 18 December 2026 by the no-install decision above; kept as a record.*

```mermaid
sequenceDiagram
  autonumber
  participant Admin as Firm admin (Integration Hub)
  participant Hub as Gateway Hub (cloud)
  participant Agent as Tally Gateway Agent (office / client PC)
  participant Tally as TallyPrime (localhost:9000)

  Admin->>Hub: Create device, choose location and allowed operations
  Hub-->>Admin: One-time enrolment code (expires in 10 min)
  Agent->>Hub: Enrol with code + new device public key (outbound HTTPS)
  Hub-->>Agent: Device identity issued (revocable)
  Agent->>Hub: Open WebSocket (WSS 443, outbound only), heartbeat
  Note over Agent,Tally: Admin maps each Tally company to a platform client entity
  Hub->>Agent: Job: read.trial_balance {company, period}
  Agent->>Agent: Check local policy (allowed op? mapped company?)
  Agent->>Tally: XML export request
  Tally-->>Agent: XML
  Agent-->>Hub: Result (compressed, chunked), counts and tie-out checks
  Hub->>Agent: Job: write.post_vouchers {approved preview hash, approval id}
  Agent->>Agent: Local posting switch ON? Re-validate, compare hash
  Agent->>Tally: XML import
  Agent->>Tally: Read back
  Agent-->>Hub: Posted / rejected / unclear + read-back result
```

**Design points:**
- **Outbound only.** The agent dials out over 443. No port forwarding, no VPN, no inbound firewall rule, at the firm or at a client.
- **Device identity.** Each agent enrols with a one-time code and gets its own revocable identity. Revoking a device in the Hub cuts it off immediately.
- **Allow-listed operations per device.** A client-site agent is typically **read-only**. Write operations need both a platform approval (recorded with the approver's identity) **and** the local posting switch on the machine, which the client controls at their own site.
- **Explicit company mapping.** The agent refuses jobs for Tally companies not mapped to a client entity. This extends Tally Direct's existing rule that a request must never fall through to another open company.
- **Incremental sync.** Track Tally's alteration counters per company for masters and vouchers. Pull only what changed, then reconcile nightly with voucher counts by type (Tally Direct's `voucher_counts`) and a trial-balance tie-out (its `agrees_with_tally_report`).
- **Offline tolerant.** Jobs queue in the Hub while an agent is offline; the Integration Hub shows the agent's status and last heartbeat.
- **Where it runs.** On the firm's own Tally machines (bookkeeping clients whose books the firm keeps), on a client's machine (audit and MIS clients who agree), or on a Tally-on-cloud server the client rents. Same agent, different policy.

### Review of your Tally Direct connector

I read the whole package you uploaded (server, transport, tools, edits, reports, page). It is a strong foundation, and much better engineered than typical Tally integrations. I could not run it against Tally here (no TallyPrime in this environment), so the review is from reading the code, not from testing.

**What is already right, and should be kept as-is in the gateway:**
1. **Locked to the machine.** Binds to `127.0.0.1` only, checks the `Host` header (which blocks DNS-rebinding attacks), rejects cross-origin requests, and compares the API key in constant time.
2. **Hardened page.** A strict Content Security Policy with per-request nonces, `X-Frame-Options: DENY`, `nosniff`, `no-store`.
3. **Safe writes.** Posting and editing are off by default. Every write is prepare → preview → explicit post. Previews are single-use, expire after 30 minutes, are cross-checked against the company name, and are claimed before any wait, so a double click cannot post twice.
4. **Careful bulk edits.** One trial voucher first, then batches of 25, a backup file before changes, and an undo path.
5. **Correct money handling.** Integer paise throughout, Dr/Cr normalised, and results checked against Tally's own reports (trial-balance tie-out, ledger-statement tie check) with plain warnings instead of silent errors.
6. **Honest failure handling.** Requests to Tally are serialised (Tally is single-threaded). If the connection drops after a write was sent, the result is marked **unclear** rather than retried, which is exactly right for a non-idempotent write. Posted entries are confirmed by reading them back.
7. **No third-party npm dependencies**, so almost no supply-chain risk.
8. **Tool definitions with JSON schemas and read-only/destructive hints.** These map one-to-one onto gateway job types.

**What would have to change before it could become the platform's gateway:**

| # | Finding | Why it matters | Recommendation |
|---|---|---|---|
| 1 | The zip is named **1.3.0**, but `README.txt` and `server.js` say **1.4.0** | Support and audit trails need one version number | Tag releases in git, add a CHANGELOG, derive the version in one place |
| 2 | **Any user logged on to the same machine can read the API key**: `GET /` has no authentication and the page embeds the key. On a single-user PC that is equivalent to reading `api-key.txt`. On a **shared Tally server (Remote Desktop / terminal server, common in CA offices)**, loopback is shared across all sessions, so any logged-in user can obtain the key and, if posting is on, post or edit vouchers. | Real exposure on multi-user servers | Do not embed the key in an unauthenticated page. Open the page with a one-time token in the URL (printed in the console window), exchange it for an HttpOnly session cookie, and keep the key only for programmatic callers. In gateway mode, local writes should need the platform's approval anyway. |
| 3 | The "settings only from the page" rule relies on an `Origin` header being present. Any local program can send that header. | It reads like a control but is not one; the real control is the API key | Treat the key (or a session, after fix 2) as the control, and say so in the code comment |
| 4 | `tally_host` can be changed to any host from Settings | Tally's XML traffic is unencrypted and unauthenticated, so pointing at another machine sends books in clear text across the network | In gateway mode, allow only `localhost` (or an admin-approved LAN host with a warning) |
| 5 | Edit backups (full voucher copies) are plain JSON in the user's profile; Excel exports go to `Downloads` | Client financial data at rest without encryption, outside any retention policy | Encrypt backups with Windows DPAPI; add a retention period; in gateway mode keep the canonical backup in the platform |
| 6 | `api-key.txt` is written with mode `0600` | That mode has no effect on Windows; the file inherits the folder's permissions | Protect it with DPAPI or an explicit ACL |
| 7 | No per-person attribution | The platform must record who asked for and who approved every write | Every gateway write job carries the platform user and approval ID; the agent logs them locally too |
| 8 | Needs Node.js installed separately and runs in a console window that closes on log-off | Fragile on client machines | Ship a signed installer that bundles the runtime, run as a Windows service, add a signed auto-update channel |
| 9 | No automated tests in the package | Tally output differs between releases; regressions in money parsing would be serious | Unit tests for `rawPaise`, date parsing and XML escaping, plus recorded Tally XML fixtures per Tally release, run in CI |

**Recommended evolution:** keep `core/tally.js`, `core/tools.js`, `core/edits.js` and `core/reports.js` as the engine. Add an `uplink` module (enrolment, WebSocket, job dispatch mapped onto the existing tool names, chunked results), apply fixes 2–9, and keep the local page as an optional "local mode" for the firm's own bookkeeping desks. It now lives in this repository under [`agents/tally-gateway/`](../agents/tally-gateway/README.md): imported on 18 December 2026 with automated tests (part of fix 9). Fixes 2 and 3 are done in Tally Direct 1.5.0: the page no longer carries the key and opens through a one-time link, and settings change only from a signed-in page. Fix 4 is done in 1.6.0: Tally Direct talks only to Tally on the same computer unless an administrator approves one other computer in `settings.json`. Fix 5 is done in 1.7.0: edit backups are encrypted, with the key protected by Windows DPAPI for the user (needs a test on a Windows PC; no retention period yet). Fix 6 is done in 1.8.0: `api-key.txt` is limited to the Windows account running Tally Direct at every start (needs a test on a Windows PC). Fixes 7–8 and the uplink are not built, and are on hold since the no-install decision of 18 December 2026: Tally Direct stays a standalone tool the firm can run on its own Tally computers, and is not the platform's connector.

---

## 4.4 Zoho Books and Zoho Analytics

**Zoho Books**
- **Auth:** OAuth 2.0 against the India data centre. Create one "server-based" client in the Zoho API console for the firm.
- **Access model:** two ways, both supported. (1) A firm Zoho user, invited into each client's Zoho Books organisation with a **read-only custom role**: one OAuth grant then covers every organisation that user is added to. (2) The client signs in to their own Zoho through a one-time **invitation link** from the firm and approves read-only access. Any number of logins can be connected. Each organisation is linked to a client in the Hub by a person in the firm.
- **Read:** chart of accounts and balances, journals, invoices, bills, contacts, bank transactions, account transactions. Zoho's Books v3 OpenAPI spec (checked 19 December 2026) has **no trial-balance or reports endpoint**, so the trial balance is derived from account balances (and later from account transactions for a chosen date), and tied out against the Zoho trial balance export.
- **Scopes:** `ZohoBooks.settings.READ` (organisations) and `ZohoBooks.accountants.READ` (chart of accounts, account transactions). Every Books call names an `organization_id`.
- **Write:** journals, invoices and bills are possible through the API. Use only for bookkeeping clients, through the same approval gate as Tally.
- **Events:** Zoho workflow rules can call a platform webhook (e.g. on invoice creation), signed with a shared secret.
- **Limits:** per-minute and daily API limits that depend on the client's plan. The connector rate-limits itself per organisation and backs off on 429.

**Built so far (19 December 2026): read-only server connector in [`apps/api`](../apps/api/README.md)**
- Python/FastAPI, the first piece of the platform server. OAuth code flow for a server-based client (the spec shows the implicit flow, which would put the token in the browser and give no refresh token). Tokens encrypted at rest; tokens and the client secret never appear in URLs or logs; Zoho's sign-in code and invitation tokens arrive in a query string (as redirects and links must) and are dropped from the access log. Zoho sign-in and API hosts are taken only from an allow-list of data centres.
- Routes: status, connect, callback, organisations, link and unlink an organisation to a client, a client's organisations, trial balance, invitations (create, list, cancel, and the page the client opens), and disconnect per login (asks for confirmation and revokes at Zoho). Full list in [`apps/api/README.md`](../apps/api/README.md).
- **Several logins.** Each login's tokens are kept and refreshed on its own; a login that fails is reported without hiding the others. Disconnecting a login moves its organisations' links to another login that still sees them, or removes them and says how many.
- **Invitations.** One-time, valid 7 days, stored only as a SHA-256 hash (the link is shown once), cancellable. The client signs in at Zoho, never on our page. The organisations they connect are suggested for that client; a person in the firm still confirms the link. Until the server is hosted, a link opens only on the computer running it.
- **Linking** is checked live with Zoho (the organisation must be visible to a connected login) before it is saved.
- Website: Integration Hub → Zoho Books shows the server address, the connected logins, invitations, and the organisations with their links and trial balances; each client's page has a **Zoho Books** tab with its linked organisations and their trial balances. Anybody in the firm can connect a Zoho login; partners and managers invite clients and link organisations; partners and Super Administrators disconnect logins; balances are shown only to roles with client access (Super Administrators see none). These role rules are applied by the website only for now: the server has no staff sign-in yet, which is why it runs only in development on the user's own computer. Every answer from the server is checked, including that totals equal the sum of the rows, before it is shown. Nothing read from Zoho is saved.
- **Trial balance** = `GET /chartofaccounts?showbalance=true`, as at the time of reading. The spec does not say whether a positive `current_balance` sits on the account's natural side or means debit, nor whether a parent's balance includes its sub-accounts. The connector tries each reading and accepts one only if it balances; otherwise it reports *not balanced* or *ambiguous* for review. Checked on 19 December 2026 on one live organisation, read-only, through the Zoho Books connector in the user's Claude account (no figures kept): the trial balance balanced only with positive = natural side, and parent accounts showed zero while their sub-accounts held the balances (no roll-up).
- **Tested** against a recorded stand-in for Zoho with several logins (58 automated tests); the server itself has **not** yet called real Zoho. Not yet confirmed: the India hosts, Zoho accepting the token and revoke parameters in the request body.
- **Not built:** staff sign-in and per-client permissions (the server runs only in development mode, on a developer's own computer), mapping organisations to clients, hosting, saving a trial balance to a client file for review, date-based trial balance from account transactions, and writes (out of scope until the approval gate exists).

**Zoho Analytics**
- Two valid patterns. (1) Use Zoho Analytics' **native Zoho Books connector** for clients who are on Zoho Books and already use Analytics. (2) **Push normalised data from the platform** via the import API, so Tally, Zoho and SAP clients all appear in one consistent MIS model. Pattern 2 is the platform's job; pattern 1 needs no development.
- Export API to pull finished dashboards or data back into MIS packs.

---

## 4.5 SAP: a tiered approach

Audit and MIS need **read-only** financial data from SAP. The client's IT team controls access, so the strategy is tiered by what the client can realistically allow.

| Tier | When | How | Completeness controls |
|---|---|---|---|
| **1. Standard extract files** (default) | Any SAP version; most audit clients | The client runs agreed standard reports or table extracts (trial balance, G/L line items, open items, asset register) and uploads them to the portal. The platform provides an **extract specification** per SAP version and a mapping profile per client. | Record counts, debit/credit totals, TB-to-GL roll-forward, period coverage check |
| **2. Cloud API** | S/4HANA Cloud clients willing to set up access | Released OData APIs; the client creates a communication arrangement with a read-only communication user | Same checks, run automatically on every pull |
| **3. On-premise API** | Clients with a strong IT team and a long-term relationship | OData via SAP Gateway or RFC, reached only through the client's own secure channel, never by opening their network and never by installing a firm component on their machines | Same |
| **B1** | SAP Business One clients | Service Layer REST | Same |

**Licensing:** reading SAP data through a third-party system can have licensing consequences for the client under SAP's indirect/digital access terms. The client's SAP licensing owner must confirm before Tier 2 or 3 is used. Tier 1 (the client exports their own reports) avoids the question.

---

## 4.6 Microsoft 365

| Use | Graph capability | Permission approach |
|---|---|---|
| Staff sign-in | Entra ID OIDC | – |
| Send email from the firm's addresses | `sendMail` | Application permission limited to named mailboxes (Exchange application access scoping) |
| File client mail into engagements | Mail change notifications on a filing mailbox | Limited to that mailbox |
| Calendar sync of deadlines | Calendar events | Delegated, per user who opts in |
| Teams notifications | Channel messages / workflows | Per channel |
| Open working papers in Excel for co-authoring (later) | Drive items in a designated SharePoint site | `Sites.Selected` (only that site) |

**Where documents live (decision):** the platform's own object storage is the **system of record** for engagement files. That is what makes row-level permissions, immutable archives, legal hold and 7-year retention enforceable. SharePoint is used for **collaboration on a copy** (co-authoring a working paper in Excel), with the final version checked back into the platform. Using SharePoint as the primary store would be cheaper on storage, but the permission model would have to be mirrored and kept in sync for every engagement, which is fragile.

---

## 4.7 Sequencing

| Release | Integrations |
|---|---|
| R1 | Entra ID sign-in, email sending |
| R2 | TallyPrime export upload (trial balance as XML or Excel first), other file imports (GSTR-2B, bank statements), compliance tracking for GST, TDS, ITR, MCA |
| R3 | Zoho Books (read), Zoho Analytics (push), Microsoft Graph (mail filing, calendar), bank statement extraction, UDIN records |
| R4 | More TallyPrime exports (Day Book, ledger vouchers), SAP Tier 1 extract templates |
| R5 | GSP partner, WhatsApp, cloud e-signature, SAP Tier 2 / Business One, Business Central |
