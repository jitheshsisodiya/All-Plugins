# 2. Product Blueprint

> Part of the CA Firm OS blueprint. Index: [README](../README.md)

## 2.1 Sitemap

```
CA Firm OS
├── Home (my day: my tasks, my deadlines, my approvals, my timesheet status)
├── Firm Command
│   ├── Management Dashboard
│   ├── Approvals Inbox
│   └── Reports & Analytics
│       ├── Firm performance · Department performance · Employee productivity
│       ├── Client profitability · Engagement status · Pending compliance
│       ├── Audit progress · Billing & collections
│       └── Report builder (saved views, scheduled exports)
├── Clients (CRM)
│   ├── Client list · Client groups
│   ├── Client 360 ─ Overview · Entities · Contacts · Registrations (PAN/GSTIN/TAN/CIN)
│   │                Engagements · Compliance calendar · Documents · Communications
│   │                Billing · Notices · Profitability · Portal access · KYC
│   ├── Leads & proposals
│   └── Onboarding (KYC, conflict check, engagement letter)
├── Work
│   ├── Engagements (list, board, calendar, Gantt for advisory)
│   ├── Tasks (my tasks, team tasks, kanban, list)
│   ├── Compliance calendar (firm-wide, by department, by client)
│   ├── Document requests
│   └── Notices
├── Departments
│   ├── Audit & Assurance ─ Dashboard · Audit files · Planning · Programmes · Working papers
│   │                       Sampling · Observations · Review notes · Reports & UDIN · Archive
│   ├── Accounting & Bookkeeping ─ Dashboard · Client books · Reconciliations · Closing checklists · Exceptions
│   ├── GST ─ Dashboard · Return tracker · 2B reconciliation · ITC mismatches · Notices
│   ├── Direct Tax & TDS ─ Dashboard · ITR tracker · Tax audit tracker · TDS returns · Advance tax · Notices
│   ├── Corporate Law & ROC ─ Dashboard · Filing tracker · Registers · Director KYC
│   ├── MIS & Reporting ─ Dashboard · MIS packs · Client dashboards · Consolidation · Report generator
│   └── Advisory & Transactions ─ Dashboard · Projects · Milestones · Data rooms · Deliverables
├── Billing & Finance
│   ├── Proposals · Invoices · Receipts · Receivables & ageing · Collections
│   ├── WIP & realisation · Expenses · Profitability · Forecast
├── Documents (DMS)
│   ├── Browse (client ▸ FY ▸ engagement ▸ standard folders) · Search · Shared with clients · Retention
├── People
│   ├── Directory · Teams · Timesheets · Leave & attendance · Workload & capacity
│   ├── Appraisals · Articleship · CPE · Announcements
├── Quality & Risk
│   ├── Independence declarations · Conflict checks · Audit ceiling · EQCR · DSC register · Peer review pack
├── Knowledge Hub
│   ├── Templates · Checklists · Circulars & updates · Firm positions · Training
├── Tools & Automation
│   ├── Tools Centre (launchpad) · Automations · Run history
├── AI Assistant (panel available everywhere, plus a full page)
└── Admin Control Centre
    ├── Users · Roles & permissions · Departments & teams · Ethical walls
    ├── Integration Hub · Automation settings · AI policy & masking rules
    ├── Templates & numbering · Holidays & due-date overrides · Firm settings
    └── System health · Audit log · Backups · Deployments

Client Portal (separate, simpler surface)
├── Home (what we need from you, what is ready for you)
├── Document requests (upload against each item) · Documents shared with me
├── Approvals (engagement letters, draft financials) · Invoices & payments
└── Messages · Profile & users
```

---

## 2.2 Navigation and layout

### App shell (desktop-first)

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ ▣ Firm OS │ [⌘K Search clients, engagements, documents, actions…]  FY 2026-27 ▾  │
│           │                                     + New ▾   🔔 3   ✓ 5   ? (JS) ▾ │
├───────────┼──────────────────────────────────────────────────────────────────────┤
│ ⌂ Home    │ Clients / Sharma Group / Sharma Textiles Pvt Ltd / Statutory Audit FY26│
│ ◎ Command │ ┌──────────────────────────────────────────────────────────────────┐ │
│ ☰ Work    │ │ Sharma Textiles Pvt Ltd · Statutory Audit FY 2025-26              │ │
│ ▤ Clients │ │ ● Fieldwork   Partner: A. Mehta   Due 30 Sep   Budget 62% used     │ │
│           │ │                              [Secondary] [Secondary] [ Primary ]  │ │
│ DEPARTMENTS│ ├──────────────────────────────────────────────────────────────────┤ │
│ ◇ Audit   │ │ Overview  Planning  Working papers  Review notes  Documents  Time │ │
│ ◇ Books   │ ├──────────────────────────────────────────────┬───────────────────┤ │
│ ◇ GST     │ │                                              │ Activity          │ │
│ ◇ Tax     │ │              main content                    │ Comments          │ │
│ ◇ ROC     │ │                                              │ Linked items      │ │
│ ◇ MIS     │ │                                              │ (collapsible)     │ │
│ ◇ Advisory│ │                                              │                   │ │
│ ₹ Billing │ └──────────────────────────────────────────────┴───────────────────┘ │
│ ▦ Docs    │                                                                      │
│ ⚙ Tools   │                                                                      │
│ ‹ Collapse│                                                                      │
└───────────┴──────────────────────────────────────────────────────────────────────┘
```

### Placement rules (applied on every screen)

| Element | Rule |
|---|---|
| **Left sidebar** | Grouped: Home, Command, Work, Clients, *Departments* (only those the user belongs to), Billing, Docs, People, Tools. Collapses to icons (`[`). Admin sits at the bottom, for admins only. A user sees only what they have permission for, so there are no dead links. |
| **Top bar** | Left: global search / command palette (`⌘K` / `Ctrl+K`). Centre-right: **financial-year selector** (a global context filter), `+ New` (create anything), notifications bell, approvals counter, help, profile. |
| **Breadcrumbs** | On every page deeper than level 2. Every crumb is a link. |
| **Record header** | Title, status pill, 3–4 key facts, then actions on the right: **one primary action** (rightmost, filled), at most two secondary actions, and the rest in a `⋯` overflow menu. |
| **Tabs** | For sub-areas of a record. Tab state lives in the URL so it can be shared and bookmarked. |
| **Right rail** | Activity, comments and linked items. Collapsible, closed by default on smaller screens. |
| **Forms** | Single column, labels above fields, the primary button bottom-right in dialogs and sticky at the bottom of long forms. Destructive actions are red, never the default, and need typed confirmation for irreversible bulk actions. |
| **Tables** | Filter bar above, saved views, column chooser, density toggle, sticky header, row selection with a bulk action bar that appears on selection, Excel export. |
| **AI Assistant** | A slide-over panel from the right (`⌘J`), aware of the current record, never covering the primary action. |

### Keyboard shortcuts

| Keys | Action | Keys | Action |
|---|---|---|---|
| `⌘K` / `Ctrl K` | Command palette and search | `G` then `H` / `C` / `W` | Go to Home / Clients / Work |
| `C` | Create (in current context) | `⌘J` | AI Assistant |
| `[` | Collapse sidebar | `?` | Shortcut help |
| `J` / `K` | Next / previous row | `E` | Edit selected |
| `⌘Enter` | Submit form | `Esc` | Close dialog or panel |

### Progressive disclosure

- Dashboards show **4–6 headline KPIs** and the exceptions list. Everything else is one click away through drill-down.
- Forms show required fields first, with an "Additional details" section collapsed.
- Advanced filters sit behind a "More filters" button. Saved views make advanced filtering a one-time effort.
- Empty states always say what the area is for and offer the next action ("No engagements yet. Create from template").

### Responsive behaviour

| Width | Behaviour |
|---|---|
| ≥ 1280 px (primary) | Full shell, right rail open where useful |
| 768–1279 px (tablet) | Sidebar collapsed to icons, right rail as an overlay |
| < 768 px (mobile) | Bottom navigation (Home, Work, Approvals, Search, More). Focus on approvals, tasks, notifications and lookup. Data-heavy screens (working papers, reconciliations) show a summary and suggest a larger screen. |

---

## 2.3 Department dashboards

Each dashboard follows the same anatomy: **KPI strip (max 6) → exceptions / "needs attention" list → 2–3 charts → drill-down tables.**

| Dashboard | Audience | Headline KPIs | Needs-attention list | Charts |
|---|---|---|---|---|
| **Management** | Partners | Revenue YTD vs target, collections YTD, outstanding fees and debtor days, realisation %, utilisation %, on-time compliance % | Overdue regulated deliverables, approvals waiting, debtors over 90 days, engagements over budget | Revenue by department and month; collections vs billing; utilisation heatmap by team |
| **Audit** | Audit partners and managers | Active audits by stage, due in 30 days, open review notes, UDINs pending, audit ceiling used | Audits behind plan, unresolved high-risk observations, files not archived after sign-off | Pipeline by stage; budget vs actual hours |
| **Accounting** | Books manager | Clients closed this month, open reconciliations, exceptions raised, average closing day | Unreconciled bank accounts, unusual ledger movements | Closing progress by client |
| **GST** | GST lead | Returns due/filed this period, 2B mismatch value, ITC at risk, open notices | Clients without data, returns at risk of late fee | Filing status by return type; ITC mismatch trend |
| **Direct Tax & TDS** | Tax lead | ITRs filed vs pending, tax audits on track, TDS returns due, notices open | Clients near deadline with missing documents, notices nearing reply date | Filing progress across the season |
| **ROC** | Secretarial lead | Filings due, filed, DIR-3 KYC pending | Overdue filings with additional fees accruing | Filings by form type |
| **MIS** | MIS lead | Packs due this month, delivered on time %, data imports pending | Clients whose data sync failed | Delivery timeliness |
| **Advisory** | Advisory partner | Active projects, milestones due, billed vs budget, data-room activity | Slipping milestones | Burn-up by project |
| **Billing** | Finance | Billed MTD, collected MTD, unbilled WIP, debtors 90+ days | Invoices to raise (milestones reached), promised payments missed | Ageing buckets; billing vs collection |
| **People** | HR and partners | Headcount, utilisation, leave today, timesheet compliance | Missing timesheets, overloaded staff (over 110% capacity) | Capacity vs demand for the next 8 weeks |
| **Home (everyone)** | Each user | My tasks due today and this week, my approvals, my hours this week | Overdue items assigned to me | – |

All dashboards share global filters: **financial year, period, department, partner, manager, client group**.

---

## 2.4 User roles and permissions

### Roles

| Role | Typical holder | Scope |
|---|---|---|
| **Super Administrator** | IT head / platform owner | System configuration, users, integrations, health. **No default access to client data** (break-glass only, logged and alerted). |
| **Managing Partner** | MP | Everything in the firm, including financials and HR |
| **Partner** | Partners | Their departments and engagements, firm reports, approvals within limits |
| **Manager** | Managers / directors | Engagements they manage or are assigned to; team workload |
| **Senior** | Seniors / team leads | Assigned engagements; review of staff work |
| **Staff** | Executives / assistants | Assigned engagements and tasks only |
| **Article Assistant** | Articled trainees | Like Staff, but with no billing, no fee data, no credential vault, and no download from restricted folders |
| **HR** | HR team | People module; no client data |
| **Finance** | Billing / accounts | Billing, receivables, fee data; no working papers |
| **Client Admin** | Client's CFO / owner | Their own entities in the client portal; manages their client users |
| **Client User** | Client's accountant | Assigned requests and documents for their entity |
| **External Reviewer** | Peer reviewer, regulator inspection | Time-boxed, read-only access to specific engagements, fully logged |
| **Service Account** | Integrations, tools, gateway agents | Narrow machine permissions; never interactive |

### Permission model: four layers, all of which must allow access

1. **Role capability**: what actions the role can perform (e.g. `engagement.sign_off`, `invoice.write_off`).
2. **Scope**: which records. Department membership, client-group assignment, or **engagement team membership** (the default for delivery staff).
3. **Data classification**: some data needs an extra grant even inside scope: `fee_data`, `salary_data`, `credentials`, `partner_only` documents, `kyc_pii`.
4. **Ethical walls**: explicit deny rules (person X must never see client Y) that override everything else.

Enforced in the API service layer **and** by PostgreSQL row-level security as a second line of defence (see [Architecture § 3.8](03-architecture.md#38-security-architecture)).

### Matrix (summary)

`F` full · `E` edit within scope · `V` view within scope · `O` own items only · `–` none

| Module | Super Admin | MP | Partner | Manager | Senior | Staff | Article | HR | Finance | Client |
|---|---|---|---|---|---|---|---|---|---|---|
| Management dashboard | – | F | V (own depts) | V (limited) | – | – | – | – | V (billing) | – |
| Clients / CRM | – | F | E | E | V | V | V | – | V | O |
| Engagements & tasks | – | F | F | E | E | O | O | – | V | O (requests) |
| Working papers | – | F | F | E | E | E | E (no download of restricted) | – | – | – |
| Sign-off / regulated release | – | F | F (own engagements) | – | – | – | – | – | – | – |
| Documents | – | F | E | E | E | E | E | – | V (invoices) | O (shared) |
| Billing & fees | – | F | E (approve) | V | – | – | – | – | F | O (own invoices) |
| Timesheets | – | F | V (team) | V (team) | O | O | O | V | V | – |
| HR (salary, appraisals) | – | F | V (own team appraisals) | – | – | – | – | F | – | – |
| Credential vault | – | F | E (with reason) | E (with reason) | Request | Request | – | – | – | – |
| Integration Hub | F | V | – | – | – | – | – | – | – | – |
| Automations | F | F | E (dept) | V | – | – | – | – | – | – |
| Admin Control Centre | F | V | – | – | – | – | – | – | – | – |
| Audit log | V | V | – | – | – | – | – | – | – | – |

---

## 2.5 Key business workflows

### A. Audit lifecycle, from onboarding to archive

```mermaid
flowchart LR
  A[Lead / renewal] --> B{Acceptance checks}
  B -->|Conflict check, independence,<br/>audit ceiling, previous auditor<br/>communication, KYC| C[Engagement letter<br/>& fee approval]
  C -->|Partner approves| D[Engagement created<br/>from template]
  D --> E[Planning: understanding the entity,<br/>materiality, risk assessment,<br/>audit programme]
  E --> F[Data: PBC request list to client portal<br/>+ TB import from Tally/Zoho/file]
  F --> G[TB mapping to Schedule III /<br/>lead schedules]
  G --> H[Fieldwork: procedures, sampling,<br/>working papers, evidence links]
  H --> I[Observations & review notes<br/>Senior → Manager → Partner]
  I -->|Notes cleared| J[Completion: subsequent events,<br/>representation letter, CARO, checklist]
  J --> K{EQCR if applicable}
  K --> L[Draft report generated<br/>for human review]
  L --> M[[Partner sign-off gate]]
  M --> N[UDIN recorded<br/>+ signed report issued]
  N --> O[File locked & archived<br/>retain ≥ 7 years]
```

Quality gates the system enforces:
- An engagement cannot start fieldwork without approved acceptance checks.
- A working paper cannot be marked reviewed by its own preparer.
- Sign-off is blocked while open review notes or unresolved high-risk observations exist.
- The report cannot be marked issued without a UDIN recorded against it.
- After archival the file is read-only. Changes need a logged, partner-approved reopening.

### B. Recurring compliance (e.g. monthly GST)

```mermaid
flowchart LR
  R[Client registrations<br/>GSTIN, filing frequency] --> S[Calendar generates<br/>period tasks]
  S --> T[Auto request to client:<br/>sales, purchases, bank]
  T --> U{Data received<br/>by cut-off?}
  U -->|No| V[Reminder → escalate<br/>to manager]
  U -->|Yes| W[Prepare: import data,<br/>2B reconciliation, exceptions]
  W --> X[Review by senior]
  X --> Y[[Client approval of<br/>return summary]]
  Y --> Z[Human files on portal<br/>ARN recorded]
  Z --> AA[Task closed,<br/>billing event raised]
```

### C. Engagement to cash

```mermaid
flowchart LR
  P[Proposal] --> Q[Fee approval] --> R2[Engagement letter signed] --> S2[Work + timesheets]
  S2 --> T2{Billing trigger:<br/>milestone / monthly / completion}
  T2 --> U2[Draft invoice] --> V2[[Partner approval]] --> W2[Invoice sent + portal]
  W2 --> X2[Receipt matched] --> Y2[Realisation & profitability updated]
  W2 --> Z2[Ageing → reminders → escalation]
```

### D. The regulated-deliverable gate (applies everywhere)

Any action marked **regulated** (issuing an audit report or certificate, filing a return, submitting a notice reply, sending financial statements to a client as final) follows the same rule. Automation and AI may **prepare drafts**. Only an authorised human with signing rights can **approve**, and the approval is recorded with identity, timestamp, the version approved, and a hash of the content.

---

## 2.6 How modules interact

Modules communicate through **domain events** (written to an outbox table, consumed by the automation engine and other modules), never by reaching into each other's tables.

| Event | Raised by | Consumed by |
|---|---|---|
| `engagement.approved` | CRM | Work engine (create tasks from template), Billing (fee schedule), DMS (create folder structure), Automation |
| `task.due_soon` / `task.overdue` | Work engine | Notifications, Automation (escalation) |
| `document.received` | DMS / Portal | Work engine (tick request item), AI (classify), Automation |
| `tb.imported` | Integration Hub | Audit (lead schedules), MIS (refresh), Accounting (exception checks) |
| `review_note.cleared` | Audit | Work engine, Dashboards |
| `deliverable.approved` | Approvals | Billing (milestone), DMS (lock version), Portal (publish) |
| `invoice.overdue` | Billing | Automation (reminder), CRM (client health) |
| `integration.sync_failed` | Integration Hub | Admin alerts, MIS dashboard |

---

## 2.7 UI/UX direction: design system starter

The full design system and screen prototypes are Phase 4. These are the decisions that make every screen consistent from day one.

**Principles:** calm, dense when it needs to be, never decorative. Numbers are the hero. One primary action per view. Every state is designed: loading, empty, error, success, partial.

| Token family | Decision |
|---|---|
| **Colour** | A neutral slate scale for 90% of the interface. One brand primary (deep ink-blue, e.g. `#1E3A8A`) for primary actions and focus only. Semantic colours: success green, warning amber, danger red, info blue, each with background, border and text shades at WCAG AA contrast. A separate, colour-blind-safe **data-visualisation palette**. Status colours are never the only signal; every status also has a label or icon. |
| **Typography** | **Inter** (variable) for the interface, with `font-variant-numeric: tabular-nums` on every number so columns align. A monospace face (e.g. JetBrains Mono) for identifiers: GSTIN, PAN, UDIN, voucher numbers. Scale: 12 / 13 / 14 (body) / 16 / 20 / 24 / 30. |
| **Numbers** | Indian grouping by default (`₹12,34,567.00`), a per-user lakh/crore or million toggle, negatives in brackets in financial tables, Dr/Cr suffixes where accountants expect them. |
| **Spacing** | 4-px base grid: 4, 8, 12, 16, 24, 32, 48. |
| **Density** | Comfortable (default) and Compact (for working papers and reconciliations). |
| **Radius & elevation** | 6 px radius on controls, 10 px on cards. Two shadow levels only. Borders preferred over shadows. |
| **Icons** | Lucide, 16/20 px, consistent 1.5 px stroke. |
| **Motion** | 150–200 ms ease-out for panels and menus. No motion on data. Respects `prefers-reduced-motion`. |
| **Tables** | Sticky header, right-aligned numbers, zebra off, row hover on, totals row pinned, virtualised beyond 200 rows, inline edit only where it saves real time. |
| **Feedback** | Skeleton loaders that match the final layout. Toasts for success with **Undo** where possible. Inline errors next to the field. Page errors give a retry button and a reference ID (never a stack trace, never client data). |
| **Accessibility** | WCAG 2.2 AA, full keyboard operation, visible focus rings, ARIA on custom widgets, screen-reader-friendly tables. |
| **Dark mode** | Planned through tokens; not in the first release. |

Delivery: tokens and components live in a `packages/ui` library, documented in **Storybook**. That Storybook (with dummy data only) is a good use of **GitHub Pages**.
