# Pre-Auth Intake → Claim: Hospital Portal + Central Ops Plan

**Written:** 2026-11-27 · **Demo target:** feature-complete by 2026-12-11, buffer to 2026-12-18 (assumed from "2–3 weeks"; adjust if the date is fixed)

**Decisions this plan is built on (taken 2026-11-27):**

1. **Our central ops team processes the claim.** Hospital staff only upload the pre-auth form and documents and answer requests. Our team, working across many hospitals, builds, submits, chases and closes.
2. **AI extraction is real in the demo** — an uploaded form is actually read by a model, not scripted.
3. Pragmatic-MVP sequencing still applies (see memory `build-approach-pragmatic-mvp`): working flow on real data first, Keycloak / hash-chain / NHCX hardening after.

---

## 1. What changes versus the current plan

`ARCHITECTURE.md`, `PHASE-0-1-BUILD.md` and the Foundation Document all assume **the hospital's own insurance desk** operates the software. Decision 1 changes the operating model, and four things follow from it:

| Area | Current docs | With central ops |
|---|---|---|
| Who works a case | Hospital insurance executive, one facility | Our ops executive, many hospitals in one queue |
| Hospital's surface | The full Desk Console (P1) | A thin **Hospital Portal**: upload, track, respond. Nothing else |
| Tenancy | A user acts inside one facility | Ops users read across facilities; every write lands in the *case's* facility |
| Positioning | "Software licensed to hospitals" (Foundation §4.5) | Software **plus** a managed desk. Closer to ClaimBuddy's model, but with AI doing the typing instead of placed staff |

What does **not** change: one Insurance Case as the aggregate, the state machine, the audit/event/outbox spine, RLS as backstop, money as `Decimal`, the adapter port with `ManualAdapter` first, "AI suggests, a human decides".

The existing Desk Console code (`frontend/src/app/(desk)`) becomes the **Ops Console** — same screens, cross-hospital queue. It is not thrown away.

### 1.1 Things to settle outside the code (not blockers for the demo, blockers for a pilot)

- **Regulatory wording.** We act *for the hospital*, on its written authorisation. We never adjudicate, never contract with an insurer, never touch insurer funds. That keeps us outside the IRDAI TPA definition (Foundation §4.5), but a managed service makes the line thinner than pure software did. Get counsel to review the hospital agreement and an authorisation letter template before the first pilot.
- **Payer portal credentials belong to the hospital.** Our staff logging into a TPA portal with a hospital's login needs explicit authorisation, a credential vault, and per-person attribution of every use.
- **DPDP.** Central ops means our employees see patient data from many hospitals. We are a data processor on each hospital's instruction; access must be limited to hospitals an executive is assigned to, and every view audited.
- **Patient data going to an external model.** Real extraction sends form images to a model provider. The demo must use synthetic or de-identified forms. Production needs a data-processing agreement and an India-region deployment decision. This is an ADR.

---

## 2. Where the code actually is today

Verified against the repo on 2026-11-27. Two status warnings in `CLAUDE.md` are out of date and should be corrected:

- `AuthGuard` is **no longer a bypass** — it verifies a JWT and resolves permissions from the database (`backend/src/common/guards/auth.guard.ts`).
- `docker-compose.yml` now boots Postgres as `postgres`, not `insurance_os_app`, so the app role is no longer a superuser. RLS enforcement itself still needs a test that proves it.

| Piece | State |
|---|---|
| Cases: create, list, transition, timeline, work queue | Working |
| Auth: login, JWT, DB-backed roles/permissions, user management | Working (self-issued JWT, no Keycloak) |
| Eligibility: manual record | Working, basic |
| Pre-auth: submit line items | Working but thin — see gaps below |
| Documents module | Empty. `ObjectStorageService` returns fake URLs; nothing is uploaded anywhere |
| AI service | Two stub endpoints returning hard-coded confidence |
| Pre-auth response, queries, enhancement, discharge, claims, SLA, notifications, workflow, integrations, rules | Module stubs only |
| Schema | All ~90 models exist, including `Document`, `DocumentVersion`, `PreAuthResponse`, `PayerQuery`, `SlaClock`, `Task`, `AiInvocation` |

**Gaps in the existing pre-auth slice that this plan fixes:**

- `preauth.service.ts:46` generates the reference number with `Math.random()` — collisions are possible and it is not gap-free.
- No `audit.append` on submit, no SLA clock started, `documentIds` accepted and dropped.
- Case transition runs in a second transaction after the pre-auth insert; a failure between them leaves a submitted pre-auth on a case still in `REGISTERED`.
- No way to record the payer's response, so `PREAUTH_APPROVED` is unreachable from the UI.
- `PreAuthComposer.tsx` sums money with `parseFloat` and `toFixed` — breaks the money rule.
- Completeness check only verifies that items sum to the total.
- `PreAuthorization` has no place for the clinical content of the form (complaints, findings, proposed treatment, cost break-up).

---

## 3. The flow, end to end

```
HOSPITAL PORTAL                         OPS CONSOLE (us)                           PAYER
───────────────                         ────────────────                           ─────
1 New request: patient name, payer,
  drop files (form, card, ID, notes)
        │  case exists from this second, tracking no. shown
        ▼
2 Files → storage → scan → hash ─────▶ 3 AI: classify each file, extract fields,
                                          cross-check documents against each other
                                        4 Intake queue: case appears with a clock
                                        5 Review: document left, fields right,
                                          low-confidence fields first, click = source
                                        6 Confirm → patient, admission, diagnosis,
                                          pre-auth draft created in one transaction
7 "We need 1 more document" ◀────────── 7 Completeness against payer rules;
  task + notification, clock on hospital   missing item → request to hospital
        │ upload
        ▼
                                        8 Packet builder: filled form + attachments
                                          in the payer's order ──────────────────▶ 9 Submit (portal/email)
                                          record ack ref + proof; 1-hour clock starts
                                       10 Record response; upload approval letter ◀─ Approve / query / reject
                                          → AI reads approved amount, deductions
11 Status + approved amount +           11 Variance attribution, patient liability
   patient liability estimate, live        estimate
        ⋮                                       ⋮
12 Upload interim bill ───────────────▶ 13 Gap vs approval → enhancement draft
14 Upload final bill + discharge       15 Discharge authorisation, 3-hour clock
   summary ───────────────────────────▶ 16 Claim assembled from the case, QC, submit
17 Sees settlement status              18 Payment recorded, short-payment flagged
```

### 3.1 Key design choice: the upload **is** the case

A hospital upload creates an `InsuranceCase` immediately, in a new state `INTAKE_RECEIVED`, rather than a separate "intake" record that is later converted.

- The hospital gets a tracking number in the first second.
- Documents attach to `caseId` (the column already exists) and the timeline starts at upload — the "time from upload to submission" metric falls out of case events for free.
- No second aggregate, no conversion step, no new module coupling. This keeps the "one case" principle.

Cost: `InsuranceCase` requires a patient and a payer. So the hospital form asks for exactly two things besides files — **patient name** and **payer** (picked from a list; the coordinator is holding the insurance card). A provisional `Patient` row is created and corrected at review. State machine gains `INTAKE_RECEIVED → REGISTERED` and `INTAKE_RECEIVED → CANCELLED`. This is a state-machine change and wants a short ADR.

---

## 4. Hospital Portal

New route group `frontend/src/app/(hospital)/hospital/`, new role `HOSPITAL_COORDINATOR`. Built for a phone at the admission desk as much as a desktop.

| Screen | What it does |
|---|---|
| **New request** | Patient name, payer, planned/emergency. Drop zone or camera capture for multiple files. Per-file progress. Submit is enabled as soon as one file is in — do not make them wait for anything |
| **My requests** | List with a plain status per case: *Received · Being prepared · Sent to insurer · Approved ₹X · Action needed*. Counts at the top, "Action needed" first |
| **Request detail** | Status timeline in plain language, documents uploaded, approved amount and patient-liability **estimate** (always labelled an estimate, with its basis), and the open requests from us |
| **Action needed** | Each request from ops is one card: what is needed, why, by when, with an upload button on the card. Uploading closes it |
| **Later stages** | Same detail page gains "Upload interim bill" and "Upload final bill + discharge summary" when the case reaches those stages |

### 4.1 The three things a hospital uploads

The portal has one "New" button with three choices. All three land in the same ops queue and all three produce or attach to an Insurance Case.

| Upload | When | Hospital gives | We produce |
|---|---|---|---|
| **Pre-auth request** | At or before admission (cashless) | Pre-auth form, insurance card, ID, clinical notes, estimate | Case in `INTAKE_RECEIVED` → reviewed pre-auth → submission |
| **Claim** | At discharge, or any time after — including cases we never saw a pre-auth for | Final bill with break-up, discharge summary, investigation reports, implant invoices and stickers, pharmacy bills, the payer's authorisation letter if one exists | Attaches to the existing case if there is one; otherwise creates a case directly at the claim stage. Bill lines extracted, claim assembled, QC, submission |
| **Patient data** | Any time | One patient (name, UHID, phone, policy details, card photo) **or** a spreadsheet of admitted insured patients | Patient and policy records ready before any request is raised, so the later pre-auth needs only the form |

Notes:

- **Claim without a prior pre-auth** is a first-class path, not an exception: reimbursement claims, cashless cases the hospital handled itself before onboarding, and backlog claims handed over on day one. The state machine needs an entry edge for it (`INTAKE_RECEIVED → DISCHARGED` after review, carrying the existing approval if any).
- **Backlog handover.** A newly onboarded hospital will hand over a pile of pending claims. Bulk claim upload (many folders, one case each) matters for onboarding even though it is not in the demo.
- **Patient spreadsheet import** runs as a background job with a per-row error report and remembered column mapping per hospital, as `PHASE-0-1-BUILD.md` P1-07 already specifies.

Rules for this portal:

- The hospital never sees ops-internal notes, AI confidence, or other hospitals.
- The hospital never types a field that a document contains.
- Every status the hospital sees is derived from case state, not maintained separately.

**After the demo:** WhatsApp intake (send photos to a number, case is created), SMS/WhatsApp notifications for "action needed", HIS import so even the upload disappears.

---

## 5. Document pipeline

Module `backend/src/modules/documents/` built out in the four-layer shape. Follows `ARCHITECTURE.md` §9.

1. `POST /v1/documents/presign` → real presigned PUT to MinIO/S3 (replace the stub in `ObjectStorageService` with the AWS SDK already in `package.json`). Key layout `{facilityId}/{caseId}/{documentId}/v{n}/{sha256}.{ext}`.
2. Browser uploads directly to storage.
3. `POST /v1/documents/:id/complete` → outbox event → `documents` queue.
4. Processor: **scan → hash → classify → extract → cross-check**, each step a case event so the hospital and ops both see progress.

Specifics:

- **Virus scan.** ClamAV has no arm64 image on the dev Mac (memory `local-infra-clamav-arm64`). Put scanning behind a `Scanner` port with a `ClamAvScanner` and a `DevNoopScanner`. The API refuses to boot with the no-op scanner when `NODE_ENV=production`. The demo runs on the no-op; say so if asked.
- **New `DocumentType` values:** `PREAUTH_FORM`, `AUTHORISATION_LETTER`, `QUERY_LETTER`, `INTERIM_BILL`, `SETTLEMENT_LETTER`.
- **Image handling:** phone photos get orientation fix and downscale before the model sees them; multi-photo uploads of one form are grouped into one document.
- **Dedup:** same SHA-256 on the same case is rejected with a clear message instead of creating a second copy.
- **Serving:** `GET /v1/documents/:id/versions/:v/url` checks permission, writes a `VIEW` audit entry, returns a 60-second presigned URL. Never a public URL.

---

## 6. AI extraction

Lives in `ai-service/`. Backend calls it; the browser never does. All model access goes through one gateway module so application code names a *task* ("extract_preauth_form"), not a provider. Default to current Claude models (a fast one for classification, a stronger one for extraction), set in config.

### 6.1 Steps

| Step | Input | Output |
|---|---|---|
| **Classify** | One file | Document type + confidence |
| **Extract** | File + the schema for its type | Fields, each with value, confidence, page, and the source text it was read from |
| **Cross-check** | All extractions on the case | Mismatches: name on card vs form vs ID, policy number, dates, age vs date of birth |
| **Code** | Diagnosis and procedure text | Suggested ICD-10 codes with alternatives |
| **Assess** | Draft pre-auth + payer rules + tariff | Missing items, estimate outside tariff/package, likely payer queries |

### 6.2 What is extracted from the pre-auth form

The standard cashless request form (IRDAI Part C) has four blocks; the extraction schema mirrors it:

- **Patient / insured:** name, gender, age, date of birth, contact, insured card ID, policy number, employee ID, other health cover, family physician.
- **Treating doctor:** doctor name and registration number, presenting complaints, clinical findings, duration of ailment, date of first consultation, past history, provisional diagnosis, proposed line of treatment (medical / surgical / intensive care / investigation), surgery name, injury or accident details (cause, date, FIR), maternity details.
- **Admission and cost:** date and time, emergency or planned, chronic conditions checklist, expected days of stay, ICU days, room type, per-day room rent, investigation cost, ICU charges, OT charges, professional fees, medicines / consumables / implants, other expenses, package charges, total.
- **Declarations:** patient signature present, doctor signature present, hospital seal present — yes/no detection only.

Other documents: insurance card (payer, policy no., member ID, validity, sum insured), ID proof (name, DOB, ID number masked), clinical notes and reports (diagnosis support), estimate (cost lines).

### 6.3 Rules that make it trustworthy

- **Every field carries provenance.** For the demo: page number plus the exact source text, highlighted on the page by matching against the OCR text layer. True bounding boxes for handwriting come later via a dedicated OCR pass.
- **Confidence is calibrated, not decorative.** Handwritten doctor sections will be lower-confidence; the review screen sorts by confidence so the human looks there first. Never show a made-up 0.95 (the current stub does).
- **Nothing extracted becomes case data until a human confirms it.** Confirmation is the write.
- **Every call is logged** as an `AiInvocation` with model, version, latency, and what the reviewer did with each field (accepted / corrected / rejected). That table is the accuracy dataset and the DPDP artefact.
- **If the AI service is down, the flow still completes** — the review screen opens with empty fields and the document beside it.
- **Money fields** are parsed into decimal strings and re-validated: the cost lines must sum to the stated total or the mismatch is flagged.

### 6.4 Storage of extracted fields

Add an `ExtractedField` table (`documentVersionId`, `key`, `value`, `confidence`, `page`, `sourceText`, `reviewState`, `reviewedValue`, `reviewedById`) rather than only the `Document.extractedJson` blob. We will filter and aggregate on review state and confidence per field per payer — that is exactly what the "no JSONB for anything filtered or summed" rule is about.

---

## 7. Ops Console

Roles `OPS_EXECUTIVE` and `OPS_LEAD`. Route group: reuse `(desk)` (rename later if wanted), plus the manager board for the lead.

### 7.1 Cross-hospital access

Today `IdentityService.resolveAuthContext` picks **one** facility and computes permissions for it; RLS already receives the full `facilityIds` list. Needed:

- **Reads** across all assigned facilities work through RLS as it is — the queue query simply does not filter.
- **Writes** must use the facility of the case being acted on, not `ctx.facilityId`. Add one helper used by every service: load the case, confirm its facility is in `ctx.facilityIds`, and act in that facility. Permissions are evaluated for that facility.
- Every audit entry for an ops action records that the actor is ops staff acting for the hospital.
- **Demo:** seed ops users with a role scope on each demo facility.
- **After demo:** an `OpsEngagement` (hospital has contracted us, from/to dates) and per-executive hospital assignment, so access is engagement ∩ assignment. This is the DPDP least-privilege control.

### 7.2 Screens

| Screen | What it does |
|---|---|
| **Intake queue** | All new uploads across hospitals, ranked server-side by clock × amount. Columns: hospital, patient, payer, age of request, extraction status, clock. "Take next" assigns the top case — no cherry-picking |
| **Review workspace** | The most important screen. Left: document viewer with page thumbnails. Right: extracted fields grouped by form block, lowest confidence first. Clicking a field scrolls to and highlights its source. Tab/Enter to accept, type to correct. Mismatch banners from the cross-check. "Confirm" creates the patient, admission, diagnosis, procedure and pre-auth draft in one transaction |
| **Pre-auth workspace** | Pre-filled draft, completeness checklist (blocking / advisory), cost lines against tariff, likely-query warnings, "Request from hospital" button on each missing item |
| **Packet builder** | Produces the payer-ready submission: the filled request form as PDF plus attachments in the order that payer expects, compressed under the portal's size limit. One download, or one templated email |
| **Record submission** | Channel, time, acknowledgement reference, screenshot. This starts the payer's clock |
| **Record response** | Decision, approved amount, payer reference. Upload the authorisation letter → AI reads amount, deductions, conditions, validity → ops confirms |
| **Query workspace** | Query logged with category and deadline. AI drafts a response with citations to case documents. Document requests route to the hospital as "Action needed". Clinical responses need a named clinician before sending |
| **Lead board** | Every running clock across hospitals — healthy / warning / breached — with money and owner. Cases per executive, median intake-to-submission time today |

### 7.3 Onboarding a hospital

We onboard many hospitals, so onboarding is a product surface, not a database script. It lives in our admin console (`(admin)`, role `PLATFORM_ADMIN` — ours, distinct from a hospital's `GROUP_ADMIN`).

| Step | What is captured | Why it matters |
|---|---|---|
| 1. Hospital record | Group → hospital → facility, address, registration numbers, ROHINI ID, HFR ID if any | Payers identify the hospital by ROHINI ID on every submission |
| 2. Engagement | Start date, scope (pre-auth only / full claims / backlog too), signed authorisation letter uploaded | The legal basis for us acting for them; drives what ops may do |
| 3. Payers and empanelment | Which insurers and TPAs the hospital is empanelled with, per-payer hospital code, submission channel, escalation contacts | Decides which payers appear in the hospital's dropdown and where we submit |
| 4. Tariffs and packages | Contracted rates per payer, uploaded as a spreadsheet | Needed to check estimates and bills before the payer does |
| 5. Portal access | Hospital's payer-portal logins, stored in a secrets vault, never in the database in clear | Each use attributed to a named ops executive |
| 6. Hospital users | Coordinators invited by email/phone, scoped to their facility | Who can upload and see status |
| 7. Ops assignment | Which of our executives and which lead cover this hospital | Routing in the queue and the access boundary |
| 8. Go-live check | A checklist that turns green: at least one payer, one coordinator, one assigned executive, authorisation on file | A hospital cannot upload until it is green |

For the demo: steps 1, 3, 6, 7 as a working wizard; three hospitals pre-seeded; onboarding a fourth live takes about a minute and it then appears in the ops queue filter. Steps 4 and 5 are shown as screens but tariffs are seeded and the vault is deferred.

### 7.4 Processing the claim on our side

The claim is where the money is, and where the settlement clock (20–46 days industry-wide) runs.

| Stage | What ops does | What the system does |
|---|---|---|
| **Claim intake** | Opens the upload from the queue | Classifies each file; extracts bill lines (description, quantity, rate, amount), discharge summary (final diagnosis, procedure, dates, condition at discharge), implant details |
| **Bill check** | Reviews flagged lines | Marks each line payable / non-payable / patient-borne against the payer's non-payable list; flags rates above tariff and package components billed separately; totals must reconcile to the bill's stated total |
| **Claim assembly** | Confirms | Pulls together everything already on the case: pre-auth and approvals, enhancements, bill, discharge summary, reports, implant documents. Nothing is re-entered |
| **QC before submission** | Fixes failures, overrides warnings with a typed reason | Completeness per payer rules; consistency (bill vs approval, discharge summary vs procedure claimed, dates); missing items become requests to the hospital |
| **Submit** | Records submission with proof | Starts the claim clocks; packet built in the payer's order |
| **Queries** | Answers from the workspace | Drafts the reply with citations; routes document requests to the hospital |
| **Settlement** | Records settlement letter and bank credit (UTR) | Reads the settlement letter; compares approved vs claimed vs received; a short payment is flagged with the deduction reasons attributed |
| **Denial / short payment** | Decides to appeal or accept | Categorises the denial reason, drafts the appeal, tracks the appeal window |

The hospital sees one line per claim throughout: *Being prepared · Sent · Query — action needed · Approved ₹X · Paid ₹Y on date · Short by ₹Z, we are following up*.

### 7.5 Backend work behind those screens

| Module | Build |
|---|---|
| `cases` | `INTAKE_RECEIVED` state; intake endpoint; confirm-review use case; "act in case's facility" helper |
| `documents` | Section 5 |
| `preauth` | Draft → validate → submit lifecycle using the existing `SubmissionState`; clinical and cost-break-up fields; `PreAuthDocument` links with version hash; gap-free reference number; audit entry; single transaction with the case transition; response recording; variance and liability |
| `rules` | Minimal first version: document requirements per payer × admission type × amount band, as data. Seed for the demo payers. Blocking vs advisory with recorded override |
| `integrations` | `PayerAdapter` port + `ManualAdapter` only |
| `sla` | Start/stop clocks, warn/escalate/breach via delayed BullMQ jobs with deterministic ids. Three clock owners — see section 8 |
| `workflow` | Tasks for "request from hospital"; server-ranked queue |
| `queries` | Capture, draft, respond, close on payer acknowledgement |
| `notifications` | In-app only for the demo |
| `audit` | `audit.append(tx, …)` on every write above. Hash chaining stays deferred, but the append call sites go in now so chaining is a change in one place later |

Every mutating use case writes case event + audit + outbox in one transaction, per the spine rule.

---

## 8. Speed: how claims get done fast

The case is always waiting on exactly one of three parties. Make that explicit and put a clock on each.

| Clock | Starts | Stops | Target |
|---|---|---|---|
| **Ours — intake** | Hospital submits upload | We submit to payer (or raise a request to hospital) | 15 min median |
| **Hospital's** | We request a document | Hospital uploads it | 20 min, with reminders |
| **Payer's — pre-auth** | Our recorded submission | Payer decision | 60 min (IRDAI) — warn at 45, escalate at 55 |
| **Payer's — discharge** | Discharge request submitted | Final authorisation | 3 h (IRDAI) — warn at 2 h, escalate at 2 h 40 |
| **Ours — claim** | Discharge | Claim submitted | Same day |

Our clock pauses while the hospital's runs, so the lead board shows honestly who is holding the case.

**What actually removes time, in order of impact:**

1. **No retyping.** Extraction + review replaces 10–15 minutes of form entry with about 2 minutes of confirming.
2. **First-time-right.** A query costs hours; a missing document found before submission costs minutes. Payer-specific requirement rules and the cross-document check exist to prevent the query, not to answer it faster.
3. **Start before the upload finishes.** Classification and extraction run per file as each lands; the review screen fills in progressively.
4. **One-click request to the hospital.** A missing item becomes a card on the hospital's screen with a deadline, not a phone call.
5. **Packet builder.** Assembling and ordering attachments for a payer portal by hand is the slowest manual step after typing.
6. **The claim is assembled from day one.** Every document and approval is already on the case. At discharge the claim needs the final bill and discharge summary and nothing else. Readiness is checked the day before expected discharge, not at the counter.
7. **Enhancement raised when the bill crosses the approval,** not discovered at discharge. Interim bill upload triggers the gap check.
8. **Escalation is automatic and recorded.** At 45 minutes the executive is told; at 55 the lead is; the call to the payer is logged as evidence.
9. **Every query and deduction becomes a rule.** When a payer queries for a document, that requirement is proposed as a rule for that payer and procedure. Across many hospitals this compounds — it is the advantage a central team has that a single hospital's desk never will.

**Numbers to put on the lead board and in the demo:** median upload-to-submission time, first-pass approval rate, query rate per payer, cases per executive per day, field-level extraction accuracy (accepted without correction).

---

## 9. Data model changes

One migration, additive except for the enum values.

- `CaseState`: add `INTAKE_RECEIVED`.
- `DocumentType`: add `PREAUTH_FORM`, `AUTHORISATION_LETTER`, `QUERY_LETTER`, `INTERIM_BILL`, `SETTLEMENT_LETTER`.
- `SlaKind`: add `OPS_INTAKE`, `HOSPITAL_RESPONSE` (or use `INTERNAL` with `source` — separate kinds are clearer on the board).
- `InsuranceCase`: `intakeSource` (portal / WhatsApp / HIS), `intakeById`.
- `PreAuthorization`: clinical block (complaints, findings, ailment duration, first consultation date, past history, line of treatment, accident and maternity flags) and cost break-up (room, ICU, OT, professional, investigations, medicines and implants, other, package) as `Decimal(14,2)` columns; expected stay and ICU days.
- New `ExtractedField` (section 6.4), with RLS policy and `facilityId`.
- State machine: `INTAKE_RECEIVED → DISCHARGED` for a claim uploaded with no prior pre-auth.
- `InsuranceCase.intakeKind` (pre-auth / claim), and on `Facility`: ROHINI ID, go-live status. New `OpsEngagement` (facility, scope, start/end, authorisation document) and `PayerEmpanelment` (facility, payer, hospital code at that payer) if `PayerContract` does not already cover it.
- Roles `HOSPITAL_COORDINATOR`, `OPS_EXECUTIVE`, `OPS_LEAD`, `PLATFORM_ADMIN`; permissions `hospital:onboard`, `claim:assemble`, `claim:submit`, `payment:record`, `intake:create`, `document:upload`, `document:read`, `extraction:review`, `preauth:draft`, `preauth:record_response`, `task:respond`, `query:*`, `sla:read`.
- Gap-free numbering for case and pre-auth reference numbers (per-facility counter row locked in the transaction), replacing `Math.random()`.
- Contracts in `packages/contracts/`: `intake.ts`, fuller `documents.ts`, `extraction.ts`, extended `preauth.ts`. `quantity` moves off `z.coerce.number()` to a decimal string.

Every new tenant table gets its RLS policy in `infra/sql/02_rls.sql` in the same change.

---

## 10. Build schedule

Assumes one developer plus Claude Code, demo-ready end of week 2, week 3 as buffer.

### Week 1 (30 Nov – 4 Dec) — a form goes in, a reviewed draft comes out

| Day | Deliverable |
|---|---|
| Mon | Migration (section 9). New roles and permissions seeded. Real MinIO presign, direct upload, complete, hash. Scanner port with dev no-op |
| Tue | Hospital Portal: new request, my requests, request detail. Intake endpoint creates the case in `INTAKE_RECEIVED` with event + audit + outbox |
| Wed | AI service: gateway, classify, pre-auth form extraction with provenance, insurance card extraction. `documents` processor wired to it. `AiInvocation` logging. Collect 8–10 synthetic sample forms, including handwritten ones |
| Thu | Ops intake queue (cross-facility). Review workspace: viewer, fields, click-to-source, accept/correct |
| Fri | Confirm-review transaction → patient, admission, diagnosis, pre-auth draft. Cross-document check. **End-of-week check: upload a form on a phone, see a reviewed draft in under 3 minutes** |

### Week 2 (7 – 11 Dec) — submission, clocks, response, the loop with the hospital

| Day | Deliverable |
|---|---|
| Mon | Pre-auth workspace, requirement rules for 3 demo payers, completeness with blocking/advisory. Fix the existing slice gaps (section 2) |
| Tue | "Request from hospital" → task → Action-needed card → upload closes it. In-app notifications. Hospital and ops clocks |
| Wed | Packet builder (filled form PDF + ordered attachments). ManualAdapter record-submission. Payer clock with warn/escalate jobs |
| Thu | Record response, authorisation-letter extraction, variance, patient-liability estimate. Hospital sees approval live. Query capture + AI-drafted reply |
| Fri | Lead board with clocks and the five numbers. Seed data for a believable demo day (30–40 cases across 3 hospitals in varied states). Full run-through |

### Week 3 (14 – 18 Dec) — the claim half, onboarding, polish

- **Claim upload from the hospital** (with or without a prior pre-auth) → bill-line and discharge-summary extraction → bill check → claim assembled → QC → recorded submission → recorded settlement with short-payment flag. This is now core demo scope, not an optional continuation.
- **Onboarding wizard** (section 7.3, steps 1, 3, 6, 7) and single-patient upload. Spreadsheet import of patients only if time allows.
- Interim bill upload → enhancement gap.
- Empty, loading and error states on every screen. Demo rehearsal twice on the actual demo network.
- Tests for the parts that must not break in front of an audience: state machine with the new state, confirm-review transaction, completeness rules, money parsing from extraction, cross-facility write helper.

### Cut order if time runs short

Drop from the bottom: patient spreadsheet import → enhancement gap → settlement and short-payment recording → query drafting → packet builder (show attachments list instead) → onboarding wizard (fall back to seeded hospitals) → lead board numbers (keep clocks). **Never cut:** pre-auth upload, claim upload, real extraction on both, review with click-to-source, hospital request loop, recorded submission with a running clock, recorded approval visible to the hospital, more than one hospital visible in the ops queue.

**Schedule risk, stated plainly:** with claims and onboarding in scope, three weeks has no real buffer left for one developer. If the demo date is nearer two weeks than three, the claim half should be shown at "upload → extracted bill → assembled claim" depth and stop there.

---

## 11. Demo script (about 8 minutes)

1. **Hospital, on a phone.** New request: type a name, pick the payer, photograph a filled pre-auth form and an insurance card. Submit. Tracking number appears. *Twenty seconds.*
2. **Ops console, on the big screen.** The case is already in the intake queue with a clock running. Open it: fields are filled; three are amber. Click the diagnosis — the page scrolls to the doctor's handwriting, highlighted. Correct one field. Banner: policy number on the card differs from the form by one digit. Fix. Confirm.
3. **Pre-auth workspace.** Checklist shows one blocking item: this payer requires the ECG report for this procedure. Click "Request from hospital".
4. **Back to the phone.** "Action needed" card. Upload the report. Card closes.
5. **Ops.** Checklist is green. Build packet, record submission. The payer's 60-minute clock starts.
6. **Record the approval.** Upload the authorisation letter; amount and deductions are read from it. Approved ₹1,85,000 against ₹2,10,000 requested; the ₹25,000 difference is attributed line by line; patient liability estimate shown.
7. **Phone.** Status: Approved ₹1,85,000, estimated patient share with its basis.
8. **Claim.** On the phone, same case: upload final bill and discharge summary. On the ops console the bill lines are already extracted; two are flagged non-payable, one is above tariff. Claim is assembled with the pre-auth and approval already attached — nothing re-entered. QC green, record submission.
9. **A second hospital.** Switch to a different hospital's coordinator, upload a claim with no prior pre-auth. It lands in the same ops queue under that hospital's name.
10. **Lead board.** All hospitals, all clocks, upload-to-submission time for the case just done, shown against the 15-minute target.
11. **Onboarding.** Add a new hospital in the wizard in about a minute; it appears in the queue filter.

**Honest framing for the demo:** the payer step is recorded by hand (`ManualAdapter`) — there is no live payer integration yet, and that is by design for a pilot. Virus scanning is stubbed locally. Forms are synthetic.

---

## 12. Deferred, with the trigger for each

| Deferred | Until |
|---|---|
| Keycloak / OIDC | Before a second hospital group logs in |
| Hash-chained audit and case events | Before the first real patient record |
| ClamAV in the pipeline | Before any environment that accepts real uploads |
| RLS enforcement test in CI | Before the first real patient record — cross-facility ops makes this more important, not less |
| Ops engagement + per-executive hospital assignment | Before the ops team is more than the founders |
| WhatsApp intake and notifications | First pilot feedback |
| Structured-email and portal-automation adapters | After 4 weeks of manual-adapter data shows which payers carry the volume |
| NHCX | HFR ID and ABDM M1 take months — start the paperwork now regardless |
| Bounding-box provenance for handwriting | When reviewers report that page-level highlights are not enough |
| Model evals in CI | As soon as there are 100 reviewed forms in `ExtractedField` |
| Four-eyes approval before submission | When an ops lead exists as a separate person |

---

## 13. Open decisions

1. **Exact demo date and audience** (hospital buyers, investors, or both) — changes whether the lead board or the hospital phone flow gets the polish.
2. **Which three payers to seed** with real requirement rules. Suggest the three with the most volume at the first target hospital.
3. **Model hosting for production** — direct API versus a cloud region in India; needs the DPDP view from counsel.
4. **Does the Foundation Document get revised** for the managed-service model before it is shown externally? Section 4.5 and the positioning table in 4.4 no longer match what is being built.
5. **Pricing basis** — per claim, percentage of recovered value, or subscription plus per claim. Not needed for the build, needed for the demo conversation.
