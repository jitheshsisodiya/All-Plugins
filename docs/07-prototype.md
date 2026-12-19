# 7. Phase 4 prototype: design system and clickable app

A working front-end prototype of CA Firm OS. It runs entirely in the browser. **Every client, person, amount and document in it is fictitious sample data.** There is no backend, no sign-in, no network call and no real integration: nothing leaves the browser.

Its job is to let partners and staff click through the real workflows, so the design can be corrected before Phase 5 builds the production system described in [Architecture](03-architecture.md).

![Home](prototype/01-home.png)

## 7.1 Running it

Needs Node.js 20 or later.

```bash
npm install
```

```bash
npm run dev
```

Opens on http://localhost:5173. Other commands:

| Command | Does |
|---|---|
| `npm test` | Unit tests for number formatting, AI masking, Indian identifier validation and the Tally export reader |
| `npm run typecheck` | TypeScript checks for the app and the UI package |
| `npm run build` | Production build into `apps/web/dist` (static files, relative paths) |
| `npm run preview` | Serves the build locally |

### On GitHub Pages

`.github/workflows/prototype.yml` type-checks, tests and builds on every push and pull request. On `main` it also publishes the build to https://jitheshsisodiya.github.io/All-Plugins/. That needs two things in the repository on GitHub:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions** (it is currently set to deploy from a branch, which is why the address shows the README).
2. This work merged into `main`.

The repository is public, so the published prototype can be opened by anyone with the address. It contains only fictitious data.

## 7.2 Repository layout

```
apps/web            the prototype app (React 19, Vite, TanStack Router and Query)
  src/app           shell: sidebar, top bar, command palette, shortcuts, AI assistant, create dialogs
  src/pages         one file per screen; the audit file is split into pages/audit/*
  src/data          sample data (sample.ts) and an in-memory API with simulated latency (api.ts)
  src/lib           masking.ts (AI masking and re-identification), validation.ts (PAN, UDIN, GST ARN)
packages/ui         the design system: tokens, primitives, forms, overlays, charts, data table, formatting
```

`src/data/api.ts` stands in for the future FastAPI backend. Screens only talk to it through React Query hooks, so in Phase 5 the hooks are pointed at the real API and the sample data is deleted; no screen holds hard-coded data.

## 7.3 What works

Every button, menu and form does something. Changes are kept in memory until the page is reloaded.

| Area | What you can do |
|---|---|
| Home | Your tasks (tick, undo, add), deadlines, recent activity, approvals waiting. An admin sees links to the Integration Hub and design system instead of client work. |
| Firm dashboard | Partner only. Six KPIs, revenue by department, billed vs collected, receivables ageing, utilisation heatmap, items needing attention. Every chart has a table view. Period and department filters. |
| Clients | Searchable, sortable table with saved views, bulk assign partner, client 360 page with engagements, compliance calendar, documents, Tally data, billing and activity. |
| Engagements | Stage counts as filters, department filter, "only mine". |
| Audit file (Sharma Textiles statutory audit) | Working papers with preparer and reviewer steps; the system blocks you from reviewing your own work. Review notes must be answered before they clear. Lead schedule flags movements above 20% and lets you map an unmapped trial balance line. Sign-off stays locked until every gate passes (all papers reviewed, no open notes, TB mapped, EQCR done), then needs a valid UDIN, the partner role and typing SIGN. |
| GST | GSTR-3B / GSTR-1 tracker by client. A return can be recorded as filed only after client approval and only with a valid ARN. Reminders to clients who are late with data. |
| Approvals | Audit sign-off, fee proposals, write-offs, invoices, leave and automation steps. Rejecting needs a reason. Regulated items need typing APPROVE and cannot be undone; other approvals offer Undo. Managers can view but not approve. |
| Integrations | Each connector shows its honest status. Today every one is **Not built** or **In development**; "Test connection" explains that there is nothing to connect to yet. Nothing is installed on any computer: Tally is a file upload. |
| Tally data (client page) | Upload a Trial Balance exported from TallyPrime as XML or Excel (.xlsx), or use the built-in XML or Excel sample of a fictitious company. The file is read in the browser: totals, debit/credit check, for Excel the sheet, rows and columns read, the file's Grand Total check, the company name and the period, unreadable rows, duplicate-file check by SHA-256, a required "as at" date, and an acknowledgement when something is off. Imports are listed with every row, searchable, and logged in the activity feed. |
| AI assistant (Ctrl+J) | Demonstrates the masking pipeline end to end (7.6). |
| Create (+ New, or C) | Task, time entry, engagement, client (checks PAN format, holder type and duplicates) and document request, all validated. |
| Design system | Tokens, components and states on one page, at `#/design-system`. |

Every data screen has loading, empty, error and success states. To see them, use the prototype controls in 7.5.

## 7.4 What is not real yet

- **Planned modules** open a page that says what the module will do and in which release: Direct Tax & TDS, Accounting, Corporate Law & ROC, MIS, Quality & Risk (Release 3); Billing, Tools Centre, Reports (Release 2 onwards); Documents and People timesheets (Release 1); Advisory and Knowledge Hub (Release 5).
- **No integration is connected.** Tally data comes from exports uploaded and read in the browser. Zoho Books has a read-only server connector in [`apps/api`](../apps/api/README.md) and a real screen at Integration Hub → Zoho Books (`#/integrations/zoho-books`): give it the server's address and it shows the connected Zoho logins, client invitation links, the organisations those logins see with the client each is linked to, and a trial balance read from Zoho. Anybody in the firm can connect their Zoho login there; partners and managers can invite a client to connect theirs and link organisations to clients. Each client's page has a **Zoho Books** tab with its linked organisations. These are the only parts that are not sample data, and the banner says so there. The server is not hosted, so this works only with a server running on the same computer (`http://localhost:8000`, with `FIRMOS_WEB_ORIGIN` set to the site's address); on github.io the browser may ask to allow access to the local network. SAP, Microsoft 365, the GST portal, banks and WhatsApp are shown as not built.
- **The AI answer is scripted.** The masking, leak scan and re-identification run for real in the browser; the model's reply is a canned answer streamed back. No AI provider is called.
- **No sign-in or permissions on a server.** The role switcher only changes what the screen shows, to preview each role. Real permissions are enforced on the server and in the database in Phase 5 (policy layer plus row-level security, see [Architecture](03-architecture.md#32-recommended-technology-stack)).
- Only one audit file (Sharma Textiles statutory audit) has working papers. Other engagements show an empty state.
- Financial years other than 2026-27 have no data.

## 7.5 Roles and prototype controls

Open the profile menu (top right):

| Setting | Effect |
|---|---|
| Role: Partner, Manager, Article, Admin | Partner sees everything. Manager can't see the firm dashboard or approve. Article sees no fees and no firm dashboard. Admin sees the Integration Hub and no client data. |
| Number style | Indian grouping (lakh, crore) or international |
| Compact tables | Denser rows |
| Slow network | Adds 1.8 seconds to every request, to see loading states |
| Fail requests | Makes every request fail with a reference number, to see error states and retry |

### Keyboard shortcuts

| Keys | Action |
|---|---|
| Ctrl+K | Search clients, engagements and actions |
| Ctrl+J | Open or close the AI assistant |
| C | Create something |
| [ | Collapse or expand the sidebar |
| G then H / D / C / W / S / A | Go to Home, Dashboard, Clients, Work, GST, Approvals |
| ? | Show all shortcuts |

## 7.6 The masking demo

Open the assistant, choose a client and a task, and send. You see each step of the AI Gateway described in [AI and data masking](05-ai-and-data-masking.md):

1. **Request** as written, with client names, PANs, GSTINs, people and amounts.
2. **Masked request**: what would leave the firm. Each name and identifier is replaced by a typed token such as «ORG_001» or «PAN_001»; amounts stay, because the analysis needs them. You also see a report of what was replaced and a leak scan that must pass before anything is sent. Clients whose AI policy is "Prohibited" are stopped before this step.
3. **Answer streaming in**, still masked.
4. **Answer restored**: tokens replaced back with the real values automatically, highlighted, with the raw masked answer and a trace id available. A token the gateway did not issue is left visible and flagged rather than guessed.
5. **Review**: the draft is saved to the activity log only when someone confirms they have reviewed it.

![Masked request](prototype/04-ai-masking-request.png)
![Answer restored](prototype/05-ai-answer-restored.png)

The masking code (`apps/web/src/lib/masking.ts`) is covered by tests, including name variants, Aadhaar check digits, tokens split across streamed chunks, invented tokens and exact round trips. `validation.test.ts` checks that every sample PAN and GST ARN is well formed, so the demo data exercises the real patterns. `tallyImport.test.ts` covers Tally amounts (debit sign, `(-)`, Dr/Cr suffixes, Indian grouping), UTF-16 decoding, control-character entities, unreadable rows, refusals of non-trial-balance files and the import rules (duplicate file, date, acknowledgement). `tallyExcel.test.ts` covers the .xlsx reader (stored and compressed parts, shared and inline strings, namespaced tags, truncated files, old .xls and password-protected files, a zip bomb) and finding the trial balance in a sheet (closing-balance columns among opening ones, single Dr/Cr column, a Grand Total that disagrees, unreadable rows).

## 7.7 Other screenshots

![Firm dashboard](prototype/02-firm-dashboard.png)
![Audit sign-off gates](prototype/03-audit-sign-off-gates.png)

## 7.8 Checks run on this version

- Type checks pass. 78 unit tests pass (11 in the UI package, 67 in the app, 17 of them for the platform-server client that checks every answer before the Zoho screens use it). The platform server in `apps/api` has 58 more (Python, run by the same CI workflow).
- The Zoho Books screen was driven end to end in a browser against the platform server running with the stand-in for Zoho (19 December 2026): wrong and unreachable addresses, connect (the sign-in tab was simulated, as Zoho is not reachable from the build machine), organisations, trial balance, balances hidden for the Super Administrator role, and disconnect with confirmation. Driven again the same day with several logins: a staff login, an invitation link created for a client, the client's invitation page and sign-in (simulated the same way), the reused link refused as already used, the client's organisation suggested and linked, the other organisation linked, the trial balance on the client's Zoho Books tab, the buttons each role may and may not see, and unlink with confirmation.
- Browser run-throughs of 11 key flows pass with no console errors: search, completing a task with undo, the masking demo, a prohibited client blocked, reviewing a working paper, sign-off blocked until gates pass, GST filing needing a valid ARN, approval with undo, client creation validating PAN, article role hiding fees, and error states with failing requests. Also checked on a phone-sized screen.

## 7.9 Next

Feedback on this prototype from partners and staff, then the Phase 5 decisions in [§ 6.5](06-hosting-costs-roadmap.md#65-decisions-needed-from-you-before-phase-4-and-5-start), then Release 1 of the production build.
