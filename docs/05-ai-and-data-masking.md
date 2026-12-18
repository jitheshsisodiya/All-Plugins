# 5. AI Features and Data Masking

> Part of the CA Firm OS blueprint. Index: [README](../README.md)

## 5.1 Principles

1. **Rules for arithmetic, AI for language.** Deterministic code does reconciliations, tie-outs, due dates, tax computations and sampling. AI reads documents, classifies, summarises, drafts and suggests.
2. **Nothing identifying leaves the platform unmasked.** Every AI call goes through one **AI Gateway** that removes document metadata, replaces client identifiers with tokens, sends only the masked text, and puts the real values back into the answer automatically.
3. **AI output is a draft.** It is labelled as AI-generated, traceable to its inputs, and needs a named reviewer before it becomes part of a working paper, a client email or a deliverable.
4. **Per-client AI policy.** Each client is set to *AI allowed (masked)*, *AI allowed for internal summaries only*, or *AI prohibited*. The gateway enforces it; a module cannot bypass it.

## 5.2 Where AI genuinely helps

| Feature | Approach | Value | Risk | Release |
|---|---|---|---|---|
| Document classification (invoice, bank statement, Form 16, notice, agreement…) and filing to the right request item | AI + rules on file names and senders | High: removes manual filing | Low | R4 |
| Invoice and bank statement extraction | Document AI / vision model → **validated by rules** (totals add up, GSTIN checksum, dates within period, running balance ties) | High | Medium: always validated | R4 |
| Ledger anomaly detection | **Rules first** (round amounts, weekend postings, unusual ledger pairings, sudden movements vs history, duplicates) → AI explains and ranks | High for audit | Low (AI only explains) | R4 |
| Drafting audit observations and management letter points | AI drafts from the procedure, exception and evidence; reviewer edits | High | Medium: reviewed | R4 |
| Summarising long documents (agreements, notices, board minutes) | AI with citations to page and paragraph | High | Low | R4 |
| Notice reading: extract section, demand, due date, issues raised | AI + rules | High | Medium: reviewed | R4 |
| Searching the firm's own templates, checklists and past positions | Retrieval over the Knowledge Hub (pgvector) with permission filtering | Medium–high | Low | R5 |
| Searching authorised working papers ("where did we test related-party transactions last year?") | Retrieval filtered by the user's access scope **before** search | Medium | Medium: must respect access | R5 |
| Reconciliation suggestions (GST 2B vs books, bank vs ledger) | **Deterministic matching first**; AI only proposes matches for the leftovers, with reasons | Medium | Low | R5 |
| Drafting client emails and document-request reminders | AI with firm tone templates | Medium | Low | R4 |
| Assistant for navigating the firm's data ("which GST returns are at risk this week?") | AI turns the question into **calls to the platform's own permission-checked APIs**, never direct database access | Medium | Low: it can only see what the user can | R5 |
| Financial statement analysis (ratios, trends, commentary) | Ratios computed by code; AI writes the commentary | Medium | Low | R5 |

## 5.3 The AI Gateway

```mermaid
sequenceDiagram
  autonumber
  participant M as Module (e.g. Audit)
  participant G as AI Gateway
  participant V as Token vault (encrypted, short-lived)
  participant L as LLM provider

  M->>G: Request {task, client_id, inputs, user_id}
  G->>G: Policy check (client AI policy, user permission, task allowed?)
  G->>G: 1. Strip file metadata
  G->>G: 2. Detect entities (dictionary + patterns + NER)
  G->>V: 3. Store token map for this request/conversation
  G->>G: 4. Replace entities with tokens
  G->>G: 5. Leak scan on the masked payload (fail closed)
  G->>L: Masked prompt only
  L-->>G: Answer containing tokens
  G->>V: Fetch token map
  G->>G: 6. Re-identify: tokens → real values
  G->>G: 7. Flag unknown or altered tokens
  G-->>M: Answer with real values + provenance + masking report
  G->>G: Log masked prompt/answer, model, prompt version, hashes (never real values)
```

## 5.4 Masking and automatic re-identification, in detail

### Step 1: Strip document metadata

Before any content is read, remove metadata that identifies people, machines or clients:

| File type | Removed |
|---|---|
| PDF | Document info (author, creator, producer, title, subject, keywords), XMP metadata, embedded file attachments, annotations' author names, JavaScript, form-field default values |
| Excel / Word / PowerPoint | Core and app properties (author, last modified by, company, manager), custom properties, comments and threaded-comment authors, tracked-changes authors, personal information in revision history, external link paths, printer settings, hidden sheets (content flagged for policy: excluded by default) |
| Images (scans, phone photos) | EXIF, including GPS location, device serial and owner name |
| Email files | Headers beyond date and subject, routing information, recipient lists |
| Everything | File names are replaced with a neutral name (`document-01.pdf`), because file names often contain the client's name or PAN |

### Step 2: Detect what must be masked (three layers, all run)

| Layer | What it catches | How |
|---|---|---|
| **A. Known-entity dictionary** (strongest layer) | The client's legal name and short names, group companies, directors and signatories, contact persons, the firm's own staff, addresses, bank names with account numbers, **party ledger names imported from Tally or Zoho** (customers and suppliers) | Built from the platform's own database for the client in the request. Matching is case- and spacing-insensitive, handles "Pvt Ltd / Private Limited / P. Ltd" variants and initials. This is the big advantage of masking inside the platform: it already knows who the client's people and parties are. |
| **B. Pattern detectors with validation** | PAN, GSTIN (with checksum), TAN, Aadhaar (with Verhoeff checksum), CIN, LLPIN, DIN, UDIN, IFSC, bank account numbers (in context), UPI IDs, card numbers (Luhn check), email addresses, phone numbers, PIN codes, IEC, vehicle numbers, URLs | Regular expressions plus checksum validation, so ordinary numbers are not masked by mistake |
| **C. Named-entity recognition** | Person, organisation and place names not in the dictionary (e.g. a new supplier in a scanned invoice) | An NER model (e.g. Microsoft Presidio with a spaCy model, tuned on Indian names and business suffixes) |

### Step 3: Decide per entity type (policy)

The AI policy (Admin Control Centre ▸ AI policy) sets, per entity type: **mask**, **generalise** (e.g. keep the state but mask the city), or **keep**. Defaults:

| Entity | Default |
|---|---|
| Client, group, director, contact, staff, party names | Mask |
| PAN, GSTIN, TAN, Aadhaar, CIN, DIN, UDIN, bank account, IFSC, UPI, card, email, phone | Mask |
| Street address, PIN code | Mask (state kept) |
| Amounts, dates, ledger *types* (e.g. "Sundry Creditors"), account heads | Keep, because the analysis needs them (see "Amounts" below) |
| Industry and business description | Keep, with a warning on clients flagged "highly identifiable" |

### Step 4: Replace with typed tokens

Each distinct real value gets a stable token **within the request or conversation**: the same value always maps to the same token, so the model can still reason ("ORG_001 owes ORG_003…").

```
Original:  Sharma Textiles Pvt Ltd (GSTIN 27AABCS1234F1Z5) paid ₹4,50,000 to
           Vardhman Yarns on 12-03-2026. Contact: Rahul Sharma, rahul@sharmatex.in
Masked:    «ORG_001» (GSTIN «GSTIN_001») paid ₹4,50,000 to «ORG_002» on
           12-03-2026. Contact: «PERSON_001», «EMAIL_001»
```

- Tokens are **typed** (`ORG`, `PERSON`, `PAN`, `GSTIN`, …) so the model knows what kind of thing it is.
- The delimiters `«…»` are rare in real text, which makes them easy to find again. The system prompt tells the model to copy tokens exactly and never invent new ones.
- Realistic fake names ("Acme Traders") read more naturally to a model, but are harder to reverse reliably and can collide with real names. Typed tokens are the default.

### Step 5: Leak scan, fail closed

Layers B and C run again **on the masked payload**. If anything that looks like an identifier remains, the request is **blocked** (not sent), the user sees "This content could not be safely masked", and an alert goes to the AI policy owner with the masking report (never the content). Being cautious and blocking is better than leaking.

### Step 6: Re-identify the answer automatically

- **Exact replacement** of every `«TYPE_NNN»` token with its real value from the token vault.
- **Tolerant matching** for variants a model sometimes produces (`ORG_001`, `[ORG_001]`, `«ORG_001»'s`, `«org_001»`).
- **Streaming responses:** the gateway holds back any partial token at the end of a chunk until it is complete, so the user never sees half a token or a half-replaced name.
- **Unknown tokens** (e.g. the model writes `«ORG_009»` when only `ORG_001`–`ORG_004` exist) are left visible, highlighted, and flagged in the masking report, so a reviewer can see that the model invented something.
- **Structured outputs** (JSON) are re-identified field by field, not by text search.

### Step 7: The token vault

- Per request: held in memory only and discarded after the response.
- Per conversation (AI Assistant chats): stored in Redis, **encrypted with a key from Key Vault**, with a time-to-live matching the conversation (e.g. 8 hours), and scoped to that user and client.
- Never written to logs or the database. The audit record keeps a hash of the map and the masking report (counts per entity type, layers that fired), so it can later be proven *that* masking happened without storing *what* was masked.

### Amounts: kept by default, optional scaling

Amounts usually are not personal data, and most analysis needs them exactly (materiality, tax rates, thresholds). For clients with extra sensitivity, a **scaling mode** multiplies every amount in a *structured* input by a secret per-request factor. Ratios, percentages, trends and rankings survive; the factor is divided back out of structured outputs. It is **off by default** and only offered for pattern and trend tasks, because absolute thresholds (tax slabs, materiality, statutory limits) stop being meaningful, and amounts written inside free text in the answer cannot be reliably rescaled.

### What masking does not do (be clear with partners)

- **Masking is pseudonymisation, not anonymisation.** A unique combination of facts (an unusual industry, a famous transaction, exact large amounts) can still point to a client. Under the DPDP Act, pseudonymised personal data is still personal data.
- **Detection is not perfect.** The dictionary and validated patterns are very reliable; NER on messy scans is not 100%. That is why there is the fail-closed leak scan, the per-client policy, and the "AI prohibited" setting.
- So masking is **combined with contractual and technical controls at the provider**: an enterprise agreement that excludes training on the firm's data, the shortest retention the provider and chosen model support (zero data retention where eligible), and a processing location acceptable to the firm.

### Illustrative interface

```python
# Illustration of the gateway's contract (not final code)
result = ai_gateway.run(
    task="draft_audit_observation",       # registered task with a versioned prompt
    client_id=client.id,                  # selects the dictionary and the client's AI policy
    user_id=user.id,                      # permission check + audit
    inputs={"procedure": wp.text, "exceptions": exceptions_table},
)
result.text            # real names restored
result.masking_report  # e.g. {"ORG": 4, "PERSON": 2, "GSTIN": 3, "blocked": False}
result.provenance      # model, prompt version, request id, input document versions
result.requires_review # always True for drafts
```

## 5.5 Model and provider

- The gateway is **provider-agnostic**: one interface, with an adapter per provider, so the provider can change without touching modules.
- A strong default for document understanding, drafting and analysis is Anthropic's Claude (current default model: Claude Opus 5.5, list price $4 input / $20 output per million tokens). It is available directly from Anthropic and through Microsoft Foundry, Amazon Bedrock and Google Cloud, which matters if the firm wants billing and data processing through its Azure tenant. Confirm current pricing, data-retention terms and processing locations with the provider when contracting.
- A cheaper, smaller model for high-volume classification is a cost decision for the firm to take after measuring quality on its own documents; the gateway supports routing by task.
- **Indicative AI cost** (at the default model's list price, ~₹88 per USD): one drafting call of ~5,000 input and ~1,000 output tokens costs about $0.04 (₹3.5). 25 staff making 5–20 such calls a working day is roughly ₹10,000–45,000 a month; classifying and extracting ~5,000 documents adds about ₹5,000–10,000. Reasoning tokens and long documents push this up; prompt caching and a cheaper model for bulk classification push it down. Measure during the pilot, then set a monthly budget cap and alerts in the gateway.

## 5.6 Traceability and professional review

Every AI result stores: task, prompt version, model, masked input and output references, input document versions, the masking report, who requested it, who reviewed it, and what they changed. In the UI, AI content carries an "AI draft" marker until a reviewer accepts it. Accepted drafts keep a link to their provenance, so a reviewer or peer reviewer can see how a working paper was produced.

## 5.7 Testing the masking

- A **golden test set** of synthetic Indian financial documents (invoices, bank statements, notices, agreements, ledgers, Excel workbooks with metadata) with labelled entities. No real client data.
- CI gates: **≥ 99.5% recall** on dictionary and validated-pattern entities, zero tolerance on PAN, Aadhaar and GSTIN misses, and measured recall for NER entities.
- **Round-trip property tests:** masking then re-identifying any text gives back the original exactly.
- **Metadata tests:** every supported file type, after stripping, contains no author, company, GPS or path fields.
- **Leak-scan tests:** deliberately planted identifiers must cause a block.
- A monthly sample of masked production payloads is reviewed by the AI policy owner (masked content only).
