# 3. Technical Architecture

> Part of the CA Firm OS blueprint. Index: [README](../README.md)

## 3.1 Architecture principles

1. **Modular monolith first, services at the edges.** One deployable core application with strictly separated modules (own schema, own API router, events between modules). Independently deployable pieces only where they earn it: specialised tools, the Tally gateway agent, the AI gateway, and heavy workers. This gives most of the benefit of microservices at a fraction of the cost and operational load.
2. **Integration-first.** Every external system enters through the Integration Hub into a normalised internal data store. Modules never call Tally, Zoho or SAP directly.
3. **Security by construction.** Access scoping is in the data layer (row-level security), not just the UI. No secrets in code. No client data in logs or URLs.
4. **Boring, widely supported technology.** Open standards (OIDC, OpenAPI, PostgreSQL, S3-compatible storage, containers) so any cloud can run it.
5. **Humans approve regulated output.** Automation and AI prepare; people sign.
6. **Data residency in India** by default (DPDP Act and client expectations).

---

## 3.2 Recommended technology stack

| Layer | Choice | Why | Alternatives considered |
|---|---|---|---|
| **Frontend** | React 19 + TypeScript, Vite, TanStack Router / Query / Table, React Hook Form + Zod | The largest ecosystem for data-heavy enterprise UIs. TanStack Table gives full control over table design (needed for the premium feel). A single-page app is simple to host. | Next.js (server rendering not needed for an authenticated internal app), Angular (heavier), Vue (smaller enterprise component ecosystem) |
| **UI foundation** | Tailwind CSS + Radix UI primitives, own component library (`packages/ui`) on the shadcn/ui pattern, Lucide icons, Storybook | Accessible primitives without a borrowed visual identity. You own every component, so the design stays unique and consistent. | MUI / Ant Design (fast but recognisably generic, hard to make premium) |
| **Charts** | Apache ECharts behind a thin wrapper | Handles large financial datasets, rich interactions, good performance | Recharts (simpler, weaker on large data), Highcharts (commercial licence) |
| **Backend** | **Python 3.12+ with FastAPI**, Pydantic v2, SQLAlchemy 2, Alembic | The firm's automation is data work: Excel, PDFs, OCR, reconciliations, pandas/polars, AI. Python is the strongest ecosystem for exactly that, so the core and the tools share one language and libraries. FastAPI generates OpenAPI automatically, from which the TypeScript client is generated. | Node/NestJS (one language with the frontend, but weaker for data and Excel tooling), .NET (excellent, but a smaller hiring pool for this mix) |
| **Database** | **PostgreSQL 16+** with row-level security, `pgvector`, `pg_trgm`, full-text search | One database for transactions, search, vector search (AI) and JSON. Row-level security enforces client and engagement scoping at the data layer. | MySQL (no RLS), MongoDB (wrong fit for financial data), a separate vector DB (unnecessary at this scale) |
| **Cache / queue broker** | Redis-compatible (Redis or Valkey) | Job broker, rate limiting, short-lived masking maps for AI | Database-backed queue (possible at small scale, but less tooling) |
| **Background jobs** | Celery workers + Celery Beat (scheduling) | Mature, well-known, retries, rate limits, scheduled jobs | Dramatiq / arq (lighter); Temporal (durable workflows, worth evaluating later if workflows become long-running and multi-step) |
| **Automation engine** | In-house module on top of the job system (design in § 3.7) | The rules are domain-specific (engagements, deadlines, regulated gates). A generic tool would not enforce the approval rules. | n8n / Power Automate (good for glue, but cannot enforce the firm's permission and approval model) |
| **Authentication** | **Microsoft Entra ID** for staff (OIDC; MFA via security defaults or Conditional Access). **Entra External ID** for client-portal users. A backend-for-frontend (BFF) session with HttpOnly, SameSite cookies. | The firm already runs Microsoft 365, so staff sign in with the identity they have, and leavers are disabled in one place. External ID has a free tier generous enough for 500 clients. Standards-based (OIDC), so not locked in. | Keycloak (free, self-hosted, more to run), Auth0 / Clerk (cost per user), hand-rolled auth (never) |
| **Authorisation** | In-app policy layer (role + scope + classification + ethical walls) mirrored in PostgreSQL RLS | Two independent layers; a bug in one does not leak data | OPA / Cerbos (evaluate if the rules grow very complex) |
| **File storage** | S3-compatible object storage behind a storage interface: **Azure Blob Storage** in an India region, private endpoints, encryption at rest, versioning, immutability policies for archived files | Cheap, durable, supports legal hold and immutability (needed for archived audit files) | SharePoint as the system of record (see [Integrations § 4.6](04-integrations.md#46-microsoft-365)), self-hosted MinIO |
| **Documents & reports** | openpyxl / XlsxWriter (Excel), WeasyPrint (HTML → PDF), docxtpl (Word) | Templated, versioned output that looks professional | Paid reporting engines |
| **OCR / extraction** | Cloud document AI (e.g. Azure AI Document Intelligence) and LLM vision, behind the AI gateway | Building OCR in-house is not worth it | Tesseract (free, weaker on Indian invoices and bank statements) |
| **API gateway** | Cloud ingress + WAF (Azure Front Door) at Stage 2; the application enforces auth, rate limits and idempotency | Avoids paying for a full API-management product before it is needed | Azure API Management (add when external partners consume the API) |
| **Hosting** | Containers on **Azure Container Apps**, Azure Database for PostgreSQL Flexible Server, Key Vault, all in an India region | Pay-per-use containers that scale to zero for tools; managed Postgres with point-in-time restore; same tenant as Microsoft 365 and Entra | AWS Mumbai (ECS Fargate + RDS + S3), DigitalOcean Bangalore (cheapest, fewer compliance features). All work, because everything is containers + Postgres + S3-compatible. |
| **Observability** | OpenTelemetry → Azure Monitor / Application Insights; Sentry optional for frontend errors | Vendor-neutral instrumentation | Grafana stack (self-run) |
| **CI/CD** | GitHub Actions with OIDC federation to Azure (no stored cloud passwords), Dependabot, CodeQL, secret scanning | Native to where the code lives | – |
| **Tally data** | Upload of TallyPrime exports (Trial Balance XML first), read in the browser for the preview and again on the server before it is saved | Nothing installed on staff or client computers (decided 18 Dec 2026); reuses Tally Direct's parsing rules | A local agent next to Tally (set aside: needs an install) |

---

## 3.3 System architecture

```mermaid
flowchart TB
  subgraph Users
    STAFF[Firm staff<br/>browser]
    CLIENT[Clients<br/>portal browser]
  end

  subgraph Edge["Edge (India region)"]
    WAF[Front Door + WAF<br/>TLS, rate limits]
  end

  subgraph App["Application (Azure Container Apps)"]
    WEB[Web SPA<br/>static assets]
    API[Core API · FastAPI<br/>BFF session · OpenAPI<br/>modules: CRM, Work, Audit, Tax,<br/>Billing, DMS, HR, Reports, Admin]
    WRK[Workers · Celery<br/>imports, reports, automation runs]
    BEAT[Scheduler · Celery Beat]
    AIG[AI Gateway<br/>masking · policy · audit]
    INTH[Integration Hub<br/>connectors · sync jobs]
    TOOLS[Independent Tools<br/>Container Apps jobs / services]
  end

  subgraph Data["Data (private network)"]
    PG[(PostgreSQL<br/>RLS · pgvector)]
    RD[(Redis / Valkey)]
    BLOB[(Blob Storage<br/>versioned · immutable archive)]
    KV[Key Vault<br/>secrets · keys]
  end

  subgraph External
    ENTRA[Entra ID / External ID]
    ZOHO[Zoho Books / Analytics]
    GRAPH[Microsoft Graph<br/>Outlook · SharePoint · Excel]
    GSP[GSP / authorised APIs]
    LLM[LLM provider<br/>masked data only]
    MAIL[Email / WhatsApp]
  end

  subgraph Premises["Firm office or client site (nothing installed)"]
    TALLY[TallyPrime]
    EXPORT[Exported report<br/>Trial Balance XML]
  end

  STAFF --> WAF
  CLIENT --> WAF
  WAF --> WEB
  WAF --> API
  API <--> ENTRA
  API --> PG
  API --> RD
  API --> BLOB
  API --> KV
  API --> WRK
  BEAT --> WRK
  WRK --> PG
  WRK --> BLOB
  WRK --> AIG
  API --> AIG
  AIG --> LLM
  WRK --> INTH
  INTH --> ZOHO
  INTH --> GRAPH
  INTH --> GSP
  WRK --> MAIL
  API --> TOOLS
  TOOLS --> PG
  TALLY -- "a person exports" --> EXPORT
  EXPORT -- "uploaded in the browser" --> STAFF
```

Key points:
- **Nothing installed and no connection to any office or client network.** Tally data arrives as exports that a person uploads; no Tally port is reached from outside.
- **Only the AI gateway talks to the LLM provider**, and only with masked payloads.
- Database, Redis, storage and Key Vault are on a **private network**, with no public endpoints.

---

## 3.4 Repository and module structure (monorepo)

```
/
├── apps/
│   ├── web/                 # React SPA (staff app)
│   ├── portal/              # React SPA (client portal), shares packages/ui
│   └── api/                 # FastAPI modular monolith
│       └── src/firmos/
│           ├── core/        # config, db, auth, permissions, events/outbox, audit log
│           ├── modules/
│           │   ├── crm/  work/  audit/  gst/  tax/  roc/  books/  mis/  advisory/
│           │   ├── billing/  dms/  people/  quality/  knowledge/  reports/  admin/
│           │   └── <module>/{api.py, models.py, schemas.py, service.py, events.py, tests/}
│           ├── automation/  # engine: triggers, conditions, actions, runs
│           ├── integrations/# hub + connectors/{tally, zoho_books, zoho_analytics, graph, gsp, ...}
│           └── ai/          # gateway client, masking, prompts, provenance
├── services/
│   └── ai-gateway/          # separately deployable if needed (starts inside api)
├── agents/
│   └── tally-gateway/       # Tally Direct, a standalone local tool; not part of the platform
├── tools/                   # independently deployable tools (each with a manifest)
│   ├── gst-2b-recon/  bank-statement-ocr/  tb-analyser/  audit-sampling/ ...
├── packages/
│   ├── ui/                  # design system + Storybook
│   └── api-client/          # generated TypeScript client from OpenAPI
├── infra/                   # Bicep or Terraform, per environment
├── docs/                    # this blueprint, ADRs, runbooks
└── .github/workflows/       # CI/CD
```

**Module rules** (enforced by an import linter in CI):
- A module may import `core` and its own code only.
- Modules talk to each other through their public `service` interface or through events, never through each other's tables.
- Each module owns its own database schema (`crm.*`, `audit.*`, `billing.*`, …).

**Tool contract** (how independent tools plug into the Tools Centre):
- Each tool ships a `tool.yaml` manifest: name, department, required permissions, inputs (e.g. "a trial balance", "a GSTR-2B file"), outputs, and whether its output is regulated.
- The Tools Centre launches it with a **short-lived, scoped token** (token exchange). The tool calls the core API for the data it is allowed to see and writes results back as documents or records.
- Tools run as Container Apps jobs or small services, deploy independently, and scale to zero when idle.

---

## 3.5 Database design (high level)

### Conventions

- Primary keys: UUIDv7 (time-ordered, safe to expose). **Never** PAN, GSTIN or client names in URLs. URLs carry opaque IDs only.
- Every table: `created_at`, `created_by`, `updated_at`, `updated_by`. Soft delete (`deleted_at`) on business records.
- Money: `numeric(18,2)` in the database (integer paise inside calculation code, as Tally Direct already does). Currency column where multi-currency is possible.
- **Financial year** is a first-class dimension (`fy` like `2026-27`) on engagements, tasks, returns and imports.
- Sensitive columns (Aadhaar, bank account numbers, credentials) use application-level envelope encryption with keys in Key Vault, on top of storage encryption.
- Large, growing tables (`gl_entries`, `audit_log`, `time_entries`) are partitioned by month or FY once they pass a few million rows.

### Schemas and core entities

| Schema | Key entities |
|---|---|
| `identity` | users, roles, permissions, role_assignments, teams, team_members, ethical_walls, sessions |
| `crm` | client_groups, clients (entities), contacts, registrations (PAN, GSTIN, TAN, CIN, LLPIN, IEC), kyc_records, leads, proposals, engagement_letters, communications |
| `work` | engagements, engagement_types, engagement_team, task_templates, tasks, checklists, checklist_items, recurrence_rules, compliance_calendar, due_date_overrides, document_requests, request_items, notices |
| `audit` | audit_files, materiality, risks, programmes, procedures, working_papers, wp_references (cross-refs), samples, observations, review_notes, signoffs, udin_records, archive_records |
| `acctdata` | data_sources, imports, trial_balances, tb_lines, ledgers, account_mappings (to Schedule III / Ind AS / lead schedules), gl_entries, sync_cursors |
| `tax` | gst_returns, return_periods, gst_reconciliations, recon_lines, itr_filings, tds_returns, advance_tax, challans |
| `billing` | rate_cards, time_entries, wip_snapshots, invoices, invoice_lines, receipts, allocations, expenses, write_offs |
| `dms` | folders, documents, document_versions, tags, document_links, shares, retention_policies, legal_holds |
| `people` | employees, leave, attendance, appraisals, cpe_records, articleship_records, announcements |
| `quality` | independence_declarations, conflict_checks, audit_ceiling_counts, eqcr_reviews, dsc_register, dsc_movements |
| `integration` | connections, credential_refs (pointers to Key Vault, never the secret), sync_jobs, sync_logs, tally_imports (file fingerprint, as-at date, rows, acknowledgement) |
| `automation` | workflows, workflow_versions, triggers, runs, run_steps, approvals |
| `ai` | ai_requests (masked payload refs, model, prompt version), masking_reports, outputs, feedback |
| `platform` | audit_log (append-only, hash-chained), notifications, outbox_events, settings |

### Core relationships

```mermaid
erDiagram
  CLIENT_GROUP ||--o{ CLIENT : contains
  CLIENT ||--o{ REGISTRATION : has
  CLIENT ||--o{ CONTACT : has
  CLIENT ||--o{ ENGAGEMENT : has
  ENGAGEMENT ||--o{ ENGAGEMENT_TEAM : staffed_by
  USER ||--o{ ENGAGEMENT_TEAM : member_of
  ENGAGEMENT ||--o{ TASK : contains
  ENGAGEMENT ||--o{ DOCUMENT : holds
  ENGAGEMENT ||--o{ TIME_ENTRY : records
  ENGAGEMENT ||--o{ INVOICE : billed_by
  ENGAGEMENT ||--o| AUDIT_FILE : "is (if audit)"
  AUDIT_FILE ||--o{ WORKING_PAPER : contains
  WORKING_PAPER ||--o{ REVIEW_NOTE : receives
  WORKING_PAPER }o--o{ DOCUMENT : evidenced_by
  CLIENT ||--o{ TRIAL_BALANCE : imports
  TRIAL_BALANCE ||--o{ TB_LINE : has
  TB_LINE }o--|| ACCOUNT_MAPPING : mapped_by
  INVOICE ||--o{ RECEIPT_ALLOCATION : settled_by
```

### Row-level security (illustration)

Every scoped table carries `client_id` (and `engagement_id` where relevant). The API sets the user's identity on each database transaction, and policies do the rest:

```sql
-- Illustration only: staff see an engagement's rows if they are on its team
-- or hold a department/firm-wide grant, and no ethical wall blocks them.
CREATE POLICY engagement_scope ON work.tasks
  USING (
    firmos.can_access_engagement(current_setting('firmos.user_id')::uuid, engagement_id)
  );
```

`can_access_engagement` checks team membership, department grants and ethical walls in one place, and is covered by automated tests.

### Audit log

Append-only, written in the same transaction as the change. Each row stores who, what, when, from where, before/after (with sensitive fields redacted) and a hash of the previous row, so tampering is detectable. Partners and admins can view it; nobody can edit it.

---

## 3.6 API architecture

- **REST + JSON**, versioned (`/api/v1`), described by OpenAPI. The TypeScript client in `packages/api-client` is generated from it, so frontend and backend never drift.
- **Cursor pagination**, server-side filtering and sorting, field selection for large tables.
- **Idempotency keys** on every create or post operation (essential for retries and for anything that reaches Tally or a portal).
- **Transactional outbox** for events: the event row is written in the same transaction as the business change, and a relay publishes it. No lost or phantom events.
- **Outbound webhooks** (later) for third parties, signed with HMAC.
- **Rate limits** per user and per service account.
- **Errors** in a standard problem+json format with a reference ID; never stack traces or client data.
- **Long work** (imports, report generation, AI) is a job: `POST` returns a job ID, the UI follows progress over server-sent events.

---

## 3.7 Automation engine

### Model

```mermaid
flowchart LR
  T[Trigger<br/>event · schedule · manual · webhook] --> C{Conditions<br/>JSON rules on the record}
  C -->|match| S1[Step 1: action]
  S1 --> S2[Step 2: approval<br/>human task]
  S2 -->|approved| S3[Step 3: action]
  S2 -->|rejected| X[Stop + notify]
  S3 --> D[Done · run history]
  S1 -. failure .-> RT[Retry with backoff<br/>→ dead-letter + alert]
```

| Concept | Design |
|---|---|
| **Triggers** | Domain events (`engagement.approved`), schedules (cron with the firm's holiday calendar), manual ("run now"), inbound webhooks |
| **Conditions** | JSON-logic expressions over the triggering record (department, client type, amount thresholds), editable in a rule builder |
| **Actions** | A registry of typed, permission-checked actions: create tasks from template, send document request, send reminder, escalate, import TB, run a tool, generate a report draft, post a comment. Each action declares whether it is **regulated**. |
| **Approvals** | A step that creates a human task in the Approvals Inbox and pauses the run until a person decides |
| **Execution** | Runs and steps persisted in Postgres; steps executed by Celery workers; each step has an idempotency key so a retry never duplicates its effect |
| **Retries** | Exponential backoff with limits per action type; then dead-letter with an alert to the workflow owner |
| **History** | Every run is visible: trigger, inputs, each step's result, duration, errors, who approved |
| **Permissions** | A workflow runs with the permissions of a named owner or service account, never more than its creator holds. Changes to workflows are versioned and audited. |
| **Regulated guard** | The engine **refuses to publish** a workflow in which a regulated action (issue report, file return, issue certificate, send a notice reply) is not preceded by an approval step by a role with signing authority. This is enforced in code, not by convention. |

### Example workflow definition

```yaml
name: Monthly GST data request
trigger: { schedule: "0 9 1 * *" }              # 09:00 on the 1st of every month
conditions: { "==": [{ var: "client.gst.filing_frequency" }, "monthly"] }
steps:
  - action: work.create_tasks_from_template
    with: { template: gst-monthly, period: "{{ previous_month }}" }
  - action: dms.send_document_request
    with: { request_list: gst-monthly-data, due_in_days: 5 }
  - action: notify.reminder
    when: { request_overdue_days: 2 }
  - action: notify.escalate
    when: { request_overdue_days: 4 }
    with: { to: engagement.manager }
```

---

## 3.8 Security architecture

| Area | Controls |
|---|---|
| **Identity** | Entra ID SSO for staff, MFA enforced; External ID for clients with MFA (authenticator app or email OTP); session timeout and idle timeout; device sign-out on role change or leaving; break-glass admin accounts with alerts |
| **Authorisation** | Four-layer model (role, scope, classification, ethical walls) in the service layer, mirrored in PostgreSQL RLS. Automated permission tests for every role against every endpoint. |
| **Data protection** | TLS 1.2+ everywhere; encryption at rest on database, storage and backups; envelope encryption for the most sensitive fields; signed, short-lived download URLs; immutable storage for archived engagement files |
| **Application security** | OWASP ASVS Level 2 as the checklist; CSRF protection on cookie sessions; strict Content Security Policy; input validation by schema; parameterised queries only (ORM); file uploads scanned for malware and type-checked; no client data in URLs, logs or error messages |
| **Secrets** | Key Vault only; workloads authenticate with managed identities; GitHub Actions deploys through OIDC federation, so there are no cloud passwords in GitHub; secret scanning with push protection on the repository |
| **Integrations** | Credentials per connection in Key Vault, referenced by ID; least-privilege scopes; Tally exports are uploaded files, checked for type, size, malware and duplicates like any upload |
| **AI** | Only through the AI gateway, with masking, per-client AI policy, and logging of masked payloads only (see [AI & masking](05-ai-and-data-masking.md)) |
| **Monitoring** | Alerts on failed logins, permission-denied spikes, mass downloads, break-glass use, unusual export volume |
| **Backups and DR** | PostgreSQL point-in-time restore (up to 35 days) plus geo-redundant backups to a second India region; storage versioning and soft delete; **target RPO 15 minutes, RTO 4 hours**; restore drill every quarter |
| **Assurance** | Third-party VAPT before go-live and annually; dependency and container scanning in CI; documented incident response and breach-notification procedure (DPDP) |

---

## 3.9 Observability

- OpenTelemetry traces across web → API → worker → integration, with a request ID shown to the user on any error.
- Structured JSON logs with **redaction middleware** (PAN, GSTIN, Aadhaar, emails, phone numbers and amounts removed before logs leave the process).
- Dashboards: API latency and errors, job queue depth, sync health per connector, file imports refused or acknowledged, AI usage and cost.
- Uptime checks on the public endpoints; alerts to email and Teams.

---

## 3.10 Capacity planning (100–500 users)

| Dimension | Estimate at 500 users | Sizing consequence |
|---|---|---|
| Concurrent users at peak | 100–150 | 2–4 API replicas of 1 vCPU / 2 GB each |
| API requests | ~20–50 per second at peak | Well within one Postgres instance |
| Database size | 20–100 GB in year 3 (GL lines dominate) | 2–4 vCore Postgres, 128–256 GB storage |
| Documents | 1–5 TB over 3–5 years | Blob storage with lifecycle tiering (cool tier after 12 months, archive after the retention review) |
| Background jobs | Peaks in tax season (imports, reports) | Workers scale on queue length |

This load does **not** need Kubernetes, microservices, Kafka or a separate search cluster. Revisit only if the platform is ever offered to other firms.
