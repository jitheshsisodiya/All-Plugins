# All-Plugins
All necessary Plugins - Audit

## CA Firm OS: platform blueprint

A single digital operating system for a Chartered Accountancy firm: management, audit, accounting, taxation, MIS, people, clients, documents, integrations and automation tools on one secure, well-designed platform.

**Status:** architecture and product blueprint (Phases 1–3) and a clickable front-end prototype with fictitious sample data (Phase 4). No backend or real integration yet. Full-scale development starts once the decisions in [§ 6.5](docs/06-hosting-costs-roadmap.md#65-decisions-needed-from-you-before-phase-4-and-5-start) are taken.

| # | Document | Covers |
|---|---|---|
| 1 | [Business understanding](docs/01-business-understanding.md) | How the firm runs, departmental structure, what was missing, module dependencies, essential vs optional |
| 2 | [Product blueprint](docs/02-product-blueprint.md) | Sitemap, navigation and layout, department dashboards, roles and permissions, key workflows, module interactions, UI/UX direction |
| 3 | [Architecture](docs/03-architecture.md) | Technology stack with reasons, system diagram, repository structure, database design, APIs, automation engine, security, capacity |
| 4 | [Integrations](docs/04-integrations.md) | Integration Hub, matrix for every system, Tally via uploaded exports (no installs), review of the existing Tally Direct connector, Zoho, SAP, Microsoft 365 |
| 5 | [AI and data masking](docs/05-ai-and-data-masking.md) | Where AI helps, the AI Gateway, metadata stripping, masking and automatic re-identification, traceability, testing |
| 6 | [Hosting, costs and roadmap](docs/06-hosting-costs-roadmap.md) | GitHub strategy, environments by stage, cost estimates, phased roadmap, open decisions |
| 7 | [Prototype](docs/07-prototype.md) | How to run the clickable prototype, what works and what is not real yet, roles, shortcuts, the AI masking demo |

### Running the prototype

Needs Node.js 20 or later. Run `npm install`, then `npm run dev`. Tests: `npm test`. Details in [docs/07-prototype.md](docs/07-prototype.md).

### Tally

Nothing is installed on staff or client computers (decided 18 Dec 2026). Tally data reaches the platform as reports exported from TallyPrime and uploaded on a client's **Tally data** tab; the prototype reads a Trial Balance exported as XML or Excel (.xlsx) in the browser ([Integrations § 4.3](docs/04-integrations.md#decided-upload-tallyprime-exports-install-nothing)). The readers have not yet been checked against real TallyPrime exports.

[`agents/tally-gateway/`](agents/tally-gateway/README.md) holds the firm's Tally Direct connector, a standalone tool the firm can run on its own Tally computers. It is not the platform's connector.

### Ground rules carried through every phase

- Automation and AI prepare drafts. Audit reports, certificates, tax filings and other regulated deliverables are released only by an authorised person.
- No integration is described as working until it has been built and tested against a real or sandbox account.
- No secrets in the repository; no client data in logs or URLs; data hosted in India.
- Nothing identifying is sent to an AI provider unmasked; answers are re-identified automatically inside the platform.
