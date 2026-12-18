# 1. Business Understanding

> Part of the CA Firm OS blueprint. Index: [README](../README.md)

## 1.1 How a Chartered Accountancy firm actually runs

A CA firm sells three very different kinds of work, and the platform has to serve all three without becoming three separate products.

| Work type | Examples | Shape of the work | What the platform must do well |
|---|---|---|---|
| **Recurring compliance** | GST returns, TDS returns, ITR, ROC filings, bookkeeping, payroll | High volume, low margin, fixed statutory deadlines, the same steps every period | Generate the work automatically, track deadlines, chase clients for data, show exceptions, let one person handle many clients |
| **Assurance** | Statutory, tax, internal, concurrent and bank audits, limited reviews, certifications | Seasonal, regulated, evidence-heavy, has review hierarchies and sign-off gates | Structured workflow with quality gates, working papers with cross-referencing, review notes, UDIN, 7-year archival |
| **Advisory and transactions** | Due diligence, IPO readiness, Ind AS transition, valuations, virtual CFO | Project-based, high margin, milestone-driven, many deliverables and data rooms | Milestones, budgets against actual hours, a secure data room, deliverable tracking, client collaboration |

### The unit of work

Everything in the firm reduces to one chain. If the data model follows this chain, every department fits on a shared core:

```
Client Group ─▶ Client Entity ─▶ Engagement ─▶ Assignment / Task ─▶ Deliverable
 (e.g. a family)  (PAN/GSTIN/CIN)  (scope, period,   (who, what,          (report, return,
                                     fee, team)        when, checklist)     certificate, MIS)
```

- **Engagement** is the commercial and legal container: an engagement letter, a fee, a period (FY or month), a partner in charge and a team.
- **Assignment / Task** is the operational unit: it gets assigned, timed, reviewed and closed.
- **Deliverable** is the output. Regulated deliverables (audit reports, certificates, tax filings) always pass a human approval gate.

### Operating constraints that shape the design

- **Statutory calendar peaks.** GST runs monthly (GSTR-1 around the 11th, GSTR-3B around the 20th), TDS quarterly, and tax audit and ITR season peaks from July to October. Capacity planning and deadline visibility matter most in those peaks.
- **ICAI and regulatory rules.** UDIN for every attest document, the ceiling on the number of audits per partner (company audits and tax audits), independence and conflict checks, the quality control standards (SQC 1 / SQM 1, as applicable to the firm), peer review, and retention of working papers for at least 7 years.
- **Confidentiality.** Client financial data, PAN, Aadhaar, bank details and director details are personal or confidential data under the DPDP Act 2023 and professional ethics rules.
- **People mix.** Partners, managers, seniors, staff and **article assistants** (high turnover, need training records and restricted access).
- **Economics.** The firm earns on realisation, not hours. The key numbers are utilisation, realisation, WIP (unbilled work) and debtor days.

### Pain points the platform must remove

1. Work tracked in Excel and WhatsApp groups, so nobody has a firm-wide view.
2. Chasing clients for documents by phone and email, every month.
3. Data re-keyed from Tally, portals and bank statements.
4. Deadlines missed because ownership is unclear.
5. Unbilled WIP and slow collections.
6. Knowledge (checklists, templates, past positions) sitting in individuals' folders.
7. No reliable evidence trail when a reviewer or peer reviewer asks "who checked this, and when?"

### Firm KPIs the management dashboard is built around

Realisation %, utilisation %, WIP days, debtor days (DSO), on-time compliance %, revenue per fee-earner, engagement margin, review turnaround time, and client concentration.

---

## 1.2 Recommended departmental structure

The single most important structural decision: **departments are configurations on a shared work engine, not separate applications.** Audit, GST, bookkeeping and advisory all create engagements, tasks, documents, time entries and invoices. They differ in templates, checklists, fields, dashboards and specialised tools. Building one engine and configuring it per department is what keeps this maintainable.

```mermaid
flowchart TB
  subgraph L1["Firm Command"]
    MD[Management Dashboard] --- AP[Approvals Inbox] --- RA[Reports & Analytics]
  end
  subgraph L2["Delivery Departments"]
    AA[Audit & Assurance]
    AB[Accounting & Bookkeeping]
    GST[GST & Indirect Tax]
    DT[Direct Tax & TDS]
    CL[Corporate Law & ROC]
    MIS[MIS & Financial Reporting]
    ADV[Advisory, DD & Transactions]
  end
  subgraph L3["Shared Firm Services"]
    CRM[CRM & Onboarding]
    WE[Engagements & Work Engine]
    BIL[Billing & Finance]
    PPL[People: HR, Time, Articleship]
    DMS[Documents]
    QR[Quality & Risk]
    KH[Knowledge Hub]
  end
  subgraph L4["Platform"]
    TC[Tools & Automation Centre]
    IH[Integration Hub]
    AE[Automation Engine]
    AI[AI Assistant & Gateway]
    CP[Client Portal]
    ADM[Admin Control Centre]
  end
  L1 --> L2 --> L3 --> L4
```

| # | Area | Layer | Purpose | Change from your list |
|---|---|---|---|---|
| 1 | Management Dashboard | Command | Firm health, KPIs, approvals, exceptions | As requested |
| 2 | Approvals Inbox | Command | One queue for every approval: engagement acceptance, fee, write-offs, sign-offs, leave, automation approvals | **New**: approvals are scattered otherwise |
| 3 | Reports & Analytics | Command | Firm-wide reporting and exports | As requested (section 8) |
| 4 | Audit & Assurance | Delivery | Full audit lifecycle | As requested |
| 5 | Accounting & Bookkeeping | Delivery | Client books, reconciliations, closing | As requested |
| 6 | GST & Indirect Tax | Delivery | GST returns, reconciliation, notices | **Split** from Direct Tax: different teams, calendars and tools |
| 7 | Direct Tax & TDS | Delivery | ITR, tax audit tracking, TDS, advance tax, notices | **Split** out |
| 8 | Corporate Law & ROC | Delivery | MCA filings (AOC-4, MGT-7, ADT-1, DIR-3 KYC), registers, board-meeting compliance | **New**: most CA firms do this work |
| 9 | MIS & Financial Reporting | Delivery | MIS packs, dashboards, consolidation | As requested |
| 10 | Advisory, DD & Transactions | Delivery | DD, IPO, Ind AS/IFRS, modelling, VCFO, data rooms | As requested |
| 11 | CRM & Onboarding | Shared | Clients, groups, contacts, KYC, proposals, engagement letters | As requested |
| 12 | Engagements & Work Engine | Shared | Engagements, tasks, recurrence, compliance calendar, checklists, budgets | **New as a shared service**: every department uses it |
| 13 | Billing & Finance | Shared | Proposals to cash, WIP, receivables, profitability | As requested |
| 14 | People | Shared | HR, timesheets, leave, appraisals, **articleship**, **CPE** | Extended |
| 15 | Documents (DMS) | Shared | Repository, versions, requests, sharing, retention | As requested |
| 16 | Quality & Risk | Shared | Independence, conflict checks, audit ceiling, EQCR, peer-review readiness, DSC register | **New** |
| 17 | Knowledge Hub | Shared | Templates, checklists, circulars, firm positions, training | **New** (was a line item under HR) |
| 18 | Tools & Automation Centre | Platform | Launchpad for independently deployed tools | As requested |
| 19 | Integration Hub | Platform | Configure, test and monitor connectors | As requested |
| 20 | Automation Engine | Platform | Rules, schedules, approvals, run history | As requested |
| 21 | AI Assistant & Gateway | Platform | AI features behind one masked, audited gateway | As requested, plus masking |
| 22 | Client Portal | Platform | Clients upload documents, approve, view deliverables, pay | Promoted from a CRM line item to its own surface |
| 23 | Admin Control Centre | Platform | Users, roles, departments, settings, health | As requested |

Optional departments, if the firm offers the service: **Payroll & Labour Compliance** (PF, ESI, PT, LWF), **International Tax & Transfer Pricing** (Form 3CEB, master file), **FEMA/RBI compliance** (FC-GPR, FLA return), **Valuation**.

---

## 1.3 What you may have missed

Ranked by value for a CA firm. "Must" means it belongs in the first two releases.

| Feature | Why it matters | Priority |
|---|---|---|
| **Shared work engine** with recurring task generation | Without it each department builds its own tracker, which is what created the Excel sprawl in the first place | Must |
| **Compliance calendar per client** driven by registrations (GSTIN, TAN, CIN, PAN type) | Due dates should be generated from the client's profile, not typed in by hand. The calendar has to absorb government due-date extensions in one place. | Must |
| **Client document request workflow** (request list, reminders, portal upload, accept/reject per item) | Chasing documents is the largest hidden time sink in compliance work | Must |
| **DSC register** (holder, expiry, custody, check-in/out log) | DSCs are physical tokens that get lost, expire before filings, or are used without a trail | Must |
| **Audit ceiling tracker** per partner (company audits, tax audits) | A regulatory limit. Check it at engagement acceptance. | Must |
| **Independence and conflict check** at engagement acceptance | Required by the quality control standards. Cheap to build into onboarding. | Must |
| **Unified notice management** (GST, income tax, TDS, MCA) with response deadlines | Notices arrive through many channels and carry hard deadlines | Must |
| **WIP and realisation** tracking (hours × rate against amount billed) | The real profitability metric of a CA firm | Must |
| **Engagement budgets** (hours budget against actual) with overrun alerts | Shows scope creep before it destroys margin | Should |
| **Articleship management** (registration, leave, training log, rotation across departments, stipend) | Article assistants are a large share of staff, with ICAI obligations | Should |
| **CPE hours tracking** per member | ICAI requirement | Should |
| **Client credential vault** for portal logins (GST, IT, TRACES, MCA) | Firms keep these in Excel today. A vault with per-entry access logs, approvals and reveal-on-demand is much safer. **Optional and sensitive**: the firm should decide whether to store them at all. | Should (with care) |
| **Inward/outward register** for physical documents and couriers | Physical original documents still move | Could |
| **EQCR and peer-review readiness** pack | Pulls the evidence trail together on demand | Should |
| **PMLA KYC** for engagements where the firm is a reporting entity | CAs carrying out specified financial transactions for clients have PMLA obligations | Should (scope with your legal adviser) |
| **DPDP Act compliance** (purpose, consent, retention, breach handling) | Client and employee personal data | Must (built into the design, not a module) |
| **Records retention and legal hold** | Working papers kept at least 7 years. Litigation hold overrides deletion. | Must |
| **Email-to-platform filing** (forward a mail to a client-specific address and it lands on the right engagement) | Removes manual filing of client correspondence | Could |
| **Outlook and Teams calendar sync** for deadlines and meetings | People live in Outlook | Could |
| **Client health score** (fee trend, overdue, complaints, responsiveness) | Early warning of churn; cross-sell signals | Could |
| **Mobile approvals** (partners approve fees, sign-offs, leave from the phone) | Partners are rarely at a desk | Should (responsive web first) |
| **Business continuity**: tested backups, restore drills, a documented DR plan | Required for client trust, peer review and cyber insurance | Must |
| **Firm's own compliance** (the firm's GST, TDS on salaries and professional fees) | The firm is also a taxpayer. Reuses the same engine. | Could |

---

## 1.4 Module dependencies

Arrows read "depends on". Build from the bottom up.

```mermaid
flowchart BT
  ID[Identity, Roles & Permissions] --> CORE
  AUD[Audit Log & Notifications] --> CORE
  CORE[Platform Core] --> CRM[CRM & Clients]
  CRM --> ENG[Engagements & Work Engine]
  ENG --> TIME[Timesheets]
  ENG --> DMS[Documents]
  DMS --> PORTAL[Client Portal]
  ENG --> BILL[Billing & Finance]
  TIME --> BILL
  ENG --> DEPTS[Department Modules: Audit, GST, Tax, Books, ROC, MIS, Advisory]
  DMS --> DEPTS
  INT[Integration Hub] --> DATA[Accounting Data Store: TB, GL, mappings]
  DATA --> DEPTS
  AUTO[Automation Engine] --> ENG
  AUTO --> INT
  AIG[AI Gateway with masking] --> DEPTS
  DEPTS --> DASH[Dashboards & Reports]
  BILL --> DASH
  TIME --> DASH
```

**What this means for sequencing:**
1. Identity, permissions and the audit log come first. Retrofitting row-level access later is expensive and risky.
2. CRM, then the work engine, then documents and time, are the backbone every department needs.
3. Department modules come after the backbone, and each can ship independently.
4. Integrations feed a common **accounting data store** (trial balances, ledgers, mappings), so audit, MIS and bookkeeping never talk to Tally or Zoho directly.
5. AI sits behind its own gateway and is consumed by modules, never called from them directly.

---

## 1.5 Essential vs optional

| Must have (Releases 1–2) | Should have (Releases 3–4) | Could have (Release 5+) | Not now |
|---|---|---|---|
| Identity, MFA, RBAC with client-level scoping | Audit module, full lifecycle | Advisory data rooms | Native mobile apps |
| Admin Control Centre | GST reconciliation tool (file-based first) | SAP and Dynamics API connectors | Building your own OCR engine |
| CRM, client groups, contacts, registrations | MIS report generator | WhatsApp Business messaging | Multi-firm SaaS (decide early if it is a goal) |
| Engagements, tasks, recurrence, compliance calendar | TallyPrime export upload and TB import/mapping (no installs) | GSP API integration | Automated filing without human approval (never) |
| Timesheets and utilisation | Automation engine v1 | E-sign integration | |
| Documents: folders, versions, access control | Client portal with document requests | Client health score | |
| Management dashboard v1 | AI gateway with masking, first AI features | Email-to-platform filing | |
| Notifications and escalations | Zoho Books / Analytics connectors | Credential vault | |
| Audit log | Billing: invoices, receipts, ageing | Knowledge Hub search with AI | |
| Backups, monitoring, DR runbook | DSC register, audit ceiling, independence checks | | |
