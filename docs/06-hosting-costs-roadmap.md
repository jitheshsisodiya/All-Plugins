# 6. Hosting, Deployment, Costs and Roadmap

> Part of the CA Firm OS blueprint. Index: [README](../README.md)

## 6.1 GitHub strategy

| Area | Setup |
|---|---|
| **Repository** | One monorepo (this one) for apps, agent, tools, infrastructure and docs. Private. |
| **Branches** | `main` is always deployable and protected: pull request required, at least one approving review, all checks green, no force pushes. Short-lived feature branches. |
| **Code ownership** | `CODEOWNERS` so changes to security-sensitive paths (`core/auth`, `core/permissions`, `ai/masking`, `infra/`) need a named reviewer. |
| **CI (GitHub Actions)** | Lint, type check, unit and integration tests (with a throwaway PostgreSQL), permission test suite, masking test suite, OpenAPI drift check, frontend build, container build and image scan. |
| **Security scanning** | CodeQL, Dependabot, secret scanning with **push protection** (blocks a commit that contains a key) |
| **CD** | Merge to `main` → deploy to **staging** automatically. Production deploys from a release tag, through a GitHub **environment with required reviewers**. Database migrations run as a separate, reviewed step. |
| **Cloud credentials** | GitHub Actions authenticates to Azure with **OIDC federation**: no cloud passwords or keys stored in GitHub at all |
| **Versioning** | Semantic versions, release notes generated from pull requests, a CHANGELOG |
| **Docs** | Architecture decision records (ADRs) in `docs/adr/`, runbooks in `docs/runbooks/`, this roadmap kept up to date |

### Is GitHub Pages suitable?

| Use | Suitable? | Why |
|---|---|---|
| Design system / Storybook with dummy data | **Yes** | Static, public is acceptable, good for reviewing the UI with partners |
| Clickable UI prototype with sample data (Phase 4) | **Yes**, with fictitious data only | Static |
| Product documentation, user guides | **Yes** | Static |
| The staff app or client portal | **No** | Pages is public static hosting: no server, no authentication layer of its own, no private networking. The app needs a same-origin secure session with the API. |
| Anything with real client data | **Never** | |

---

## 6.2 Environments and hosting by stage

All stages use an **Azure India region** (primary Central India, backups to South India). The same containers run on AWS Mumbai or another provider if ever needed, because nothing depends on a proprietary runtime.

| Stage | Who uses it | Hosting |
|---|---|---|
| **0. Build & prototype** (months 0–2) | Developers, partners reviewing prototypes | Local Docker Compose (Postgres, Redis, API, web). Storybook and prototype on GitHub Pages. A small shared dev environment if helpful. |
| **1. Pilot** (internal, ~20–50 staff, no clients) | One or two departments | Container Apps (web, API, worker, scheduler), PostgreSQL Flexible Server (Burstable tier), Blob Storage, Key Vault, Application Insights. Staging environment shares a smaller database server. |
| **2. Production, whole firm + client portal** (50–150 staff, 100–500 client users) | Everyone | Adds Front Door + WAF, PostgreSQL General Purpose tier with **zone-redundant high availability**, geo-redundant backups, private endpoints for everything, separate staging, Tally Gateway Hub, tools as scale-to-zero Container Apps |
| **3. Scale & AI** | Heavier tool and AI use | More worker capacity, AI gateway as its own service, read replica for reporting if needed |

---

## 6.3 Estimated infrastructure and recurring costs

Indicative monthly figures, **to be confirmed in the Azure pricing calculator for the India region before committing.** They assume ~₹88 per USD and exclude taxes. Cloud prices change; treat these as order-of-magnitude planning numbers.

### Stage 0: build and prototype

| Item | Monthly |
|---|---|
| GitHub (Team plan, ~5 users) | ~$20 (₹1,800) |
| GitHub Pages, Actions minutes within allowance | ₹0 |
| Optional small dev environment | $0–40 |
| **Total** | **~₹2,000–5,500** |

### Stage 1: internal pilot

| Item | Monthly (USD) |
|---|---|
| Container Apps (API ×1–2, worker, scheduler, web), mostly low utilisation | 30–70 |
| PostgreSQL Flexible Server, Burstable 2 vCore, 64–128 GB, 7–35 days of backups | 45–80 |
| Redis-compatible cache (small) | 15–20 |
| Blob Storage (~200 GB, hot + cool) + transactions | 5–10 |
| Key Vault, container registry | 5–10 |
| Monitoring (Application Insights / Log Analytics with an ingestion cap) | 10–30 |
| Email sending | 0–5 |
| **Infrastructure total** | **~$110–225 (₹10,000–20,000)** |
| AI usage (pilot volumes) | ₹5,000–20,000 |

### Stage 2: production (whole firm + client portal)

| Item | Monthly (USD) |
|---|---|
| Container Apps (API ×2–4, workers ×2–4, web, gateway hub, tools at scale-to-zero) | 120–300 |
| PostgreSQL General Purpose 2–4 vCore, zone-redundant HA, 256 GB, geo-redundant backups | 300–600 |
| Redis-compatible cache (standard, replicated) | 50–100 |
| Blob Storage 1–2 TB with lifecycle tiering, versioning, geo-redundant | 30–80 |
| Front Door Standard + WAF policy | 40–80 |
| Monitoring and log retention | 50–120 |
| Key Vault, registry, backups vault, private endpoints | 30–60 |
| **Infrastructure total** | **~$620–1,340 (₹55,000–1,20,000)** |
| AI usage (firm-wide) | ₹15,000–60,000 |

### Other recurring and one-time costs (outside cloud hosting)

| Item | Estimate |
|---|---|
| Microsoft 365 / Entra ID | Already paid. Conditional Access needs Entra ID P1 (included in M365 Business Premium); otherwise use security defaults for MFA. |
| Entra External ID (client portal sign-in) | Free tier covers far more than 500 monthly active users (confirm current terms) |
| Domain and TLS | Managed certificates are free; domain ~₹1,000–2,000/year |
| GSP subscription (R5) | Vendor-quoted; usually per GSTIN or per API call |
| WhatsApp Business messages (R5) | Per message, by category; small at notification volumes |
| E-sign (R5) | Per signature |
| Third-party VAPT | One-time before go-live, then annually; typically ₹1.5–5 lakh per test depending on scope |
| Cyber insurance | Recommended; quoted |

**Ways to cut cost without cutting safety:** stay on Burstable PostgreSQL until real load needs more; scale tools to zero; cap log ingestion; tier old documents to cool and archive storage; buy 1-year reserved capacity for the database once usage is stable (typically a sizeable discount).

---

## 6.4 Phased development roadmap

Durations assume a small team (2–3 developers plus a part-time designer) and are indicative. Each release ends with working software used by real staff, not a demo.

```mermaid
gantt
  title CA Firm OS: indicative roadmap
  dateFormat YYYY-MM-DD
  axisFormat %b %Y
  section Phase 0–4: Foundations
  Blueprint sign-off (this document)       :done,    p0, 2026-12-18, 14d
  Design system + clickable prototype      :         p4, after p0, 35d
  Platform core (auth, RBAC, audit log)    :         f1, after p0, 42d
  section Release 1: Practice core
  CRM, engagements, tasks, calendar        :         r1, after f1, 56d
  Timesheets, DMS, dashboard v1, admin     :         r1b, after f1, 56d
  section Release 2: Clients & data
  Billing, client portal, document requests:         r2, after r1, 56d
  Tally export upload, file imports, automation v1 : r2b, after r1, 56d
  section Release 3: Departments
  Audit module, UDIN, archive              :         r3, after r2, 70d
  GST recon, tax trackers, MIS, Zoho, Graph:         r3b, after r2, 70d
  section Release 4: AI & writes
  AI gateway + masking, AI features        :         r4, after r3, 56d
  Tally writes, SAP extract templates      :         r4b, after r3, 56d
  section Release 5: Extensions
  Advisory/data rooms, HR depth, GSP, WhatsApp, e-sign : r5, after r4, 70d
```

| Release | Scope | Exit criteria |
|---|---|---|
| **Foundations** | Monorepo, CI/CD, environments, design tokens and core components, Entra sign-in, MFA, roles and scoping, RLS, audit log, notifications, Admin Control Centre (users, roles, departments) | Permission test suite green for every role; staging deployed by pipeline; restore from backup tested |
| **R1: Practice core** | CRM (groups, entities, contacts, registrations), engagements and templates, tasks and recurrence, compliance calendar with due-date overrides, timesheets and utilisation, DMS (folders, versions, access), Home and Management dashboard v1 | One department (e.g. GST) runs its monthly cycle in the platform instead of Excel |
| **R2: Clients & data** | Billing (proposals, invoices, receipts, ageing, WIP), client portal and document requests, TallyPrime export upload (trial balance as XML or Excel first, nothing installed), GSTR-2B/bank file imports, account mapping, automation engine v1 (triggers, conditions, reminders, escalations, approvals) | Clients upload through the portal; trial balances come from uploaded Tally exports without re-keying; recurring tasks generate themselves |
| **R3: Departments** | Audit module end to end (acceptance → planning → working papers → review → sign-off → UDIN → archive), Quality & Risk (independence, audit ceiling, DSC register), GST reconciliation tool, ITR/TDS/ROC trackers, MIS report generator, Zoho Books / Analytics, Microsoft Graph | One full audit season file completed and archived in the platform |
| **R4: AI & writes** | AI gateway with metadata stripping, masking, re-identification and leak scan; document classification; invoice and bank statement extraction; observation and email drafting; anomaly explanations; more TallyPrime exports (Day Book, ledger vouchers); SAP Tier 1 extract templates | Masking test gates green; AI drafts reviewed and accepted in real work; no posting to Tally from the platform |
| **R5: Extensions** | Advisory projects and data rooms, appraisals, articleship and CPE, knowledge search, GSP partner, WhatsApp, e-signature and local DSC signing, Business Central / SAP API connectors | Driven by measured demand |

**Continuous across all releases:** automated tests on business logic, accessibility checks, performance budgets, updated docs and runbooks, a quarterly restore drill, and dependency updates.

---

## 6.5 Decisions needed from you before Phase 4 and 5 start

| # | Decision | Recommendation |
|---|---|---|
| 1 | Cloud provider | Azure India (same tenant as Microsoft 365 and Entra ID) |
| 2 | Is offering this to other firms (SaaS) a goal? | Decide now: it changes the data model (a firm ID on every table) and costs little if done from day one |
| 3 | Which department pilots first | GST or Direct Tax: high volume, clear deadlines, quick visible wins |
| 4 | Store client portal credentials (GST, IT, MCA) in a vault, or not at all | Only with the vault design (reveal on demand, reason required, full log); otherwise do not store |
| 5 | Default AI policy for existing clients | "AI allowed (masked)" for internal drafting, with an opt-out list; prohibited for clients whose engagement letters restrict it |
| 6 | Bring Tally Direct into this repository as the gateway agent | Imported under `agents/tally-gateway/` with tests, and fixes 2–6 done (18 Dec 2026). **Then decided 18 Dec 2026: nothing is installed on desktops, so Tally data comes from uploaded TallyPrime exports ([Integrations § 4.3](04-integrations.md#decided-upload-tallyprime-exports-install-nothing)).** Tally Direct stays a standalone local tool; fixes 7–8 are on hold. |
| 7 | Build team | 2–3 developers (one strong in Python/data, one frontend, one full-stack) + part-time designer |
