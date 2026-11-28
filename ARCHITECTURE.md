# Hospital Insurance Operating System — Engineering Architecture

**Version** 1.1 · **Date** 24 August 2026, amended 9 September 2026 · **Status** Foundation — build from this
**Companion to** *Hospital Insurance Operating System — Foundation Document v1.0* (product, portals, modules, phases) · `docs/BACKEND-SCALING-PLAN.md` (measured capacity review — the 9 Sep amendments to §3.5, §4, §5.4, §6, §8 and §15 come from its §10 decisions, via the amended tasks in `PHASE-0-1-BUILD.md`)

---

## 0. How to use this document

The Foundation Document answers *what we are building and why*. This document answers *how it is built*. Where the two disagree, the Foundation Document wins on product questions and this one wins on engineering questions.

Read it in this order:

| If you are about to… | Read |
|---|---|
| Set up the repo for the first time | §1, §2, §16 |
| Write your first module | §3, §7 (the vertical slice), §14 |
| Touch the database | §4, §5 |
| Add anything that leaves the process (queue, S3, payer, AI) | §8–§12 |
| Build a screen | §13 |
| Ship to an environment | §15, §17, §18, §19 |
| Decide what to write next | §20 |

Two rules that override everything else in here:

1. **§7 is the reference implementation.** Every one of the 20 modules follows the same shape as `cases/`. If you are inventing a new shape, stop and either change §7 for everyone or use the existing shape.
2. **Nothing bypasses the case engine or the audit spine.** A write that does not emit an event and an audit entry is a bug, however convenient it was.

---

## 1. Stack — locked decisions

These are settled. Each row includes the reason, because in eight months someone will ask.

### 1.1 Frontend

| Choice | Version target | Why this |
|---|---|---|
| **Next.js** (App Router) | 15.x | Server components for the data-dense read screens, one framework for nine portals, route groups map cleanly onto portals |
| **TypeScript** | 5.6+, `strict: true` | Non-negotiable. `strict` on from commit one — turning it on later never happens |
| **Tailwind CSS** | 4.x | Utility-first suits dense operational UI; no CSS file grows unbounded |
| **shadcn/ui** | latest | Components are copied into the repo, not imported. We own and can restyle them; no vendor upgrade treadmill |
| **TanStack Query** | 5.x | Server state, cache invalidation, optimistic updates, background refetch. The SLA clocks and work queue depend on cheap polling |
| **Zod** | 3.x | One schema definition shared with the backend via `packages/contracts`. Runtime validation on both sides of the wire |

### 1.2 Backend

| Choice | Version target | Why this |
|---|---|---|
| **NestJS** | 11.x | Module boundaries and DI are enforced by the framework, which is what keeps a 20-module domain from turning into a ball of mud |
| **TypeScript** | 5.6+, `strict: true` | Same language across the wire; contracts are literally shared code |
| **Prisma** | 6.x | Type-safe queries, migration history, good `JSONB` support. See §4.1 for where we deliberately drop to raw SQL |
| **REST + OpenAPI** | OpenAPI 3.1 | Hospital IT and payer integrations understand REST. The spec is generated from decorators and is the source of the frontend client |

### 1.3 Data

| Choice | Why this |
|---|---|
| **PostgreSQL 16** | Relational integrity for money, `JSONB` for FHIR payloads, RLS for tenancy, mature operationally. One database does all three jobs |
| **Postgres RLS** | Tenant isolation enforced *below* the application. An ORM bug or a forgotten `where` clause must not leak one hospital's data to another |
| **JSONB** | FHIR bundles, payer raw responses, extracted document fields, rule definitions — schemas we do not control and must not migrate |

### 1.4 Async, documents, search

| Choice | Why this |
|---|---|
| **Redis 7** | Cache, distributed locks, idempotency keys, BullMQ backing store |
| **BullMQ** | Retries with backoff, delayed jobs (the SLA clocks), repeatable jobs, dead-letter queues — without operating Kafka on day one |
| **S3-compatible storage** | MinIO locally, AWS S3 (ap-south-1) in production. Same SDK, no code change |
| **ClamAV** | Every uploaded byte is scanned before it is stored. Hospitals forward payer email attachments into this system |
| **SHA-256** | Every document version is hashed; the hash goes into the case event. This is what makes "which version did we send?" answerable |
| **OpenSearch 2.x** | Case, patient, document and audit search. Postgres full-text does not survive the audit-log volume |

### 1.5 AI, integrations, auth, ops

| Area | Choice | Note |
|---|---|---|
| AI runtime | Python 3.12 + FastAPI | Where the OCR and model tooling lives. Called by the backend only — never by the browser |
| LLM access | Internal gateway + model registry | No application code names a provider. See §11 |
| Integrations | NHCX, FHIR R4, HL7v2, REST/GraphQL, CSV/XML, on-prem agent | All behind one adapter interface. See §12 |
| Auth | OIDC/OAuth2 (Keycloak locally, hospital IdP in production) | We never store passwords |
| Authorisation | RBAC at the API boundary **plus** Postgres RLS at the data layer | Two independent checks. See §5 |
| Observability | OpenTelemetry → Prometheus + Grafana; structured JSON logs | One trace id from browser click to payer callback |
| Infra | Docker → Terraform → managed Kubernetes when load justifies it | India region only. Data residency is contractual |

### 1.6 The three decisions people will argue about

> **Modular monolith, not microservices.** The 20 modules in §3 are *module* boundaries, enforced by NestJS DI and lint rules — not deployment boundaries. One deployable API. Split a module out only when it has a genuinely different scaling or availability profile, and expect that to be `documents` and `integrations` first, if ever. A small team running eleven services spends its time on infrastructure, not on insurance.
>
> **Prisma, with a documented escape hatch.** Prisma does not express RLS session variables, `FOR UPDATE SKIP LOCKED`, or recursive CTEs. §4.1 lists exactly where we use `$queryRaw` and why. Everywhere else, Prisma.
>
> **REST, not GraphQL.** The clients are our own frontend and, eventually, hospital IT. OpenAPI generates a typed client for free and is a document a hospital's integration team can read. GraphQL buys us flexibility we do not need and costs us caching and rate-limiting we do.

---

## 2. Repository layout

```
Insurance.co/
├── backend/                  # NestJS API — your structure, unchanged
├── frontend/                 # Next.js — the nine portals
├── ai-service/               # Python FastAPI — document AI, policy AI, drafting
├── packages/
│   └── contracts/            # Zod schemas + generated OpenAPI types, shared by backend & frontend
├── infra/                    # docker-compose, Terraform, OpenSearch templates, SQL policies
├── docs/                     # this file, the Foundation Document, ADRs
├── .github/workflows/
├── .env.example
├── Makefile
└── README.md
```

You asked for one backend folder and one frontend folder, and that is what `backend/` and `frontend/` are. Three folders sit beside them because they cannot live inside either:

- **`ai-service/`** is a different runtime. Putting Python inside a Node project breaks both toolchains' assumptions about lockfiles, linting and CI caching.
- **`packages/contracts/`** exists so a Zod schema is written once and imported by both sides. Without it you maintain the same validation twice and they drift within a month.
- **`infra/`** holds files that belong to neither service (compose, Terraform, RLS policy SQL).

If you would rather have exactly two folders, the collapse is: move `packages/contracts` to `backend/src/contracts` and publish it to the frontend as a generated `.d.ts` at build time. You lose live type-sharing in the editor. I would not.

### 2.1 backend/

```
backend/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── src/
│   ├── modules/
│   │   ├── cases/                 # ← reference implementation, §7
│   │   ├── eligibility/
│   │   ├── preauth/
│   │   ├── enhancement/
│   │   ├── discharge/
│   │   ├── claims/
│   │   ├── queries/
│   │   ├── denials/
│   │   ├── appeals/
│   │   ├── payments/
│   │   ├── reconciliation/
│   │   ├── documents/
│   │   ├── workflow/
│   │   ├── sla/
│   │   ├── rules/
│   │   ├── notifications/
│   │   ├── identity/
│   │   ├── consent/
│   │   ├── audit/
│   │   └── integrations/
│   │
│   ├── infrastructure/
│   │   ├── postgres/              # PrismaService, RLS context, transaction helper
│   │   ├── redis/                 # client, locks, idempotency store
│   │   ├── storage/               # S3 client, ClamAV client, hashing
│   │   ├── queue/                 # BullMQ registration, base processor, DLQ handling
│   │   ├── search/                # OpenSearch client, index templates, indexer
│   │   ├── http/                  # outbound HTTP with retry, circuit breaker, tracing
│   │   └── telemetry/             # OTel setup, logger, metrics
│   │
│   ├── common/
│   │   ├── decorators/            # @CurrentUser, @RequirePermission, @Idempotent
│   │   ├── guards/                # AuthGuard, PermissionGuard, FacilityScopeGuard
│   │   ├── interceptors/          # RequestContext, Audit, Transaction, Serialization
│   │   ├── filters/               # DomainExceptionFilter, PrismaExceptionFilter
│   │   ├── pipes/                 # ZodValidationPipe
│   │   ├── errors/                # DomainError hierarchy + error codes
│   │   └── types/                 # RequestContext, Money, Result
│   │
│   ├── config/                    # typed config, validated with Zod at boot
│   ├── app.module.ts
│   └── main.ts
│
├── test/
│   ├── e2e/
│   ├── fixtures/
│   └── factories/
├── Dockerfile
├── nest-cli.json
├── tsconfig.json
├── eslint.config.js               # includes the boundary rule, §3.3
└── package.json
```

### 2.2 frontend/

```
frontend/
├── src/
│   ├── app/
│   │   ├── (auth)/                # login, callback, logout
│   │   ├── (desk)/                # P1  Insurance Desk Console
│   │   ├── (manager)/             # P2  Insurance Manager Console
│   │   ├── (medical)/             # P3  Medical Officer Console
│   │   ├── (billing)/             # P4  Billing Console
│   │   ├── (finance)/             # P5  Finance & Reconciliation Console
│   │   ├── (tower)/               # P6  Executive Control Tower
│   │   ├── (admin)/               # P7  Group Administration Console
│   │   ├── (payer)/               # P8  Payer Collaboration Portal (external)
│   │   ├── (patient)/             # P9  Patient & Attendant View (external, link-scoped)
│   │   ├── api/                   # route handlers: BFF proxy, session, webhooks
│   │   └── layout.tsx
│   │
│   ├── features/                  # one folder per domain feature, mirrors backend modules
│   │   ├── cases/
│   │   │   ├── api/               # TanStack Query hooks
│   │   │   ├── components/
│   │   │   ├── hooks/
│   │   │   └── schemas.ts         # re-exports from @insurance-os/contracts
│   │   ├── preauth/
│   │   └── …
│   │
│   ├── components/
│   │   ├── ui/                    # shadcn primitives (owned, editable)
│   │   └── shared/                # SLAClock, MoneyCell, CaseTimeline, DocumentViewer, AuditRibbon
│   ├── lib/
│   │   ├── api-client.ts          # generated from OpenAPI
│   │   ├── query-client.ts
│   │   ├── auth.ts
│   │   └── money.ts
│   └── styles/
├── public/
├── next.config.ts
├── tailwind.config.ts
└── package.json
```

### 2.3 ai-service/

```
ai-service/
├── app/
│   ├── main.py
│   ├── api/v1/                    # extract, classify, policy, draft, analyse, score
│   ├── services/
│   │   ├── ocr/
│   │   ├── extraction/
│   │   ├── policy/
│   │   ├── drafting/
│   │   └── analysis/
│   ├── gateway/                   # LLM gateway — provider-agnostic
│   ├── registry/                  # model registry + eval harness
│   ├── schemas/                   # Pydantic, mirrors packages/contracts
│   └── core/                      # config, logging, tracing, auth
├── evals/                         # versioned evaluation sets per service
├── tests/
├── Dockerfile
└── pyproject.toml
```

---

## 3. Backend architecture

### 3.1 Module anatomy — every module looks like this

```
modules/<name>/
├── <name>.module.ts               # NestJS module: imports, providers, exports
├── api/
│   ├── <name>.controller.ts       # HTTP only. No business logic, ever
│   └── dto/                       # Zod schemas + inferred types, re-exported to contracts
├── application/
│   ├── <name>.service.ts          # orchestration: use cases, transactions, event emission
│   └── handlers/                  # event handlers this module subscribes to
├── domain/
│   ├── <name>.entity.ts           # domain types and invariants — no Prisma imports
│   ├── <name>.state-machine.ts    # where the module owns a lifecycle
│   ├── <name>.events.ts           # event definitions this module emits
│   └── errors.ts                  # module-specific DomainError subclasses
├── infrastructure/
│   ├── <name>.repository.ts       # the only place Prisma is touched for this module
│   └── <name>.processor.ts        # BullMQ consumers owned by this module
└── __tests__/
    ├── <name>.service.spec.ts
    └── <name>.state-machine.spec.ts
```

Four layers, one direction of dependency:

```
api  ──▶  application  ──▶  domain
              │
              ▼
        infrastructure  ──▶  domain
```

- **`api`** parses, authorises, calls one service method, serialises. If a controller has an `if` about business rules, it is in the wrong file.
- **`application`** owns the use case: opens the transaction, calls repositories, enforces the state machine, emits events, writes audit. This is where the work is.
- **`domain`** is pure TypeScript. No Prisma, no Nest decorators, no I/O. It is unit-testable without a database, and that is the point.
- **`infrastructure`** is the only layer that imports `PrismaService`, the S3 client, or BullMQ.

### 3.2 The twenty modules

| Module | Owns | Emits | Consumes |
|---|---|---|---|
| `cases` | The aggregate root. Case lifecycle, state transitions, case events, assignment, notes | `case.*` | `preauth.*`, `claim.*`, `payment.*` — to advance state |
| `eligibility` | Coverage assessment, source ranking, expected-coverage computation | `eligibility.*` | `case.registered` |
| `preauth` | Pre-auth package assembly, completeness check, submission, response handling | `preauth.*` | `eligibility.verified`, `document.extracted` |
| `enhancement` | Gap detection against live billing, enhancement request lifecycle | `enhancement.*` | `bill.updated`, `preauth.approved` |
| `discharge` | Discharge readiness computation, discharge auth request, final authorisation | `discharge.*` | `bill.finalised`, `document.attached` |
| `claims` | Claim assembly from the case, claim QC, submission, status | `claim.*` | `discharge.final_authorised` |
| `queries` | Payer query capture, classification, routing, ownership, response | `query.*` | `preauth.queried`, `claim.queried` |
| `denials` | Denial decomposition, reason categorisation, recoverable assessment | `denial.*` | `claim.denied` |
| `appeals` | Appeal viability, evidence assembly, submission, outcome | `appeal.*` | `denial.recorded` |
| `payments` | Payment advice ingestion, UTR capture, payment records | `payment.*` | `claim.approved` |
| `reconciliation` | Three-way match, short-payment detection, recovery tasks, ageing | `reconciliation.*` | `payment.received` |
| `documents` | Upload, scan, hash, version, classify, extract, serve, retain | `document.*` | — |
| `workflow` | Task creation, assignment, routing, ownership, work-queue composition | `task.*` | every `*.requires_action` |
| `sla` | Clock registration, threshold evaluation, escalation dispatch | `sla.*` | every event carrying a deadline |
| `rules` | Document requirements, validation, classification and routing rules; versioned, testable | `rule.*` | — |
| `notifications` | In-app, email, SMS/WhatsApp dispatch with a delivery log | `notification.*` | `sla.warning`, `task.assigned`, … |
| `identity` | Users, roles, permissions, scopes, OIDC integration, request context | `identity.*` | — |
| `consent` | DPDP consent records, purpose scoping, withdrawal | `consent.*` | `case.registered` |
| `audit` | Immutable hash-chained audit log, audit search | — | **everything** |
| `integrations` | Adapter registry, channel selection, protocol translation, correlation, error queues | `integration.*` | every `*.submit_requested` |

**Module dependency rules.** `audit`, `identity`, `rules` and `notifications` are infrastructure-like: any module may inject them. `cases` may be injected by anyone. Everything else talks through **events**, not through direct injection. Specifically: `preauth` must never import `ClaimsService`. If you need that, you need an event.

### 3.3 Enforcing the boundaries

Architecture that lives only in a document decays. Put it in the linter — `backend/eslint.config.js`:

```js
// eslint.config.js  (excerpt)
import boundaries from 'eslint-plugin-boundaries';

export default [
  {
    plugins: { boundaries },
    settings: {
      'boundaries/elements': [
        { type: 'api',            pattern: 'src/modules/*/api/**' },
        { type: 'application',    pattern: 'src/modules/*/application/**' },
        { type: 'domain',         pattern: 'src/modules/*/domain/**' },
        { type: 'infrastructure', pattern: 'src/modules/*/infrastructure/**' },
        { type: 'platform',       pattern: 'src/infrastructure/**' },
        { type: 'common',         pattern: 'src/common/**' },
      ],
    },
    rules: {
      'boundaries/element-types': ['error', {
        default: 'disallow',
        rules: [
          { from: 'api',            allow: ['application', 'domain', 'common'] },
          { from: 'application',    allow: ['domain', 'infrastructure', 'common', 'platform'] },
          { from: 'domain',         allow: ['domain', 'common'] },      // pure. no platform, no Prisma
          { from: 'infrastructure', allow: ['domain', 'common', 'platform'] },
          // the platform and common layers are shared plumbing; without these two
          // rules `default: 'disallow'` would reject every import they make.
          { from: 'platform',       allow: ['platform', 'common', 'domain'] },
          { from: 'common',         allow: ['common', 'platform'] },
        ],
      }],
    },
  },

  // Scoped separately: only domain/ is forbidden the ORM. Applying this globally
  // would ban Prisma from the repositories, which are the one place it belongs.
  {
    files: ['src/modules/*/domain/**'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['@prisma/client', '**/infrastructure/**'],
          message: 'domain/ must stay pure — move this into infrastructure/',
        }],
      }],
    },
  },
];
```

CI fails on a boundary violation. That is the whole mechanism, and it is enough.

### 3.4 The platform layer — `src/infrastructure/`

| Folder | Provides | Notes |
|---|---|---|
| `postgres/` | `PrismaService`, `TransactionManager`, `RlsContext` | `RlsContext` sets `app.user_id`, `app.facility_id` (scalar — the acting facility) and `app.role` per transaction, in one statement. See §5.4 |
| `redis/` | `RedisService`, `LockService`, `IdempotencyStore` | Locks use Redlock semantics with a TTL; every lock has a hard timeout |
| `storage/` | `ObjectStorageService`, `VirusScanService`, `HashService` | S3 presigning, ClamAV over TCP, SHA-256 streaming |
| `queue/` | `QueueModule`, `BaseProcessor`, `DeadLetterService` | One place that registers every queue in §8.1 |
| `search/` | `SearchService`, index templates, `Indexer` | Indexing is always async, driven off the outbox |
| `http/` | `HttpClient` with retry, circuit breaker, timeout, trace propagation | Every outbound call goes through this. No bare `fetch` |
| `telemetry/` | OTel SDK bootstrap, `Logger`, `Metrics` | Initialised before Nest — see §15.1 |

### 3.5 Cross-cutting pipeline

Request order, outermost first:

```
  1. RequestContextInterceptor   → trace id, request id, correlation id, actor, facility scope
  2. AuthGuard                   → validates the OIDC access token, loads the user
  3. PermissionGuard             → @RequirePermission('case:create') against the user's roles
  4. FacilityScopeGuard          → the requested facility is inside the user's scope
  5. ZodValidationPipe           → parses body/query/params into typed DTOs
  6. IdempotencyInterceptor      → on @Idempotent routes, replays a stored response
  7. → controller → service → repository
       the service opens the transaction and sets the RLS session variables,
       via RlsContext.run (§5.4). There is no transaction interceptor: a
       transaction that starts before the service cannot be scoped to the
       use case, and half these routes are reads that need none.
  8. ReadAuditInterceptor        → writes VIEW/EXPORT audit entries for @AuditedRead() routes
  9. DomainExceptionFilter       → maps DomainError to a stable HTTP problem+json response
```

Steps 1, 2, 3, 4, 8 and 9 are global; step 6 is opt-in by decorator.

**On audit, precisely.** Reads **of records and exports** are audited by `ReadAuditInterceptor`, outside any transaction — opt-in per route via `@AuditedRead()` (record views like `GET /cases/:id`, document URL issuance, exports), never blanket on every GET. List and poll endpoints are not individually audited: a 30-second work-queue poll is not a human viewing a record, and auditing it writes ~10× the domain volume into the hash chain (`docs/BACKEND-SCALING-PLAN.md` §4.4). Writes are audited differently — a mutating service calls `audit.append(tx, …)` explicitly inside its own transaction, so the audit entry commits or rolls back with the change it describes (§6.3). Two mechanisms, two purposes; never both on the same request.

---

## 4. Data model

### 4.1 Conventions

| Rule | Detail |
|---|---|
| **Primary keys** | `String @id @default(cuid())`. Never expose a sequential integer — claim volumes are commercially sensitive |
| **Business keys** | Human-readable and immutable, generated by the application: `INS-2026-000183`, `CLM-2026-004412`, `Q-2026-019281`. Unique per facility, not globally |
| **Tenant column** | Every tenant-scoped table carries `facilityId`. This is what RLS filters on. No exceptions, including join tables |
| **Money** | `Decimal @db.Decimal(14, 2)`, always in INR. Never `Float`. Never a bare `Int` of paise — the rounding arguments are not worth it |
| **Timestamps** | `createdAt @default(now())`, `updatedAt @updatedAt`. Domain times (`submittedAt`, `respondedAt`) are separate and explicit |
| **Time zone** | Everything stored `timestamptz`, UTC. Rendered in Asia/Kolkata. An SLA clock computed in local time will be wrong twice a year somewhere |
| **Deletes** | There are none on domain tables. Use status transitions. `AuditLog` and `CaseEvent` have no delete path at all — archival is a copy, never a purge. `OutboxEvent` has one narrow exception: fully-published partitions older than ~30 days are dropped by the partition-lifecycle job (ADR-0004; P0-29) — without disposal the busiest table in the system grows unboundedly and its publish-churn makes vacuum a permanent tenant |
| **Enums** | Postgres native enums via Prisma `enum`. Adding a value is a migration, which is the point — new states should be deliberate |
| **JSONB** | Only for payloads whose schema we do not own: FHIR bundles, raw payer responses, extracted document fields, rule definitions, event payloads. **Never** for anything you will filter, sum or join on |
| **Naming** | Models `PascalCase`, fields `camelCase`, tables and columns `snake_case` via `@@map` / `@map` |

**Where we drop out of Prisma into `$queryRaw`** — these four, and nowhere else without an ADR:

1. Setting RLS session variables at the start of a transaction (§5.4).
2. Queue-style claiming with `FOR UPDATE SKIP LOCKED` in the outbox drainer (§6.3).
3. The audit hash-chain insert, which must read the previous hash and insert atomically (§6.2 of this document).
4. Ageing and cohort analytics with window functions (§10.3) — these are read-only reporting queries.
5. `SELECT … FOR UPDATE` row locking on an aggregate root before a state transition (§7.5).

**One naming deviation from the Foundation Document:** §8.10 of the Foundation Document lists an entity called `Query`. In code that collides with TanStack Query on the frontend and reads badly next to Prisma's own query API, so the model is `PayerQuery` and the module stays `queries/`. Same concept.

### 4.2 `backend/prisma/schema.prisma`

```prisma
generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["postgresqlExtensions", "views"]
}

datasource db {
  provider   = "postgresql"
  url        = env("DATABASE_URL")
  extensions = [pgcrypto, pg_trgm, btree_gin]
}

// ═══════════════════════════════════════════════════════════════════
//  ENUMS
// ═══════════════════════════════════════════════════════════════════

enum CaseState {
  REGISTERED
  ELIGIBILITY_VERIFIED
  PREAUTH_SUBMITTED
  PREAUTH_QUERIED
  PREAUTH_APPROVED
  PREAUTH_REJECTED
  TREATMENT_ONGOING
  DISCHARGE_AUTH_PENDING
  DISCHARGED
  CLAIM_SUBMITTED
  CLAIM_QUERIED
  CLAIM_APPROVED
  CLAIM_DENIED
  APPEAL_PENDING
  APPEAL_DECIDED
  ACCEPTED_AS_DENIED
  PAYMENT_PENDING
  PAID
  RECOVERY_PENDING
  RECONCILED
  WRITTEN_OFF
  CLOSED
  CANCELLED
}

enum CaseMode        { CASHLESS  REIMBURSEMENT }
enum AdmissionType   { PLANNED  EMERGENCY  DAY_CARE  OPD }
enum PayerType       { INSURER  TPA  SCHEME  CORPORATE  SELF_PAY }
enum Channel         { NHCX  PAYER_API  PARTNER  EMAIL  PORTAL_RPA  MANUAL }
enum ChannelStatus   { HEALTHY  DEGRADED  DOWN  DISABLED }
enum SubmissionState { DRAFT  VALIDATING  READY  SUBMITTED  ACKNOWLEDGED  RESPONDED  FAILED }
enum AuthDecision    { APPROVED  PARTIALLY_APPROVED  QUERIED  REJECTED  WITHDRAWN }
enum QueryCategory   { DOCUMENT_REQUEST  CLINICAL_JUSTIFICATION  BILLING_CLARIFICATION  POLICY_ELIGIBILITY  CODING_CHALLENGE  OTHER }
enum QueryState      { OPEN  IN_PROGRESS  AWAITING_REVIEW  RESPONDED  CLOSED  EXPIRED }
enum DenialCategory  { DOCUMENTATION  COVERAGE  CODING  POLICY_EXCLUSION  TARIFF  MEDICAL_NECESSITY  PROCEDURAL  TIMELINESS  OTHER }
enum AppealState     { DRAFT  SUBMITTED  UNDER_REVIEW  UPHELD  PARTIALLY_UPHELD  REJECTED  WITHDRAWN }
enum PaymentState    { EXPECTED  ADVICE_RECEIVED  CREDITED  MATCHED  SHORT_PAID  UNMATCHED  REVERSED }
enum ReconState      { PENDING  MATCHED  VARIANCE  RECOVERED  WRITTEN_OFF }
enum DocumentType {
  DISCHARGE_SUMMARY  OPERATIVE_NOTE  INVESTIGATION_REPORT  IMAGING  PRESCRIPTION
  PHARMACY_BILL  FINAL_BILL  ESTIMATE  IMPLANT_INVOICE  IMPLANT_STICKER
  POLICY_DOCUMENT  INSURANCE_CARD  ID_PROOF  CONSENT_FORM  PAYER_CORRESPONDENCE
  PAYMENT_ADVICE  CLINICAL_NOTE  OTHER
}
enum ScanState       { PENDING  CLEAN  INFECTED  FAILED }
enum ExtractionState { PENDING  EXTRACTED  NEEDS_REVIEW  REVIEWED  FAILED }
enum TaskState       { OPEN  ASSIGNED  IN_PROGRESS  BLOCKED  DONE  CANCELLED }
enum TaskPriority    { CRITICAL  HIGH  NORMAL  LOW }
enum SlaState        { RUNNING  WARNING  ESCALATED  BREACHED  MET  CANCELLED }
enum SlaKind {
  PREAUTH_RESPONSE  FINAL_AUTHORISATION  QUERY_RESPONSE  ENHANCEMENT_RESPONSE
  CLAIM_SUBMISSION_WINDOW  APPEAL_WINDOW  CASHLESS_EVERYWHERE_INTIMATION  INTERNAL
}
enum NotificationChannel { IN_APP  EMAIL  SMS  WHATSAPP }
enum DeliveryState   { QUEUED  SENT  DELIVERED  READ  FAILED }
enum RuleKind        { DOCUMENT_REQUIREMENT  VALIDATION  CLASSIFICATION  ROUTING  ESCALATION }
enum ConsentPurpose  { CLAIM_PROCESSING  CLINICAL_DOCUMENT_SHARING  PAYER_COMMUNICATION  ANALYTICS  BENCHMARKING }
enum ConsentState    { GRANTED  WITHDRAWN  EXPIRED }
enum ItemPayability  { PAYABLE  NON_PAYABLE  PATIENT_BORNE  UNDER_REVIEW }
enum AiOutcome       { ACCEPTED  EDITED  REJECTED  PENDING_REVIEW }

// ═══════════════════════════════════════════════════════════════════
//  1 · ORGANISATION
// ═══════════════════════════════════════════════════════════════════

model HospitalGroup {
  id          String     @id @default(cuid())
  name        String
  legalName   String?    @map("legal_name")
  settings    Json       @default("{}")
  createdAt   DateTime   @default(now()) @map("created_at")
  updatedAt   DateTime   @updatedAt @map("updated_at")
  hospitals   Hospital[]
  @@map("hospital_group")
}

model Hospital {
  id          String        @id @default(cuid())
  groupId     String        @map("group_id")
  name        String
  hfrId       String?       @unique @map("hfr_id")   // ABDM Health Facility Registry — gates NHCX
  rohiniId    String?       @map("rohini_id")
  city        String?
  state       String?
  settings    Json          @default("{}")
  createdAt   DateTime      @default(now()) @map("created_at")
  updatedAt   DateTime      @updatedAt @map("updated_at")
  group       HospitalGroup @relation(fields: [groupId], references: [id])
  facilities  Facility[]
  @@index([groupId])
  @@map("hospital")
}

model Facility {
  id            String        @id @default(cuid())
  hospitalId    String        @map("hospital_id")
  code          String
  name          String
  bedCount      Int?          @map("bed_count")
  timezone      String        @default("Asia/Kolkata")
  isActive      Boolean       @default(true) @map("is_active")
  createdAt     DateTime      @default(now()) @map("created_at")
  updatedAt     DateTime      @updatedAt @map("updated_at")
  hospital      Hospital      @relation(fields: [hospitalId], references: [id])
  departments   Department[]
  cases         InsuranceCase[]
  @@unique([hospitalId, code])
  @@index([hospitalId])
  @@map("facility")
}

model Department {
  id          String   @id @default(cuid())
  facilityId  String   @map("facility_id")
  code        String
  name        String
  kind        String?  // CLINICAL | BILLING | STORE | INSURANCE | FINANCE
  facility    Facility @relation(fields: [facilityId], references: [id])
  @@unique([facilityId, code])
  @@index([facilityId])
  @@map("department")
}

model User {
  id            String          @id @default(cuid())
  subject       String          @unique                    // OIDC `sub`
  email         String          @unique
  displayName   String          @map("display_name")
  phone         String?
  isActive      Boolean         @default(true) @map("is_active")
  lastLoginAt   DateTime?       @map("last_login_at")
  createdAt     DateTime        @default(now()) @map("created_at")
  updatedAt     DateTime        @updatedAt @map("updated_at")
  roleScopes    UserRoleScope[]
  assignments   CaseAssignment[]
  tasks         Task[]          @relation("TaskAssignee")
  @@map("app_user")
}

model Role {
  id           String           @id @default(cuid())
  key          String           @unique   // INSURANCE_EXECUTIVE, INSURANCE_MANAGER, MEDICAL_OFFICER…
  name         String
  description  String?
  isSystem     Boolean          @default(false) @map("is_system")
  permissions  RolePermission[]
  roleScopes   UserRoleScope[]
  @@map("role")
}

model Permission {
  id          String           @id @default(cuid())
  key         String           @unique   // case:create, preauth:submit, claim:write_off…
  description String?
  roles       RolePermission[]
  @@map("permission")
}

model RolePermission {
  roleId        String     @map("role_id")
  permissionId  String     @map("permission_id")
  role          Role       @relation(fields: [roleId], references: [id], onDelete: Cascade)
  permission    Permission @relation(fields: [permissionId], references: [id], onDelete: Cascade)
  @@id([roleId, permissionId])
  @@map("role_permission")
}

/// A user holds a role scoped to a group, hospital, facility or department.
/// Exactly one scope column is non-null; enforced by a CHECK constraint (see 4.3).
model UserRoleScope {
  id            String    @id @default(cuid())
  userId        String    @map("user_id")
  roleId        String    @map("role_id")
  groupId       String?   @map("group_id")
  hospitalId    String?   @map("hospital_id")
  facilityId    String?   @map("facility_id")
  departmentId  String?   @map("department_id")
  grantedBy     String?   @map("granted_by")
  grantedAt     DateTime  @default(now()) @map("granted_at")
  expiresAt     DateTime? @map("expires_at")
  user          User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  role          Role      @relation(fields: [roleId], references: [id])
  @@index([userId])
  @@index([facilityId])
  @@map("user_role_scope")
}
```

```prisma
// ═══════════════════════════════════════════════════════════════════
//  2 · PATIENT & CLINICAL   (mirrors the HIS; we are not the system of record)
// ═══════════════════════════════════════════════════════════════════

model Patient {
  id            String       @id @default(cuid())
  facilityId    String       @map("facility_id")
  uhid          String
  hisPatientId  String?      @map("his_patient_id")
  abhaNumber    String?      @map("abha_number")
  fullName      String       @map("full_name")
  dateOfBirth   DateTime?    @map("date_of_birth") @db.Date
  gender        String?
  phone         String?
  address       Json?
  createdAt     DateTime     @default(now()) @map("created_at")
  updatedAt     DateTime     @updatedAt @map("updated_at")
  admissions    Admission[]
  members       Member[]
  cases         InsuranceCase[]
  @@unique([facilityId, uhid])
  @@index([facilityId, fullName])
  @@map("patient")
}

model Admission {
  id                String          @id @default(cuid())
  facilityId        String          @map("facility_id")
  patientId         String          @map("patient_id")
  ipNumber          String          @map("ip_number")
  hisAdmissionId    String?         @map("his_admission_id")
  admissionType     AdmissionType   @map("admission_type")
  admittedAt        DateTime        @map("admitted_at")
  dischargedAt      DateTime?       @map("discharged_at")
  wardCode          String?         @map("ward_code")
  roomClass         String?         @map("room_class")
  roomTariff        Decimal?        @map("room_tariff") @db.Decimal(14, 2)
  expectedLosDays   Int?            @map("expected_los_days")
  departmentId      String?         @map("department_id")
  treatingDoctorId  String?         @map("treating_doctor_id")
  referringDoctorId String?         @map("referring_doctor_id")
  patient           Patient         @relation(fields: [patientId], references: [id])
  encounters        Encounter[]
  diagnoses         Diagnosis[]
  procedures        Procedure[]
  cases             InsuranceCase[]
  bills             Bill[]
  @@unique([facilityId, ipNumber])
  @@index([facilityId, admittedAt])
  @@map("admission")
}

model Encounter {
  id           String    @id @default(cuid())
  facilityId   String    @map("facility_id")
  admissionId  String    @map("admission_id")
  kind         String                              // OP_VISIT | IP_DAY | ICU_DAY | OT
  occurredAt   DateTime  @map("occurred_at")
  data         Json      @default("{}")
  admission    Admission @relation(fields: [admissionId], references: [id])
  @@index([facilityId, admissionId])
  @@map("encounter")
}

model Diagnosis {
  id           String    @id @default(cuid())
  facilityId   String    @map("facility_id")
  admissionId  String    @map("admission_id")
  code         String                              // ICD-10
  codeSystem   String    @default("ICD-10") @map("code_system")
  description  String
  isPrimary    Boolean   @default(false) @map("is_primary")
  isProvisional Boolean  @default(true) @map("is_provisional")
  recordedAt   DateTime  @default(now()) @map("recorded_at")
  admission    Admission @relation(fields: [admissionId], references: [id])
  @@index([facilityId, admissionId])
  @@index([code])
  @@map("diagnosis")
}

model Procedure {
  id            String    @id @default(cuid())
  facilityId    String    @map("facility_id")
  admissionId   String    @map("admission_id")
  code          String
  codeSystem    String    @default("PMJAY") @map("code_system")   // PMJAY | CPT | local
  description   String
  performedAt   DateTime? @map("performed_at")
  surgeonId     String?   @map("surgeon_id")
  isPlanned     Boolean   @default(true) @map("is_planned")
  admission     Admission @relation(fields: [admissionId], references: [id])
  @@index([facilityId, admissionId])
  @@index([code])
  @@map("procedure")
}

model Practitioner {
  id            String   @id @default(cuid())
  facilityId    String   @map("facility_id")
  hprId         String?  @map("hpr_id")            // ABDM Healthcare Professionals Registry
  fullName      String   @map("full_name")
  registrationNo String? @map("registration_no")
  speciality    String?
  departmentId  String?  @map("department_id")
  isActive      Boolean  @default(true) @map("is_active")
  @@index([facilityId])
  @@map("practitioner")
}

model ClinicalDocument {
  id            String    @id @default(cuid())
  facilityId    String    @map("facility_id")
  admissionId   String    @map("admission_id")
  documentId    String    @map("document_id")      // → Document
  kind          DocumentType
  authoredById  String?   @map("authored_by_id")
  authoredAt    DateTime? @map("authored_at")
  signedAt      DateTime? @map("signed_at")
  document      Document  @relation(fields: [documentId], references: [id])
  @@index([facilityId, admissionId])
  @@map("clinical_document")
}

model Investigation {
  id            String    @id @default(cuid())
  facilityId    String    @map("facility_id")
  admissionId   String    @map("admission_id")
  code          String?
  name          String
  orderedAt     DateTime? @map("ordered_at")
  resultedAt    DateTime? @map("resulted_at")
  documentId    String?   @map("document_id")
  resultSummary String?   @map("result_summary")
  @@index([facilityId, admissionId])
  @@map("investigation")
}

// ═══════════════════════════════════════════════════════════════════
//  3 · INSURANCE
// ═══════════════════════════════════════════════════════════════════

/// Payer is the single addressable counterparty. An Insurer, TPA, Scheme or
/// Corporate each has exactly one Payer row; adapters and contracts hang off Payer,
/// so the rest of the system never branches on counterparty type.
model Payer {
  id              String             @id @default(cuid())
  type            PayerType
  code            String             @unique
  name            String
  nhcxParticipantCode String?        @map("nhcx_participant_code")
  irdaiRegNo      String?            @map("irdai_reg_no")
  escalationJson  Json               @default("{}") @map("escalation_json")  // ladder contacts
  isActive        Boolean            @default(true) @map("is_active")
  insurer         Insurer?
  tpa             Tpa?
  scheme          Scheme?
  corporate       Corporate?
  contracts       PayerContract[]
  channels        IntegrationChannel[]
  policies        Policy[]
  cases           InsuranceCase[]
  @@map("payer")
}

model Insurer {
  id       String @id @default(cuid())
  payerId  String @unique @map("payer_id")
  name     String
  payer    Payer  @relation(fields: [payerId], references: [id])
  @@map("insurer")
}

model Tpa {
  id        String  @id @default(cuid())
  payerId   String  @unique @map("payer_id")
  name      String
  licenceNo String? @map("licence_no")
  payer     Payer   @relation(fields: [payerId], references: [id])
  @@map("tpa")
}

model Scheme {
  id         String  @id @default(cuid())
  payerId    String  @unique @map("payer_id")
  name       String
  schemeCode String  @map("scheme_code")
  state      String?
  payer      Payer   @relation(fields: [payerId], references: [id])
  @@map("scheme")
}

model Corporate {
  id            String  @id @default(cuid())
  payerId       String  @unique @map("payer_id")
  name          String
  groupPolicyNo String? @map("group_policy_no")
  payer         Payer   @relation(fields: [payerId], references: [id])
  @@map("corporate")
}

model Policy {
  id            String       @id @default(cuid())
  facilityId    String       @map("facility_id")
  payerId       String       @map("payer_id")
  policyNumber  String       @map("policy_number")
  productName   String?      @map("product_name")
  policyType    String?      @map("policy_type")     // INDIVIDUAL | FLOATER | GROUP | TOP_UP
  sumInsured    Decimal?     @map("sum_insured") @db.Decimal(14, 2)
  startDate     DateTime?    @map("start_date") @db.Date
  endDate       DateTime?    @map("end_date") @db.Date
  documentId    String?      @map("document_id")
  /// Structured coverage extracted by Policy AI (A2) and confirmed by an admin.
  /// JSONB because every insurer's product shape differs.
  coverageJson  Json         @default("{}") @map("coverage_json")
  extractionConfidence Decimal? @map("extraction_confidence") @db.Decimal(4, 3)
  confirmedById String?      @map("confirmed_by_id")
  confirmedAt   DateTime?    @map("confirmed_at")
  payer         Payer        @relation(fields: [payerId], references: [id])
  members       Member[]
  rules         PolicyRule[]
  coverages     Coverage[]
  @@index([facilityId, policyNumber])
  @@map("policy")
}

model PolicyRule {
  id          String   @id @default(cuid())
  facilityId  String   @map("facility_id")
  policyId    String   @map("policy_id")
  kind        String                             // SUB_LIMIT | CO_PAY | DEDUCTIBLE | ROOM_CAP | WAITING_PERIOD | EXCLUSION
  appliesTo   Json     @default("{}") @map("applies_to")   // procedure codes, categories, conditions
  value       Json     @default("{}")                      // amount, percent, days
  clauseRef   String?  @map("clause_ref")
  sourceDocumentId String? @map("source_document_id")
  policy      Policy   @relation(fields: [policyId], references: [id], onDelete: Cascade)
  @@index([facilityId, policyId, kind])
  @@map("policy_rule")
}

model Member {
  id            String   @id @default(cuid())
  facilityId    String   @map("facility_id")
  policyId      String   @map("policy_id")
  patientId     String?  @map("patient_id")
  memberId      String   @map("member_id")
  employeeId    String?  @map("employee_id")
  relationship  String?
  cardDocumentId String? @map("card_document_id")
  policy        Policy   @relation(fields: [policyId], references: [id])
  patient       Patient? @relation(fields: [patientId], references: [id])
  @@index([facilityId, memberId])
  @@map("member")
}

/// Point-in-time coverage snapshot returned by an eligibility check.
model Coverage {
  id                  String   @id @default(cuid())
  facilityId          String   @map("facility_id")
  policyId            String   @map("policy_id")
  checkedAt           DateTime @default(now()) @map("checked_at")
  isActive            Boolean  @map("is_active")
  isNetworkHospital   Boolean? @map("is_network_hospital")
  sumInsured          Decimal? @map("sum_insured") @db.Decimal(14, 2)
  availableBalance    Decimal? @map("available_balance") @db.Decimal(14, 2)
  roomEntitlement     Decimal? @map("room_entitlement") @db.Decimal(14, 2)
  coPayPercent        Decimal? @map("co_pay_percent") @db.Decimal(5, 2)
  deductible          Decimal? @db.Decimal(14, 2)
  /// Per-field provenance: { "availableBalance": { "source": "PAYER_API", "at": "…" } }
  sourceMap           Json     @default("{}") @map("source_map")
  policy              Policy   @relation(fields: [policyId], references: [id])
  @@index([facilityId, policyId])
  @@map("coverage")
}

model PayerContract {
  id            String   @id @default(cuid())
  facilityId    String   @map("facility_id")
  payerId       String   @map("payer_id")
  contractNo    String?  @map("contract_no")
  version       Int      @default(1)
  effectiveFrom DateTime @map("effective_from") @db.Date
  effectiveTo   DateTime? @map("effective_to") @db.Date
  /// Contracted TATs we hold the payer to, over and above the regulatory ones.
  slaJson       Json     @default("{}") @map("sla_json")
  submissionWindowDays Int? @map("submission_window_days")
  appealWindowDays     Int? @map("appeal_window_days")
  documentId    String?  @map("document_id")
  payer         Payer    @relation(fields: [payerId], references: [id])
  tariffs       Tariff[]
  packages      Package[]
  nonPayables   NonPayableItem[]
  @@unique([facilityId, payerId, version])
  @@index([facilityId, payerId])
  @@map("payer_contract")
}

model Tariff {
  id            String        @id @default(cuid())
  facilityId    String        @map("facility_id")
  contractId    String        @map("contract_id")
  serviceCode   String        @map("service_code")
  serviceName   String        @map("service_name")
  category      String?
  rate          Decimal       @db.Decimal(14, 2)
  unit          String?
  roomClass     String?       @map("room_class")
  contract      PayerContract @relation(fields: [contractId], references: [id], onDelete: Cascade)
  @@unique([contractId, serviceCode, roomClass])
  @@index([facilityId, serviceCode])
  @@map("tariff")
}

model Package {
  id            String        @id @default(cuid())
  facilityId    String        @map("facility_id")
  contractId    String        @map("contract_id")
  packageCode   String        @map("package_code")
  packageName   String        @map("package_name")
  procedureCode String?       @map("procedure_code")
  rate          Decimal       @db.Decimal(14, 2)
  losDays       Int?          @map("los_days")
  /// What the package price is deemed to include — used by bill validation to
  /// detect components billed separately.
  inclusions    Json          @default("[]")
  exclusions    Json          @default("[]")
  contract      PayerContract @relation(fields: [contractId], references: [id], onDelete: Cascade)
  @@unique([contractId, packageCode])
  @@index([facilityId, procedureCode])
  @@map("package")
}

model NonPayableItem {
  id          String        @id @default(cuid())
  facilityId  String        @map("facility_id")
  contractId  String?       @map("contract_id")
  itemCode    String?       @map("item_code")
  itemPattern String?       @map("item_pattern")   // trigram-matched for free-text bill lines
  category    String?
  reason      String?
  contract    PayerContract? @relation(fields: [contractId], references: [id], onDelete: Cascade)
  @@index([facilityId, itemCode])
  @@map("non_payable_item")
}
```

```prisma
// ═══════════════════════════════════════════════════════════════════
//  4 · CASE   (the aggregate root — everything hangs off this)
// ═══════════════════════════════════════════════════════════════════

model InsuranceCase {
  id            String     @id @default(cuid())
  facilityId    String     @map("facility_id")
  caseNumber    String     @map("case_number")            // INS-2026-000183
  state         CaseState  @default(REGISTERED)
  mode          CaseMode   @default(CASHLESS)
  patientId     String     @map("patient_id")
  admissionId   String?    @map("admission_id")
  payerId       String     @map("payer_id")
  policyId      String?    @map("policy_id")
  memberId      String?    @map("member_id")

  // denormalised money, maintained by the case engine — never written directly
  estimatedAmount   Decimal? @map("estimated_amount") @db.Decimal(14, 2)
  approvedAmount    Decimal? @map("approved_amount") @db.Decimal(14, 2)
  claimedAmount     Decimal? @map("claimed_amount") @db.Decimal(14, 2)
  settledAmount     Decimal? @map("settled_amount") @db.Decimal(14, 2)
  receivedAmount    Decimal? @map("received_amount") @db.Decimal(14, 2)
  patientLiability  Decimal? @map("patient_liability") @db.Decimal(14, 2)

  openedAt      DateTime   @default(now()) @map("opened_at")
  closedAt      DateTime?  @map("closed_at")
  /// NHCX workflow_id — spans every message cycle within one admission.
  workflowId    String?    @map("workflow_id")

  facility      Facility   @relation(fields: [facilityId], references: [id])
  patient       Patient    @relation(fields: [patientId], references: [id])
  admission     Admission? @relation(fields: [admissionId], references: [id])
  payer         Payer      @relation(fields: [payerId], references: [id])

  events        CaseEvent[]
  assignments   CaseAssignment[]
  notes         CaseNote[]
  eligibility   EligibilityCheck[]
  preauths      PreAuthorization[]
  enhancements  Enhancement[]
  dischargeReqs DischargeRequest[]
  claims        Claim[]
  payerQueries  PayerQuery[]
  bills         Bill[]
  payments      Payment[]
  tasks         Task[]
  slaClocks     SlaClock[]
  consents      ConsentRecord[]

  @@unique([facilityId, caseNumber])
  @@index([facilityId, state])
  @@index([facilityId, payerId, state])
  @@index([facilityId, openedAt])
  @@index([patientId])
  @@map("insurance_case")
}

/// Append-only, hash-chained per case. No update path, no delete path.
model CaseEvent {
  id            String        @id @default(cuid())
  facilityId    String        @map("facility_id")
  caseId        String        @map("case_id")
  sequence      Int                                          // monotonic within the case
  type          String                                       // "PREAUTH_SUBMITTED"
  occurredAt    DateTime      @default(now()) @map("occurred_at")
  actorUserId   String?       @map("actor_user_id")
  actorRole     String?       @map("actor_role")
  actorIp       String?       @map("actor_ip")
  fromState     CaseState?    @map("from_state")
  toState       CaseState?    @map("to_state")
  payload       Json          @default("{}")
  reason        String?
  correlationId String?       @map("correlation_id")
  prevHash      String?       @map("prev_hash")
  hash          String
  case          InsuranceCase @relation(fields: [caseId], references: [id])
  @@unique([caseId, sequence])
  @@index([facilityId, occurredAt])
  @@index([caseId, occurredAt])
  @@index([type])
  @@map("case_event")
}

model CaseAssignment {
  id           String        @id @default(cuid())
  facilityId   String        @map("facility_id")
  caseId       String        @map("case_id")
  userId       String        @map("user_id")
  role         String                                   // OWNER | REVIEWER | MEDICAL_OFFICER
  assignedAt   DateTime      @default(now()) @map("assigned_at")
  unassignedAt DateTime?     @map("unassigned_at")
  case         InsuranceCase @relation(fields: [caseId], references: [id])
  user         User          @relation(fields: [userId], references: [id])
  @@index([facilityId, userId, unassignedAt])
  @@index([caseId])
  @@map("case_assignment")
}

model CaseNote {
  id          String        @id @default(cuid())
  facilityId  String        @map("facility_id")
  caseId      String        @map("case_id")
  authorId    String        @map("author_id")
  body        String
  isInternal  Boolean       @default(true) @map("is_internal")
  createdAt   DateTime      @default(now()) @map("created_at")
  case        InsuranceCase @relation(fields: [caseId], references: [id])
  @@index([caseId, createdAt])
  @@map("case_note")
}

// ═══════════════════════════════════════════════════════════════════
//  5 · AUTHORISATION
// ═══════════════════════════════════════════════════════════════════

model EligibilityCheck {
  id              String        @id @default(cuid())
  facilityId      String        @map("facility_id")
  caseId          String        @map("case_id")
  channel         Channel
  requestedAt     DateTime      @default(now()) @map("requested_at")
  respondedAt     DateTime?     @map("responded_at")
  isEligible      Boolean?      @map("is_eligible")
  confidence      String?                                 // HIGH | MEDIUM | LOW
  expectedCoverageMin Decimal?  @map("expected_coverage_min") @db.Decimal(14, 2)
  expectedCoverageMax Decimal?  @map("expected_coverage_max") @db.Decimal(14, 2)
  warnings        Json          @default("[]")            // PED review, room above entitlement…
  rawRequest      Json?         @map("raw_request")       // FHIR CoverageEligibilityRequest
  rawResponse     Json?         @map("raw_response")
  correlationId   String?       @map("correlation_id")
  case            InsuranceCase @relation(fields: [caseId], references: [id])
  @@index([facilityId, caseId])
  @@map("eligibility_check")
}

model PreAuthorization {
  id              String            @id @default(cuid())
  facilityId      String            @map("facility_id")
  caseId          String            @map("case_id")
  referenceNo     String            @map("reference_no")     // PA-2026-000412
  payerReferenceNo String?          @map("payer_reference_no")
  state           SubmissionState   @default(DRAFT)
  channel         Channel?
  requestedAmount Decimal           @map("requested_amount") @db.Decimal(14, 2)
  submittedAt     DateTime?         @map("submitted_at")
  acknowledgedAt  DateTime?         @map("acknowledged_at")
  submittedById   String?           @map("submitted_by_id")
  /// Result of the completeness check at submission time — kept for defence.
  validationJson  Json              @default("{}") @map("validation_json")
  fhirBundle      Json?             @map("fhir_bundle")
  bundleHash      String?           @map("bundle_hash")
  correlationId   String?           @map("correlation_id")
  apiCallId       String?           @map("api_call_id")
  case            InsuranceCase     @relation(fields: [caseId], references: [id])
  items           PreAuthItem[]
  documents       PreAuthDocument[]
  responses       PreAuthResponse[]
  @@unique([facilityId, referenceNo])
  @@index([facilityId, caseId])
  @@index([correlationId])
  @@map("preauthorization")
}

model PreAuthItem {
  id          String           @id @default(cuid())
  facilityId  String           @map("facility_id")
  preAuthId   String           @map("preauth_id")
  code        String?
  description String
  quantity    Decimal          @default(1) @db.Decimal(10, 2)
  unitRate    Decimal?         @map("unit_rate") @db.Decimal(14, 2)
  amount      Decimal          @db.Decimal(14, 2)
  preAuth     PreAuthorization @relation(fields: [preAuthId], references: [id], onDelete: Cascade)
  @@index([preAuthId])
  @@map("preauth_item")
}

model PreAuthDocument {
  id          String           @id @default(cuid())
  facilityId  String           @map("facility_id")
  preAuthId   String           @map("preauth_id")
  documentId  String           @map("document_id")
  versionHash String           @map("version_hash")     // exactly which version was sent
  preAuth     PreAuthorization @relation(fields: [preAuthId], references: [id], onDelete: Cascade)
  document    Document         @relation(fields: [documentId], references: [id])
  @@unique([preAuthId, documentId, versionHash])
  @@map("preauth_document")
}

model PreAuthResponse {
  id              String           @id @default(cuid())
  facilityId      String           @map("facility_id")
  preAuthId       String           @map("preauth_id")
  decision        AuthDecision
  approvedAmount  Decimal?         @map("approved_amount") @db.Decimal(14, 2)
  receivedAt      DateTime         @default(now()) @map("received_at")
  channel         Channel?
  /// Line-by-line attribution of (requested − approved). Each entry carries
  /// { reason, amount, rule, evidence, challengeable }.
  varianceJson    Json             @default("[]") @map("variance_json")
  rawResponse     Json?            @map("raw_response")
  preAuth         PreAuthorization @relation(fields: [preAuthId], references: [id], onDelete: Cascade)
  @@index([facilityId, preAuthId])
  @@map("preauth_response")
}

model Enhancement {
  id              String                @id @default(cuid())
  facilityId      String                @map("facility_id")
  caseId          String                @map("case_id")
  parentPreAuthId String?               @map("parent_preauth_id")
  referenceNo     String                @map("reference_no")
  state           SubmissionState       @default(DRAFT)
  triggerReason   String?               @map("trigger_reason")   // BILLING_GAP | LOS_EXTENSION | NEW_PROCEDURE
  additionalAmount Decimal              @map("additional_amount") @db.Decimal(14, 2)
  revisedTotal    Decimal?              @map("revised_total") @db.Decimal(14, 2)
  justification   String?
  submittedAt     DateTime?             @map("submitted_at")
  correlationId   String?               @map("correlation_id")
  case            InsuranceCase         @relation(fields: [caseId], references: [id])
  responses       EnhancementResponse[]
  @@unique([facilityId, referenceNo])
  @@index([facilityId, caseId])
  @@map("enhancement")
}

model EnhancementResponse {
  id             String      @id @default(cuid())
  facilityId     String      @map("facility_id")
  enhancementId  String      @map("enhancement_id")
  decision       AuthDecision
  approvedAmount Decimal?    @map("approved_amount") @db.Decimal(14, 2)
  receivedAt     DateTime    @default(now()) @map("received_at")
  varianceJson   Json        @default("[]") @map("variance_json")
  rawResponse    Json?       @map("raw_response")
  enhancement    Enhancement @relation(fields: [enhancementId], references: [id], onDelete: Cascade)
  @@index([enhancementId])
  @@map("enhancement_response")
}

model DischargeRequest {
  id             String               @id @default(cuid())
  facilityId     String               @map("facility_id")
  caseId         String               @map("case_id")
  referenceNo    String               @map("reference_no")
  state          SubmissionState      @default(DRAFT)
  /// Computed from rules; submission is blocked while any item is BLOCKING.
  readinessJson  Json                 @default("[]") @map("readiness_json")
  finalBillAmount Decimal?            @map("final_bill_amount") @db.Decimal(14, 2)
  /// The evidentiary timestamp. IRDAI gives the insurer three hours from here.
  submittedAt    DateTime?            @map("submitted_at")
  correlationId  String?              @map("correlation_id")
  case           InsuranceCase        @relation(fields: [caseId], references: [id])
  finalAuths     FinalAuthorization[]
  @@unique([facilityId, referenceNo])
  @@index([facilityId, caseId])
  @@map("discharge_request")
}

model FinalAuthorization {
  id                 String           @id @default(cuid())
  facilityId         String           @map("facility_id")
  dischargeRequestId String           @map("discharge_request_id")
  decision           AuthDecision
  authorisedAmount   Decimal?         @map("authorised_amount") @db.Decimal(14, 2)
  patientPayable     Decimal?         @map("patient_payable") @db.Decimal(14, 2)
  receivedAt         DateTime         @default(now()) @map("received_at")
  varianceJson       Json             @default("[]") @map("variance_json")
  rawResponse        Json?            @map("raw_response")
  dischargeRequest   DischargeRequest @relation(fields: [dischargeRequestId], references: [id], onDelete: Cascade)
  @@index([dischargeRequestId])
  @@map("final_authorization")
}
```

```prisma
// ═══════════════════════════════════════════════════════════════════
//  6 · CLAIM
// ═══════════════════════════════════════════════════════════════════

model Claim {
  id              String            @id @default(cuid())
  facilityId      String            @map("facility_id")
  caseId          String            @map("case_id")
  claimNumber     String            @map("claim_number")     // CLM-2026-004412
  payerClaimNo    String?           @map("payer_claim_no")
  state           SubmissionState   @default(DRAFT)
  claimedAmount   Decimal           @map("claimed_amount") @db.Decimal(14, 2)
  approvedAmount  Decimal?          @map("approved_amount") @db.Decimal(14, 2)
  /// Claim QC result: { checks: 92, passed: 88, warnings: 4, failures: 0, detail: [...] }
  qcJson          Json              @default("{}") @map("qc_json")
  /// Recorded when an executive submits despite warnings. Who, when, why.
  qcOverrideJson  Json?             @map("qc_override_json")
  fhirBundle      Json?             @map("fhir_bundle")
  bundleHash      String?           @map("bundle_hash")
  submissionDeadline DateTime?      @map("submission_deadline")
  case            InsuranceCase     @relation(fields: [caseId], references: [id])
  items           ClaimItem[]
  documents       ClaimDocument[]
  submissions     ClaimSubmission[]
  responses       ClaimResponse[]
  denials         Denial[]
  payments        Payment[]
  @@unique([facilityId, claimNumber])
  @@index([facilityId, caseId])
  @@index([facilityId, state])
  @@map("claim")
}

model ClaimItem {
  id           String          @id @default(cuid())
  facilityId   String          @map("facility_id")
  claimId      String          @map("claim_id")
  billItemId   String?         @map("bill_item_id")
  code         String?
  description  String
  quantity     Decimal         @default(1) @db.Decimal(10, 2)
  unitRate     Decimal?        @map("unit_rate") @db.Decimal(14, 2)
  claimedAmount Decimal        @map("claimed_amount") @db.Decimal(14, 2)
  allowedAmount Decimal?       @map("allowed_amount") @db.Decimal(14, 2)
  deductedAmount Decimal?      @map("deducted_amount") @db.Decimal(14, 2)
  deductionReason String?      @map("deduction_reason")
  payability   ItemPayability  @default(PAYABLE)
  claim        Claim           @relation(fields: [claimId], references: [id], onDelete: Cascade)
  @@index([claimId])
  @@map("claim_item")
}

model ClaimDocument {
  id          String   @id @default(cuid())
  facilityId  String   @map("facility_id")
  claimId     String   @map("claim_id")
  documentId  String   @map("document_id")
  versionHash String   @map("version_hash")
  claim       Claim    @relation(fields: [claimId], references: [id], onDelete: Cascade)
  document    Document @relation(fields: [documentId], references: [id])
  @@unique([claimId, documentId, versionHash])
  @@map("claim_document")
}

model ClaimSubmission {
  id            String   @id @default(cuid())
  facilityId    String   @map("facility_id")
  claimId       String   @map("claim_id")
  attempt       Int      @default(1)
  channel       Channel
  submittedAt   DateTime @default(now()) @map("submitted_at")
  acknowledgedAt DateTime? @map("acknowledged_at")
  correlationId String?  @map("correlation_id")
  apiCallId     String?  @map("api_call_id")
  requestHash   String?  @map("request_hash")
  errorJson     Json?    @map("error_json")
  claim         Claim    @relation(fields: [claimId], references: [id], onDelete: Cascade)
  @@index([claimId])
  @@index([correlationId])
  @@map("claim_submission")
}

model ClaimResponse {
  id             String   @id @default(cuid())
  facilityId     String   @map("facility_id")
  claimId        String   @map("claim_id")
  decision       AuthDecision
  approvedAmount Decimal? @map("approved_amount") @db.Decimal(14, 2)
  deductedAmount Decimal? @map("deducted_amount") @db.Decimal(14, 2)
  receivedAt     DateTime @default(now()) @map("received_at")
  varianceJson   Json     @default("[]") @map("variance_json")
  rawResponse    Json?    @map("raw_response")
  claim          Claim    @relation(fields: [claimId], references: [id], onDelete: Cascade)
  @@index([claimId])
  @@map("claim_response")
}

/// Named PayerQuery, not Query — see §4.1.
model PayerQuery {
  id            String          @id @default(cuid())
  facilityId    String          @map("facility_id")
  caseId        String          @map("case_id")
  queryNumber   String          @map("query_number")      // Q-2026-019281
  payerQueryRef String?         @map("payer_query_ref")
  stage         String                                    // PREAUTH | ENHANCEMENT | DISCHARGE | CLAIM
  category      QueryCategory
  state         QueryState      @default(OPEN)
  askText       String          @map("ask_text")
  receivedAt    DateTime        @default(now()) @map("received_at")
  dueAt         DateTime?       @map("due_at")
  ownerUserId   String?         @map("owner_user_id")
  ownerDepartmentId String?     @map("owner_department_id")
  closedAt      DateTime?       @map("closed_at")
  channel       Channel?
  correlationId String?         @map("correlation_id")
  rawRequest    Json?           @map("raw_request")
  case          InsuranceCase   @relation(fields: [caseId], references: [id])
  responses     QueryResponse[]
  @@unique([facilityId, queryNumber])
  @@index([facilityId, state, dueAt])
  @@index([caseId])
  @@map("payer_query")
}

model QueryResponse {
  id            String     @id @default(cuid())
  facilityId    String     @map("facility_id")
  queryId       String     @map("query_id")
  bodyText      String     @map("body_text")
  /// If AI drafted it, this points at the AiInvocation and the human who signed.
  aiInvocationId String?   @map("ai_invocation_id")
  draftedById   String?    @map("drafted_by_id")
  reviewedById  String?    @map("reviewed_by_id")
  reviewedAt    DateTime?  @map("reviewed_at")
  requiresClinicalSignoff Boolean @default(false) @map("requires_clinical_signoff")
  signedById    String?    @map("signed_by_id")
  signedAt      DateTime?  @map("signed_at")
  sentAt        DateTime?  @map("sent_at")
  documentIds   String[]   @map("document_ids")
  query         PayerQuery @relation(fields: [queryId], references: [id], onDelete: Cascade)
  @@index([queryId])
  @@map("query_response")
}

model Denial {
  id                 String        @id @default(cuid())
  facilityId         String        @map("facility_id")
  claimId            String        @map("claim_id")
  deniedAmount       Decimal       @map("denied_amount") @db.Decimal(14, 2)
  isPartial          Boolean       @default(false) @map("is_partial")
  payerReasonText    String?       @map("payer_reason_text")
  policyClauseRef    String?       @map("policy_clause_ref")
  /// Our position on the clause as applied. Written by A6, confirmed by a manager.
  assessmentJson     Json          @default("{}") @map("assessment_json")
  assessedRecoverable Decimal?     @map("assessed_recoverable") @db.Decimal(14, 2)
  appealViability    String?       @map("appeal_viability")   // HIGH | MEDIUM | LOW | NONE
  appealWindowEndsAt DateTime?     @map("appeal_window_ends_at")
  receivedAt         DateTime      @default(now()) @map("received_at")
  decidedById        String?       @map("decided_by_id")
  decision           String?                                  // APPEAL | ACCEPT
  decidedAt          DateTime?     @map("decided_at")
  claim              Claim         @relation(fields: [claimId], references: [id])
  reasons            DenialReason[]
  appeals            Appeal[]
  @@index([facilityId, receivedAt])
  @@index([claimId])
  @@map("denial")
}

model DenialReason {
  id          String         @id @default(cuid())
  facilityId  String         @map("facility_id")
  denialId    String         @map("denial_id")
  category    DenialCategory
  detail      String?
  amount      Decimal?       @db.Decimal(14, 2)
  claimItemId String?        @map("claim_item_id")
  denial      Denial         @relation(fields: [denialId], references: [id], onDelete: Cascade)
  @@index([facilityId, category])
  @@index([denialId])
  @@map("denial_reason")
}

model Appeal {
  id             String          @id @default(cuid())
  facilityId     String          @map("facility_id")
  denialId       String          @map("denial_id")
  appealNumber   String          @map("appeal_number")
  state          AppealState     @default(DRAFT)
  appealedAmount Decimal         @map("appealed_amount") @db.Decimal(14, 2)
  groundsText    String          @map("grounds_text")
  clauseArgument String?         @map("clause_argument")
  evidenceDocIds String[]        @map("evidence_doc_ids")
  medicalSignedById String?      @map("medical_signed_by_id")
  submittedAt    DateTime?       @map("submitted_at")
  dueAt          DateTime?       @map("due_at")
  denial         Denial          @relation(fields: [denialId], references: [id])
  outcomes       AppealOutcome[]
  @@unique([facilityId, appealNumber])
  @@index([denialId])
  @@map("appeal")
}

model AppealOutcome {
  id              String   @id @default(cuid())
  facilityId      String   @map("facility_id")
  appealId        String   @map("appeal_id")
  result          AppealState
  recoveredAmount Decimal? @map("recovered_amount") @db.Decimal(14, 2)
  receivedAt      DateTime @default(now()) @map("received_at")
  rawResponse     Json?    @map("raw_response")
  appeal          Appeal   @relation(fields: [appealId], references: [id], onDelete: Cascade)
  @@index([appealId])
  @@map("appeal_outcome")
}

// ═══════════════════════════════════════════════════════════════════
//  7 · MONEY
// ═══════════════════════════════════════════════════════════════════

model Bill {
  id            String     @id @default(cuid())
  facilityId    String     @map("facility_id")
  caseId        String?    @map("case_id")
  admissionId   String     @map("admission_id")
  billNumber    String     @map("bill_number")
  isInterim     Boolean    @default(true) @map("is_interim")
  isFinal       Boolean    @default(false) @map("is_final")
  grossAmount   Decimal    @map("gross_amount") @db.Decimal(14, 2)
  discount      Decimal    @default(0) @db.Decimal(14, 2)
  netAmount     Decimal    @map("net_amount") @db.Decimal(14, 2)
  /// Bill validation output: tariff breaches, package conflicts, predicted deductions.
  validationJson Json      @default("{}") @map("validation_json")
  finalisedAt   DateTime?  @map("finalised_at")
  case          InsuranceCase? @relation(fields: [caseId], references: [id])
  admission     Admission  @relation(fields: [admissionId], references: [id])
  items         BillItem[]
  @@unique([facilityId, billNumber])
  @@index([facilityId, caseId])
  @@map("bill")
}

model BillItem {
  id            String         @id @default(cuid())
  facilityId    String         @map("facility_id")
  billId        String         @map("bill_id")
  serviceCode   String?        @map("service_code")
  description   String
  category      String?
  quantity      Decimal        @default(1) @db.Decimal(10, 2)
  unitRate      Decimal        @map("unit_rate") @db.Decimal(14, 2)
  amount        Decimal        @db.Decimal(14, 2)
  payability    ItemPayability @default(PAYABLE)
  /// Which rule produced the payability call, so it can be explained and challenged.
  payabilityRuleId String?     @map("payability_rule_id")
  packageId     String?        @map("package_id")
  tariffId      String?        @map("tariff_id")
  occurredAt    DateTime?      @map("occurred_at")
  bill          Bill           @relation(fields: [billId], references: [id], onDelete: Cascade)
  @@index([billId])
  @@index([facilityId, serviceCode])
  @@map("bill_item")
}

model PatientLiability {
  id            String   @id @default(cuid())
  facilityId    String   @map("facility_id")
  caseId        String   @map("case_id")
  computedAt    DateTime @default(now()) @map("computed_at")
  totalLiability Decimal @map("total_liability") @db.Decimal(14, 2)
  /// [{ component: "CO_PAY", amount: 18750, basis: "policy 10%", challengeable: false }, …]
  breakdownJson Json     @default("[]") @map("breakdown_json")
  isEstimate    Boolean  @default(true) @map("is_estimate")
  communicatedAt DateTime? @map("communicated_at")
  @@index([facilityId, caseId])
  @@map("patient_liability")
}

model Payment {
  id             String        @id @default(cuid())
  facilityId     String        @map("facility_id")
  caseId         String?       @map("case_id")
  claimId        String?       @map("claim_id")
  payerId        String        @map("payer_id")
  state          PaymentState  @default(EXPECTED)
  expectedAmount Decimal?      @map("expected_amount") @db.Decimal(14, 2)
  advisedAmount  Decimal?      @map("advised_amount") @db.Decimal(14, 2)
  receivedAmount Decimal?      @map("received_amount") @db.Decimal(14, 2)
  receivedAt     DateTime?     @map("received_at")
  case           InsuranceCase? @relation(fields: [caseId], references: [id])
  claim          Claim?        @relation(fields: [claimId], references: [id])
  transactions   PaymentTransaction[]
  reconciliations Reconciliation[]
  shortPayments  ShortPayment[]
  @@index([facilityId, state])
  @@index([claimId])
  @@map("payment")
}

/// A payer settlement advice covering many claims. Parsed per payer format.
model PaymentAdvice {
  id            String   @id @default(cuid())
  facilityId    String   @map("facility_id")
  payerId       String   @map("payer_id")
  adviceNumber  String?  @map("advice_number")
  adviceDate    DateTime? @map("advice_date") @db.Date
  totalAmount   Decimal  @map("total_amount") @db.Decimal(14, 2)
  documentId    String?  @map("document_id")
  parsedJson    Json     @default("{}") @map("parsed_json")
  lineCount     Int?     @map("line_count")
  matchedCount  Int?     @map("matched_count")
  ingestedAt    DateTime @default(now()) @map("ingested_at")
  @@index([facilityId, payerId, adviceDate])
  @@map("payment_advice")
}

model PaymentTransaction {
  id          String    @id @default(cuid())
  facilityId  String    @map("facility_id")
  paymentId   String    @map("payment_id")
  amount      Decimal   @db.Decimal(14, 2)
  valueDate   DateTime? @map("value_date") @db.Date
  utrId       String?   @map("utr_id")
  adviceId    String?   @map("advice_id")
  payment     Payment   @relation(fields: [paymentId], references: [id], onDelete: Cascade)
  utr         UtrRecord? @relation(fields: [utrId], references: [id])
  @@index([paymentId])
  @@map("payment_transaction")
}

model UtrRecord {
  id            String   @id @default(cuid())
  facilityId    String   @map("facility_id")
  utr           String
  bankAccount   String?  @map("bank_account")
  amount        Decimal  @db.Decimal(14, 2)
  creditedAt    DateTime @map("credited_at")
  narration     String?
  payerIdGuess  String?  @map("payer_id_guess")
  isMatched     Boolean  @default(false) @map("is_matched")
  transactions  PaymentTransaction[]
  @@unique([facilityId, utr])
  @@index([facilityId, isMatched, creditedAt])
  @@map("utr_record")
}

/// The three-way match: approved vs claimed vs received.
model Reconciliation {
  id             String     @id @default(cuid())
  facilityId     String     @map("facility_id")
  paymentId      String     @map("payment_id")
  claimId        String?    @map("claim_id")
  state          ReconState @default(PENDING)
  approvedAmount Decimal?   @map("approved_amount") @db.Decimal(14, 2)
  claimedAmount  Decimal?   @map("claimed_amount") @db.Decimal(14, 2)
  receivedAmount Decimal?   @map("received_amount") @db.Decimal(14, 2)
  variance       Decimal?   @db.Decimal(14, 2)
  /// Attribution of the variance, each entry with a documented basis.
  attributionJson Json      @default("[]") @map("attribution_json")
  reconciledAt   DateTime?  @map("reconciled_at")
  reconciledById String?    @map("reconciled_by_id")
  payment        Payment    @relation(fields: [paymentId], references: [id])
  @@index([facilityId, state])
  @@map("reconciliation")
}

model ShortPayment {
  id            String   @id @default(cuid())
  facilityId    String   @map("facility_id")
  paymentId     String   @map("payment_id")
  shortfall     Decimal  @db.Decimal(14, 2)
  isExplained   Boolean  @default(false) @map("is_explained")
  explanation   String?
  detectedAt    DateTime @default(now()) @map("detected_at")
  recoveryTaskId String? @map("recovery_task_id")
  payment       Payment  @relation(fields: [paymentId], references: [id])
  @@index([facilityId, isExplained])
  @@map("short_payment")
}

model RecoveryTask {
  id            String     @id @default(cuid())
  facilityId    String     @map("facility_id")
  caseId        String?    @map("case_id")
  kind          String                            // SHORT_PAYMENT | UNAPPEALED_DENIAL | UNCLAIMED_ITEM | TARIFF_ERROR
  amount        Decimal    @db.Decimal(14, 2)
  recoveredAmount Decimal? @map("recovered_amount") @db.Decimal(14, 2)
  basisJson     Json       @default("{}") @map("basis_json")
  state         TaskState  @default(OPEN)
  ownerUserId   String?    @map("owner_user_id")
  dueAt         DateTime?  @map("due_at")
  closedAt      DateTime?  @map("closed_at")
  @@index([facilityId, state, dueAt])
  @@map("recovery_task")
}

/// Terminal, and only ever reached by an explicit human decision.
model WriteOff {
  id            String   @id @default(cuid())
  facilityId    String   @map("facility_id")
  caseId        String   @map("case_id")
  amount        Decimal  @db.Decimal(14, 2)
  reason        String
  category      String?
  approvedById  String   @map("approved_by_id")
  approvedAt    DateTime @default(now()) @map("approved_at")
  @@index([facilityId, approvedAt])
  @@map("write_off")
}
```

```prisma
// ═══════════════════════════════════════════════════════════════════
//  8 · PLATFORM
// ═══════════════════════════════════════════════════════════════════

model Document {
  id             String            @id @default(cuid())
  facilityId     String            @map("facility_id")
  caseId         String?           @map("case_id")
  admissionId    String?           @map("admission_id")
  type           DocumentType
  title          String?
  currentVersion Int               @default(1) @map("current_version")
  scanState      ScanState         @default(PENDING) @map("scan_state")
  extractionState ExtractionState  @default(PENDING) @map("extraction_state")
  /// Extracted fields with per-field confidence and page/bbox provenance.
  extractedJson  Json              @default("{}") @map("extracted_json")
  retentionClass String?           @map("retention_class")
  purgeAfter     DateTime?         @map("purge_after")
  uploadedById   String?           @map("uploaded_by_id")
  createdAt      DateTime          @default(now()) @map("created_at")
  versions       DocumentVersion[]
  preAuthLinks   PreAuthDocument[]
  claimLinks     ClaimDocument[]
  clinicalLinks  ClinicalDocument[]
  @@index([facilityId, caseId])
  @@index([facilityId, type])
  @@map("document")
}

model DocumentVersion {
  id           String    @id @default(cuid())
  facilityId   String    @map("facility_id")
  documentId   String    @map("document_id")
  version      Int
  storageKey   String    @map("storage_key")      // s3://bucket/facility/case/doc/v
  sha256       String
  sizeBytes    Int       @map("size_bytes")
  mimeType     String    @map("mime_type")
  scanState    ScanState @default(PENDING) @map("scan_state")
  scanDetail   String?   @map("scan_detail")
  uploadedById String?   @map("uploaded_by_id")
  createdAt    DateTime  @default(now()) @map("created_at")
  document     Document  @relation(fields: [documentId], references: [id], onDelete: Cascade)
  @@unique([documentId, version])
  @@index([sha256])
  @@map("document_version")
}

model Task {
  id            String        @id @default(cuid())
  facilityId    String        @map("facility_id")
  caseId        String?       @map("case_id")
  kind          String                                 // UPLOAD_DOCUMENT | ANSWER_QUERY | REVIEW_DENIAL | RECOVER_SHORT_PAYMENT
  title         String
  description   String?
  state         TaskState     @default(OPEN)
  priority      TaskPriority  @default(NORMAL)
  amountAtStake Decimal?      @map("amount_at_stake") @db.Decimal(14, 2)
  assigneeId    String?       @map("assignee_id")
  departmentId  String?       @map("department_id")
  dueAt         DateTime?     @map("due_at")
  completedAt   DateTime?     @map("completed_at")
  contextJson   Json          @default("{}") @map("context_json")
  createdAt     DateTime      @default(now()) @map("created_at")
  case          InsuranceCase? @relation(fields: [caseId], references: [id])
  assignee      User?         @relation("TaskAssignee", fields: [assigneeId], references: [id])
  @@index([facilityId, assigneeId, state, dueAt])
  @@index([facilityId, state, priority, dueAt])
  @@index([caseId])
  @@map("task")
}

model SlaClock {
  id            String        @id @default(cuid())
  facilityId    String        @map("facility_id")
  caseId        String?       @map("case_id")
  subjectType   String        @map("subject_type")     // PREAUTH | QUERY | DISCHARGE_REQUEST | CLAIM | APPEAL
  subjectId     String        @map("subject_id")
  kind          SlaKind
  state         SlaState      @default(RUNNING)
  startedAt     DateTime      @map("started_at")
  /// External obligation (regulatory or contractual). Never our internal target.
  deadlineAt    DateTime      @map("deadline_at")
  /// Internal thresholds, always strictly inside deadlineAt. See §8.3.
  warnAt        DateTime      @map("warn_at")
  escalateAt    DateTime      @map("escalate_at")
  stoppedAt     DateTime?     @map("stopped_at")
  breachedAt    DateTime?     @map("breached_at")
  source        String?                                // IRDAI_1H | IRDAI_3H | CONTRACT | GIC_48H | INTERNAL
  case          InsuranceCase? @relation(fields: [caseId], references: [id])
  escalations   Escalation[]
  @@index([facilityId, state, deadlineAt])
  @@index([subjectType, subjectId])
  @@map("sla_clock")
}

model Escalation {
  id          String   @id @default(cuid())
  facilityId  String   @map("facility_id")
  slaClockId  String   @map("sla_clock_id")
  level       Int
  target      String                                  // role key, user id, or payer contact
  raisedAt    DateTime @default(now()) @map("raised_at")
  acknowledgedAt DateTime? @map("acknowledged_at")
  acknowledgedById String? @map("acknowledged_by_id")
  actionNote  String?  @map("action_note")
  slaClock    SlaClock @relation(fields: [slaClockId], references: [id], onDelete: Cascade)
  @@index([slaClockId])
  @@map("escalation")
}

model Notification {
  id          String                 @id @default(cuid())
  facilityId  String                 @map("facility_id")
  caseId      String?                @map("case_id")
  recipientId String?                @map("recipient_id")
  eventType   String                 @map("event_type")
  title       String
  body        String?
  payload     Json                   @default("{}")
  createdAt   DateTime               @default(now()) @map("created_at")
  deliveries  NotificationDelivery[]
  @@index([facilityId, recipientId, createdAt])
  @@map("notification")
}

model NotificationDelivery {
  id             String              @id @default(cuid())
  facilityId     String              @map("facility_id")
  notificationId String              @map("notification_id")
  channel        NotificationChannel
  destination    String?
  state          DeliveryState       @default(QUEUED)
  attempts       Int                 @default(0)
  providerRef    String?             @map("provider_ref")
  sentAt         DateTime?           @map("sent_at")
  failureReason  String?             @map("failure_reason")
  notification   Notification        @relation(fields: [notificationId], references: [id], onDelete: Cascade)
  @@index([notificationId])
  @@index([facilityId, state])
  @@map("notification_delivery")
}

/// Rules are data, authored in P7 Admin, versioned and testable. Never hardcoded.
model Rule {
  id           String        @id @default(cuid())
  facilityId   String?       @map("facility_id")   // null = platform default
  payerId      String?       @map("payer_id")
  kind         RuleKind
  key          String
  name         String
  isActive     Boolean       @default(true) @map("is_active")
  currentVersionId String?   @map("current_version_id")
  versions     RuleVersion[]
  @@unique([facilityId, payerId, kind, key])
  @@index([kind, isActive])
  @@map("rule")
}

model RuleVersion {
  id          String   @id @default(cuid())
  facilityId  String?  @map("facility_id")   // mirrors Rule.facilityId; null = platform default
  ruleId      String   @map("rule_id")
  version     Int
  /// The rule expression itself — a small declarative DSL, not executable code.
  definition  Json
  /// Test cases the rule must pass before activation.
  fixtures    Json     @default("[]")
  createdById String?  @map("created_by_id")
  createdAt   DateTime @default(now()) @map("created_at")
  activatedAt DateTime? @map("activated_at")
  rule        Rule     @relation(fields: [ruleId], references: [id], onDelete: Cascade)
  @@unique([ruleId, version])
  @@map("rule_version")
}

/// Immutable, hash-chained per facility. No update, no delete, ever.
model AuditLog {
  id            String   @id @default(cuid())
  facilityId    String   @map("facility_id")
  sequence      BigInt
  occurredAt    DateTime @default(now()) @map("occurred_at")
  actorUserId   String?  @map("actor_user_id")
  actorRole     String?  @map("actor_role")
  actorIp       String?  @map("actor_ip")
  sessionId     String?  @map("session_id")
  action        String                              // VIEW | CREATE | UPDATE | SUBMIT | APPROVE | EXPORT | PERMISSION_CHANGE
  resourceType  String   @map("resource_type")
  resourceId    String?  @map("resource_id")
  caseId        String?  @map("case_id")
  /// Field-level before/after for material changes. Redacted for read events.
  changesJson   Json?    @map("changes_json")
  reason        String?
  traceId       String?  @map("trace_id")
  prevHash      String?  @map("prev_hash")
  hash          String
  @@unique([facilityId, sequence])
  @@index([facilityId, occurredAt])
  @@index([actorUserId, occurredAt])
  @@index([caseId])
  @@index([resourceType, resourceId])
  @@map("audit_log")
}

model ConsentRecord {
  id             String         @id @default(cuid())
  facilityId     String         @map("facility_id")
  caseId         String?        @map("case_id")
  patientId      String         @map("patient_id")
  purpose        ConsentPurpose
  state          ConsentState   @default(GRANTED)
  noticeVersion  String         @map("notice_version")
  capturedVia    String         @map("captured_via")   // COUNTER_SIGNED | SMS_OTP | APP | KIOSK
  capturedById   String?        @map("captured_by_id")
  grantedAt      DateTime       @default(now()) @map("granted_at")
  withdrawnAt    DateTime?      @map("withdrawn_at")
  evidenceDocId  String?        @map("evidence_doc_id")
  case           InsuranceCase? @relation(fields: [caseId], references: [id])
  @@index([facilityId, patientId, purpose])
  @@map("consent_record")
}

/// Every AI call, with the human decision that followed. This is the artefact
/// that makes DPDP algorithmic due diligence a report rather than an investigation.
model AiInvocation {
  id            String    @id @default(cuid())
  facilityId    String    @map("facility_id")
  caseId        String?   @map("case_id")
  service       String                              // A1…A7
  modelKey      String    @map("model_key")
  modelVersion  String    @map("model_version")
  promptRef     String?   @map("prompt_ref")
  inputRef      String?   @map("input_ref")         // document/version id, never raw PHI
  output        Json      @default("{}")
  confidence    Decimal?  @db.Decimal(4, 3)
  latencyMs     Int?      @map("latency_ms")
  outcome       AiOutcome @default(PENDING_REVIEW)
  reviewedById  String?   @map("reviewed_by_id")
  reviewedAt    DateTime? @map("reviewed_at")
  createdAt     DateTime  @default(now()) @map("created_at")
  @@index([facilityId, service, createdAt])
  @@index([caseId])
  @@map("ai_invocation")
}

model IntegrationChannel {
  id            String        @id @default(cuid())
  facilityId    String        @map("facility_id")
  payerId       String?       @map("payer_id")
  kind          Channel
  priority      Int           @default(100)          // lower wins; the hierarchy in §12.1
  state         ChannelStatus @default(HEALTHY)
  configJson    Json          @default("{}") @map("config_json")   // never secrets
  secretRef     String?       @map("secret_ref")     // pointer into the secret store
  lastHealthyAt DateTime?     @map("last_healthy_at")
  payer         Payer?        @relation(fields: [payerId], references: [id])
  errors        IntegrationError[]
  @@index([facilityId, payerId, priority])
  @@map("integration_channel")
}

model IntegrationError {
  id            String             @id @default(cuid())
  facilityId    String             @map("facility_id")
  channelId     String             @map("channel_id")
  caseId        String?            @map("case_id")
  direction     String                                  // OUTBOUND | INBOUND
  operation     String
  correlationId String?            @map("correlation_id")
  attempt       Int                @default(1)
  errorCode     String?            @map("error_code")
  errorDetail   Json?              @map("error_detail")
  payloadRef    String?            @map("payload_ref")
  isResolved    Boolean            @default(false) @map("is_resolved")
  occurredAt    DateTime           @default(now()) @map("occurred_at")
  channel       IntegrationChannel @relation(fields: [channelId], references: [id])
  @@index([facilityId, isResolved, occurredAt])
  @@index([correlationId])
  @@map("integration_error")
}

/// Transactional outbox. Written in the same transaction as the domain change,
/// drained asynchronously. This is what makes "the DB committed but the queue
/// didn't" impossible. See §6.3.
model OutboxEvent {
  id            String    @id @default(cuid())
  facilityId    String    @map("facility_id")
  aggregateType String    @map("aggregate_type")
  aggregateId   String    @map("aggregate_id")
  type          String
  payload       Json
  traceId       String?   @map("trace_id")
  createdAt     DateTime  @default(now()) @map("created_at")
  publishedAt   DateTime? @map("published_at")
  attempts      Int       @default(0)
  lastError     String?   @map("last_error")
  /// The drain index is PARTIAL — `ON outbox_event (created_at) WHERE published_at
  /// IS NULL` — created in infra/sql because Prisma cannot express partial indexes.
  /// A full (published_at, created_at) index scans and sorts every pending row per
  /// tick and churns one entry per publish; the partial stays at pending-set size.
  /// Measured 4.4 ms vs 0.19 ms at 1M rows (BACKEND-SCALING-PLAN.md §4.7).
  @@index([aggregateType, aggregateId])
  @@map("outbox_event")
}
```

### 4.3 Constraints and RLS — `infra/sql/`

Prisma does not express row-level security or check constraints, so these live in
hand-written migrations that run after every `prisma migrate`. Keep them in
`infra/sql/` and apply them from `prisma/migrations/**/migration.sql`.

**These scripts must be idempotent.** `make migrate` runs them after every
`prisma migrate`, and a second run must be a no-op rather than a pile of
"already exists" errors. Every statement below is written accordingly.

**`infra/sql/01_constraints.sql`**

```sql
-- Helper so CHECK constraints can be added repeatedly without error.
CREATE OR REPLACE FUNCTION ensure_check(tbl text, name text, expr text) RETURNS void AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = name) THEN
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%s)', tbl, name, expr);
  END IF;
END;
$$ LANGUAGE plpgsql;

-- A role grant is scoped at exactly one level.
SELECT ensure_check('user_role_scope', 'user_role_scope_one_level',
  '(group_id IS NOT NULL)::int + (hospital_id IS NOT NULL)::int +
   (facility_id IS NOT NULL)::int + (department_id IS NOT NULL)::int = 1');

-- Money is never negative except where a reversal is explicitly modelled.
SELECT ensure_check('claim',            'claim_amount_nonneg',   'claimed_amount >= 0');
SELECT ensure_check('preauthorization', 'preauth_amount_nonneg', 'requested_amount >= 0');
SELECT ensure_check('bill',             'bill_net_nonneg',       'net_amount >= 0');

-- Internal SLA thresholds must sit strictly inside the external deadline.
SELECT ensure_check('sla_clock', 'sla_thresholds_ordered',
  'started_at < warn_at AND warn_at < escalate_at AND escalate_at < deadline_at');

-- Audit and case events are append-only. Enforced in the database, not by convention.
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'append-only table: % may not be %', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

-- Row-level triggers do NOT fire for TRUNCATE, so each table needs both a
-- row trigger for UPDATE/DELETE and a statement trigger for TRUNCATE.
-- Without the second one, `TRUNCATE audit_log` silently empties the audit log.
DROP TRIGGER IF EXISTS audit_log_append_only  ON audit_log;
DROP TRIGGER IF EXISTS audit_log_no_truncate  ON audit_log;
DROP TRIGGER IF EXISTS case_event_append_only ON case_event;
DROP TRIGGER IF EXISTS case_event_no_truncate ON case_event;

CREATE TRIGGER audit_log_append_only  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW       EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER audit_log_no_truncate  BEFORE TRUNCATE          ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER case_event_append_only BEFORE UPDATE OR DELETE ON case_event
  FOR EACH ROW       EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER case_event_no_truncate BEFORE TRUNCATE          ON case_event
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
```

**`infra/sql/00_roles.sql`**

```sql
-- CREATE ROLE defaults to NOLOGIN — without LOGIN the app cannot connect at all,
-- and without GRANTs it connects and then fails on every table.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'insurance_os_migrate') THEN
    CREATE ROLE insurance_os_migrate LOGIN BYPASSRLS;   -- migrations only
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'insurance_os_app') THEN
    CREATE ROLE insurance_os_app LOGIN;                 -- the application. No BYPASSRLS.
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'insurance_os_drainer') THEN
    CREATE ROLE insurance_os_drainer LOGIN;             -- outbox drainer only. See below.
  END IF;
END $$;

-- Passwords come from the secret store at provisioning time, never from this file.
GRANT USAGE ON SCHEMA public TO insurance_os_app, insurance_os_drainer;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES    IN SCHEMA public TO insurance_os_app;
GRANT USAGE, SELECT           ON ALL SEQUENCES IN SCHEMA public TO insurance_os_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO insurance_os_app;

-- The drainer sees exactly one table and nothing else.
GRANT SELECT, UPDATE ON outbox_event TO insurance_os_drainer;
```

**`infra/sql/02_rls.sql`**

```sql
-- Generated by infra/sql/gen_rls.ts over schema.prisma, so a new table cannot be
-- forgotten. Three shapes, chosen by whether facility_id is NOT NULL, nullable,
-- or the table is the outbox.

-- ── Shape 1: the normal case (facility_id NOT NULL) ────────────────────────
-- SCALAR equality, not the array form. `facility_id = ANY(string_to_array(...))`
-- is index-usable for filtered lookups but blocks ORDERED index scans on PG16:
-- the default case list (ORDER BY opened_at DESC LIMIT 50) degrades to a seq
-- scan + top-N sort over the facility's entire case set — measured 45 ms at
-- 150k rows and growing linearly, vs 0.32 ms with the scalar form, which keeps
-- the (facility_id, opened_at) backward index scan (BACKEND-SCALING-PLAN.md §4.1).
-- A request acts on exactly one facility (X-Facility-Id + FacilityScopeGuard),
-- so the scalar is the natural shape. Group-scoped reads fan out per facility
-- in the service; do NOT re-introduce an OR-of-arrays policy.
ALTER TABLE insurance_case ENABLE ROW LEVEL SECURITY;
ALTER TABLE insurance_case FORCE ROW LEVEL SECURITY;   -- applies to the table owner too
DROP POLICY IF EXISTS tenant_isolation ON insurance_case;
CREATE POLICY tenant_isolation ON insurance_case
  USING      (facility_id = current_setting('app.facility_id', true))
  WITH CHECK (facility_id = current_setting('app.facility_id', true));

-- ── Shape 2: nullable facility_id ─────────────────────────────────────────
-- rule, rule_version and user_role_scope deliberately allow NULL: a NULL means
-- "platform default" or "scoped above facility level". Under shape 1 a NULL
-- never matches ANY(...), so every platform-default rule and every group- or
-- hospital-scoped role grant would become invisible. These get their own shape.
ALTER TABLE rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE rule FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_nullable ON rule;
CREATE POLICY tenant_isolation_nullable ON rule
  USING      (facility_id IS NULL
              OR facility_id = current_setting('app.facility_id', true))
  WITH CHECK (facility_id = current_setting('app.facility_id', true));
  -- note the asymmetry: you may READ a platform default, you may not WRITE one
  -- through the app role. Platform defaults are seeded by migration.

-- ── Shape 3: the outbox ───────────────────────────────────────────────────
-- The drainer must see every facility's rows to publish them, so it cannot
-- operate under a per-facility policy. It is a separate role with access to
-- this one table, and outbox payloads carry identifiers only, never PHI —
-- a rule enforced in code review, listed in §22.
ALTER TABLE outbox_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_event FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS outbox_tenant  ON outbox_event;
DROP POLICY IF EXISTS outbox_drainer ON outbox_event;
CREATE POLICY outbox_tenant  ON outbox_event TO insurance_os_app
  USING      (facility_id = current_setting('app.facility_id', true))
  WITH CHECK (facility_id = current_setting('app.facility_id', true));
CREATE POLICY outbox_drainer ON outbox_event TO insurance_os_drainer
  USING (true) WITH CHECK (true);
```

> **The rule that makes this work:** the application connects as `insurance_os_app`,
> which has no `BYPASSRLS`. If `app.facility_id` is unset, `current_setting(…, true)`
> returns NULL and the equality is NULL — falsy. If it is set to the empty string,
> no `facility_id` equals `''` (they are cuids), so the comparison is false.
> Either way a query with no tenant context returns **zero rows** rather than
> everything. Fail closed, in both directions, by construction — and the P0-26
> suite asserts both, plus (case 7) that the case list still plans as an index
> scan, which is the regression guard against reverting to the array form.
>
> One caveat worth knowing: `set_config(…, true)` is *transaction*-scoped. Outside
> an explicit transaction the value is discarded at the end of the statement that
> set it — which is why `RlsContext.run` always opens a transaction, and why the
> RLS tests in §7.6 must assert inside one.

### 4.4 Migration strategy

| Situation | Approach |
|---|---|
| Additive change (new table, nullable column) | `prisma migrate dev`, ship |
| New non-null column on a populated table | Three deploys: add nullable → backfill job → set not-null |
| Renaming | Never rename in place. Add the new column, dual-write, backfill, cut reads over, drop the old one in a later release |
| Enum value | Additive only. Removing an enum value requires a data migration and an ADR |
| Index | `CREATE INDEX CONCURRENTLY` in a hand-written migration; Prisma's generated index will lock the table |
| RLS policy | Always in `infra/sql/`, always regenerated by `gen-rls.ts` so no table is missed |
| The append-only giants | `audit_log`, `case_event` and `outbox_event` are **declaratively partitioned by month from the first migration** (`occurred_at` / `created_at`), while they are empty and it is free. They are the three tables that grow without bound, and retrofitting partitioning onto a populated hash-chained table means rewriting the chain-read query and re-validating the verifier. Consequence: a unique constraint on a partitioned table must include the partition key, so `audit_log (facility_id, sequence)` is per-`(facility, month)` and the chain carries a head-hash link row across month boundaries (§6.2). Partition creation, archival to S3 and outbox disposal are P0-29's job |

Every migration is reviewed for: does it lock a table, does it need a backfill, and does it leave a window where old and new application versions both run? All three deploys assume rolling restart with both versions live.

---

## 5. Identity, RBAC and tenancy

### 5.1 The three questions every request answers

1. **Who are you?** — OIDC access token, validated against the IdP's JWKS. Answered by `AuthGuard`.
2. **Are you allowed to do this?** — RBAC permission check. Answered by `PermissionGuard`.
3. **Are you allowed to see *these rows*?** — Postgres RLS. Answered by the database.

Question 3 exists because questions 1 and 2 are application code, and application code has bugs. A forgotten `where facilityId` clause is the single most likely way this system leaks one hospital's data to another, and RLS is the layer that makes that impossible rather than unlikely.

### 5.2 Auth flow

```
Browser ──▶ Next.js route handler /api/auth/login
                    │  Authorization Code + PKCE
                    ▼
              OIDC provider  (Keycloak local · hospital IdP production)
                    │  id_token + access_token + refresh_token
                    ▼
        Next.js stores tokens in an httpOnly, SameSite=Lax, Secure cookie
                    │  (tokens never reach client-side JavaScript)
                    ▼
Browser ──▶ Next.js BFF route  ──▶  NestJS API
                                     Authorization: Bearer <access_token>
                                     X-Facility-Id: <selected facility>
                                     X-Request-Id / traceparent
```

The browser never holds a bearer token. Every API call goes through a Next.js route handler that attaches the token server-side. This costs one hop and removes an entire class of XSS token-theft problems.

### 5.3 Permission model

Permissions are strings of the form `<resource>:<action>`, checked by decorator:

```ts
// modules/cases/api/cases.controller.ts
@Post()
@RequirePermission('case:create')
@Idempotent()
async create(@Body() dto: CreateCaseDto, @Ctx() ctx: RequestContext) { … }
```

```ts
// common/guards/permission.guard.ts
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly identity: IdentityService,
  ) {}

  async canActivate(execCtx: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSION_KEY, [
      execCtx.getHandler(),
      execCtx.getClass(),
    ]);
    if (!required?.length) return true;

    const req = execCtx.switchToHttp().getRequest();
    const ctx: RequestContext = req.ctx;

    // Effective permissions are the union across every role the user holds
    // whose scope covers the facility being acted on. Cached in Redis, 60s TTL,
    // invalidated on any user_role_scope write.
    const granted = await this.identity.effectivePermissions(ctx.userId, ctx.facilityId);
    const ok = required.every((p) => granted.has(p));

    if (!ok) {
      throw new ForbiddenError('PERMISSION_DENIED', {
        required,
        // never echo what they *do* have — that is an enumeration oracle
      });
    }
    return true;
  }
}
```

Role → permission mapping is seeded from `prisma/seed.ts` and mirrors §9.1 of the Foundation Document. The seed is the source of truth for the eight standard roles; a hospital may add roles but may not edit the system ones (`Role.isSystem`).

### 5.4 Tenancy — how RLS is actually set

Every transaction opens by setting the session variables the RLS policies read. This is the one place in the codebase that sets session state with `$executeRaw`, and the inputs are re-validated before they reach it.

```ts
// infrastructure/postgres/rls-context.ts
@Injectable()
export class RlsContext {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Runs `fn` inside a transaction with tenant context set.
   * Nothing in this codebase touches the database outside this method.
   */
  async run<T>(ctx: RequestContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
    // Defence in depth: these values come from a validated JWT and a guard,
    // but they end up in SQL, so they are re-validated here.
    assertCuid(ctx.facilityId);   // the ONE facility this request acts on (§5.4 note below)
    assertCuid(ctx.userId);

    return this.prisma.$transaction(async (tx) => {
      // set_config(..., true) => scoped to this transaction, reset on commit/rollback.
      // Parameterised, so the ids are never string-concatenated into SQL.
      // One statement, not three — three round trips per transaction adds up.
      // ALWAYS is_local = true: a session-scoped set_config leaks tenant context
      // across pooled connections the day PgBouncer arrives (demonstrated in
      // BACKEND-SCALING-PLAN.md §4.3), and nothing resets it between clients.
      await tx.$executeRaw`SELECT set_config('app.facility_id', ${ctx.facilityId}, true),
                                  set_config('app.user_id',     ${ctx.userId}, true),
                                  set_config('app.role',        ${ctx.primaryRole}, true)`;
      return fn(tx);
    }, {
      timeout: 15_000,
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    });
  }
}
```

**One facility per transaction, by design.** The RLS policies compare against the scalar `app.facility_id` (§4.3, shape 1) because the scalar preserves ordered index scans and the array form does not. A user scoped to several facilities still acts on one per request (`X-Facility-Id`); the rare genuinely cross-facility read (Control Tower rollups, Phase 2) **fans out per facility in the service** and merges in memory — it does not get a wider policy. Two rules follow: `set_config` is called nowhere outside this class, and never session-scoped — both lint-enforced (P0-28). **No outbound I/O inside `run()`** — no HTTP, ClamAV, S3 or AI call while a pooled connection is held; one endpoint awaiting a 500 ms call inside a transaction drains a 30-connection pool at ~1 rps.

**Background jobs.** A BullMQ processor has no HTTP request and therefore no `RequestContext`. Every job payload carries `facilityId` and an actor (`system:sla-engine`, `system:outbox-drainer`), and the processor builds a synthetic context before calling `RlsContext.run`. A job that cannot name its facility is a bug, and `BaseProcessor` throws on one.

**External portals.** P8 (payer) and P9 (patient) are scoped to a *single case*, not a facility. They use a short-lived signed grant token carrying `caseId`; the guard resolves it to a context whose `facilityIds` is the case's facility and additionally applies a `caseId` filter at the repository layer. RLS keeps them inside the facility; the repository filter keeps them inside the one case.

---

## 6. The audit and event spine

Three separate mechanisms, often confused. They are not the same thing.

| Mechanism | Purpose | Table | Written by |
|---|---|---|---|
| **Audit log** | Regulatory and forensic: who did what, when, from where | `audit_log` | Reads: `ReadAuditInterceptor`, automatically. Writes: `audit.append(tx, …)` explicitly, inside the domain transaction |
| **Case event** | The case's own history and state transitions; drives the timeline UI | `case_event` | The case engine, explicitly |
| **Outbox event** | Reliable async delivery to other modules and to queues | `outbox_event` | Any service, inside the domain transaction |

A single action typically writes all three. Creating a pre-auth writes an audit entry (`SUBMIT preauthorization`), a case event (`PREAUTH_SUBMITTED`, advancing the state machine), and an outbox event (`preauth.submitted`, which the SLA module consumes to start the one-hour clock).

Note the split on audit: a **read** is audited by the global interceptor, after the response, outside any transaction. A **write** is audited by the service, inside the same transaction as the change — an interceptor cannot do that, because by the time it runs the transaction has already committed and a rolled-back change would leave a phantom audit entry claiming it happened.

### 6.1 Case events

```ts
// modules/cases/domain/case.events.ts
export type CaseEventType =
  | 'CASE_REGISTERED'      | 'ELIGIBILITY_VERIFIED'
  | 'PREAUTH_SUBMITTED'    | 'PREAUTH_RESPONDED'
  | 'ENHANCEMENT_RAISED'   | 'ENHANCEMENT_RESPONDED'
  | 'DISCHARGE_REQUESTED'  | 'FINAL_AUTHORISED'
  | 'CLAIM_SUBMITTED'      | 'CLAIM_RESPONDED'
  | 'QUERY_RECEIVED'       | 'QUERY_ANSWERED'
  | 'DENIAL_RECORDED'      | 'APPEAL_SUBMITTED'   | 'APPEAL_DECIDED'
  | 'PAYMENT_PENDING'      | 'PAYMENT_RECEIVED'   | 'RECOVERY_RAISED'  | 'RECONCILED'
  | 'TREATMENT_STARTED'    | 'DENIAL_ACCEPTED'
  | 'WRITTEN_OFF'          | 'CASE_CLOSED'        | 'CASE_CANCELLED';

/** Total by construction. Record<CaseState, …> makes the compiler reject a new
 *  state that has no event — otherwise eventTypeFor returns undefined into a
 *  NOT NULL column, and a cancelled case leaves no trace on the timeline. */
export const EVENT_FOR_STATE: Record<CaseState, CaseEventType> = {
  REGISTERED: 'CASE_REGISTERED',            ELIGIBILITY_VERIFIED: 'ELIGIBILITY_VERIFIED',
  PREAUTH_SUBMITTED: 'PREAUTH_SUBMITTED',   PREAUTH_QUERIED: 'QUERY_RECEIVED',
  PREAUTH_APPROVED: 'PREAUTH_RESPONDED',    PREAUTH_REJECTED: 'PREAUTH_RESPONDED',
  TREATMENT_ONGOING: 'TREATMENT_STARTED',   DISCHARGE_AUTH_PENDING: 'DISCHARGE_REQUESTED',
  DISCHARGED: 'FINAL_AUTHORISED',           CLAIM_SUBMITTED: 'CLAIM_SUBMITTED',
  CLAIM_QUERIED: 'QUERY_RECEIVED',          CLAIM_APPROVED: 'CLAIM_RESPONDED',
  CLAIM_DENIED: 'DENIAL_RECORDED',          APPEAL_PENDING: 'APPEAL_SUBMITTED',
  APPEAL_DECIDED: 'APPEAL_DECIDED',         ACCEPTED_AS_DENIED: 'DENIAL_ACCEPTED',
  PAYMENT_PENDING: 'PAYMENT_PENDING',       PAID: 'PAYMENT_RECEIVED',
  RECOVERY_PENDING: 'RECOVERY_RAISED',      RECONCILED: 'RECONCILED',
  WRITTEN_OFF: 'WRITTEN_OFF',               CLOSED: 'CASE_CLOSED',
  CANCELLED: 'CASE_CANCELLED',
};
export const eventTypeFor = (s: CaseState): CaseEventType => EVENT_FOR_STATE[s];

export interface CaseEventInput {
  type: CaseEventType;
  fromState?: CaseState;
  toState?: CaseState;
  payload: Record<string, unknown>;
  reason?: string;
  correlationId?: string;
}
```

### 6.2 Hash chaining

Both `case_event` and `audit_log` are hash-chained so that a deleted or altered row is detectable. The insert must read the previous hash and write the new one atomically, which Prisma cannot express — so it is raw SQL, inside the caller's transaction.

```ts
// modules/audit/infrastructure/audit.repository.ts
async append(tx: Tx, entry: AuditEntry): Promise<void> {
  // Serialises appends per facility so two concurrent writers cannot read the
  // same prev_hash and fork the chain. Note the cost: pg_advisory_xact_lock is
  // held until the CALLER's transaction commits, not until this statement ends,
  // so all writes for one facility serialise for that whole span. Keep domain
  // transactions short, and call append() as late in them as possible.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${entry.facilityId}))`;

  await tx.$executeRaw`
    WITH prev AS (
      SELECT sequence, hash FROM audit_log
      WHERE facility_id = ${entry.facilityId}
      ORDER BY sequence DESC LIMIT 1
    )
    INSERT INTO audit_log (
      id, facility_id, sequence, occurred_at, actor_user_id, actor_role, actor_ip,
      session_id, action, resource_type, resource_id, case_id, changes_json,
      reason, trace_id, prev_hash, hash
    )
    SELECT
      ${entry.id}, ${entry.facilityId},
      COALESCE((SELECT sequence FROM prev), 0) + 1,
      ${entry.occurredAt}, ${entry.actorUserId}, ${entry.actorRole}, ${entry.actorIp},
      ${entry.sessionId}, ${entry.action}, ${entry.resourceType}, ${entry.resourceId},
      ${entry.caseId}, ${entry.changes}::jsonb, ${entry.reason}, ${entry.traceId},
      (SELECT hash FROM prev),
      encode(digest(
        COALESCE((SELECT hash FROM prev), '') || ${entry.canonicalPayload}, 'sha256'
      ), 'hex')
  `;
}
```

`canonicalPayload` is a deterministic serialisation — sorted keys, no whitespace, UTC ISO-8601 timestamps — computed in TypeScript. If serialisation is not deterministic, chain verification fails spuriously and you will not trust it, which defeats the purpose.

**Lock ordering — a correctness rule, not a preference.** The advisory lock above is one of four serialisation points (numbering row, case row `FOR UPDATE`, this lock, the `case_event (case_id, sequence)` unique index). Individually each is safe; interleaved in different orders they deadlock — reproduced in two sessions in `BACKEND-SCALING-PLAN.md` §4.5. Every mutating transaction therefore follows the canonical order in build-spec invariant §3.8: numbering row (creation only) → case row `FOR UPDATE` → domain writes → `audit.append` (this lock, acquired **last**) → `caseEvents.append` → `outbox.emit` — and no `case_event` is ever inserted without holding that case's row lock. Throughput context: the chain sustains ~1,300 appends/s per facility when the lock window is just insert+commit, and exactly 1/(window) otherwise — measured 115/s with 5 ms of work inside it. Append late.

**Month boundaries.** `audit_log` and `case_event` are partitioned by month (§4.4), and a partitioned unique constraint must include the partition key — so the sequence is per-`(facility, month)` and the first entry of each month carries the previous month's head hash as its `prevHash` link. Verification is **checkpointed**: the job persists `(facility, lastVerifiedSequence, headHash)` and verifies only new rows nightly, with a full re-walk monthly — a full nightly walk is O(all rows ever) and stops fitting the night window in year two.

### 6.3 The outbox

The problem: a domain change commits to Postgres, then the process dies before it enqueues the job. The state is now inconsistent and nothing will fix it. The outbox makes the enqueue part of the same transaction.

```ts
// application layer — inside RlsContext.run
await tx.insuranceCase.update({ where: { id }, data: { state: 'PREAUTH_SUBMITTED' } });
await this.caseEvents.append(tx, { type: 'PREAUTH_SUBMITTED', … });
await this.audit.append(tx, { action: 'SUBMIT', resourceType: 'preauthorization', … });
await this.outbox.emit(tx, {
  aggregateType: 'InsuranceCase',
  aggregateId:   caseId,
  type:          'preauth.submitted',
  payload:       { caseId, preAuthId, requestedAmount, submittedAt },
});
// one transaction. all four commit or none do.
```

The drainer is a single repeatable BullMQ job:

```ts
// infrastructure/queue/outbox-drainer.processor.ts
//
// Runs on its own Prisma client, connected as `insurance_os_drainer` — the one
// role allowed to see every facility's outbox rows (§4.3, shape 3). It has
// SELECT/UPDATE on this table and nothing else.
//
// Two things this code must get right and the obvious version gets wrong:
//   1. FOR UPDATE only holds a lock for the life of its transaction. Claiming
//      in one statement and updating in another releases the lock in between,
//      so two drainers can publish the same row. Claim and mark in ONE
//      interactive transaction.
//   2. $queryRaw returns raw column names, not Prisma's camelCase mapping.
//      Alias explicitly or `row.traceId` is silently undefined.

const claimed = await this.drainerPrisma.$transaction(async (tx) => {
  const rows = await tx.$queryRaw<OutboxRow[]>`
    SELECT id, type, payload, trace_id AS "traceId", facility_id AS "facilityId"
    FROM outbox_event
    WHERE published_at IS NULL AND attempts < 20
    ORDER BY created_at
    LIMIT 500
    FOR UPDATE SKIP LOCKED
  `;
  // Mark them in the same transaction that holds the locks. A crash after this
  // point loses at most one batch, which the at-least-once contract permits.
  if (rows.length) {
    await tx.outboxEvent.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data:  { publishedAt: new Date() },
    });
  }
  return rows;
});

for (const row of claimed) {
  try {
    await this.bus.publish(row.type, row.payload, { traceId: row.traceId });
  } catch (err) {
    // Publishing failed after we marked it — put it back for the next pass.
    await this.drainerPrisma.outboxEvent.update({
      where: { id: row.id },
      data: { publishedAt: null, attempts: { increment: 1 }, lastError: String(err) },
    });
  }
}
```

**The delivery contract is at-least-once and out-of-order.** Never exactly-once, and never globally ordered — a second drainer (the 20× scaling move; `SKIP LOCKED` claim-and-mark already makes it correct) reorders events across batches. Every handler either checks a natural key or records `(eventId, handlerName)` in a processed-events table before acting, and consumers that care about sequence key on the aggregate and use the `case_event.sequence` column to reject stale — never on arrival order. This is already the stated contract for NHCX callbacks (§12.2); it is the internal one too, stated here before consumers exist to assume otherwise.

**Drain mechanics** (`BACKEND-SCALING-PLAN.md` §4.7): the claim query runs against the partial index (§4.2 — `WHERE published_at IS NULL`, measured 0.19 ms vs 4.4 ms at 1M rows); batch is 500, and a batch that comes back full triggers an immediate re-drain instead of waiting out the interval, lifting the ceiling from batch/interval ≈ 200 ev/s to ~2–5k ev/s — enough that a 4,000-row tariff import doesn't visibly lag the spine.

---

## 7. The vertical slice — `modules/cases/`

This is the pattern. Read it once, then copy its shape for the other nineteen modules.

### 7.1 Contract — `packages/contracts/src/cases.ts`

Written once, imported by the NestJS controller and by the React form. Neither side can drift.

```ts
import { z } from 'zod';

export const CaseState = z.enum([
  'REGISTERED', 'ELIGIBILITY_VERIFIED', 'PREAUTH_SUBMITTED', 'PREAUTH_QUERIED',
  'PREAUTH_APPROVED', 'PREAUTH_REJECTED', 'TREATMENT_ONGOING', 'DISCHARGE_AUTH_PENDING',
  'DISCHARGED', 'CLAIM_SUBMITTED', 'CLAIM_QUERIED', 'CLAIM_APPROVED', 'CLAIM_DENIED',
  'APPEAL_PENDING', 'APPEAL_DECIDED', 'ACCEPTED_AS_DENIED', 'PAYMENT_PENDING',
  'PAID', 'RECOVERY_PENDING', 'RECONCILED', 'WRITTEN_OFF', 'CLOSED', 'CANCELLED',
]);
/** Every Zod schema exports its inferred type under the same name. Without this
 *  the schema is a value only, and `to: CaseState` in a signature is TS2749. */
export type CaseState = z.infer<typeof CaseState>;

/** Money crosses the wire as a decimal string, never a JS number.
 *  0.1 + 0.2 !== 0.3 and claim amounts are not a place to discover that. */
export const Money = z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/, 'invalid amount');

export const CreateCaseInput = z.object({
  patientId:     z.string().cuid(),
  admissionId:   z.string().cuid().optional(),
  payerId:       z.string().cuid(),
  policyId:      z.string().cuid().optional(),
  memberId:      z.string().cuid().optional(),
  mode:          z.enum(['CASHLESS', 'REIMBURSEMENT']).default('CASHLESS'),
  estimatedAmount: Money.optional(),
  consent: z.object({
    purpose:       z.enum(['CLAIM_PROCESSING']),
    noticeVersion: z.string().min(1),
    capturedVia:   z.enum(['COUNTER_SIGNED', 'SMS_OTP', 'APP', 'KIOSK']),
  }),
});
export type CreateCaseInput = z.infer<typeof CreateCaseInput>;

export const TransitionCaseInput = z.object({
  toState: CaseState,
  reason:  z.string().min(3).max(500),
});
export type TransitionCaseInput = z.infer<typeof TransitionCaseInput>;

export const CaseSummary = z.object({
  id: z.string(), caseNumber: z.string(), state: CaseState,
  mode: z.enum(['CASHLESS', 'REIMBURSEMENT']),
  patient: z.object({ id: z.string(), fullName: z.string(), uhid: z.string() }),
  payer:   z.object({ id: z.string(), name: z.string(), type: z.string() }),
  approvedAmount: Money.nullable(),
  claimedAmount:  Money.nullable(),
  patientLiability: Money.nullable(),
  openedAt: z.string().datetime(),
  slaState: z.enum(['RUNNING', 'WARNING', 'ESCALATED', 'BREACHED', 'MET']).nullable(),
  nextDeadlineAt: z.string().datetime().nullable(),
});
export type CaseSummary = z.infer<typeof CaseSummary>;
```

### 7.2 State machine — `modules/cases/domain/case.state-machine.ts`

Pure. No Nest, no Prisma, no clock. Unit-testable in milliseconds, and the place every invalid transition is caught.

```ts
import { CaseState } from './case.types';
import { InvalidTransitionError } from './errors';

type Guard = (c: CaseContext) => true | string;

const requireReconciled: Guard = (c) =>
  c.isReconciled || 'case cannot close before it is reconciled';

const requireHumanWriteOff: Guard = (c) =>
  (c.hasWriteOffApproval && !!c.actorHasPermission('case:write_off')) ||
  'write-off requires an explicit approval by an authorised user';

const TRANSITIONS: Record<CaseState, { to: CaseState; guards?: Guard[] }[]> = {
  REGISTERED: [
    { to: 'ELIGIBILITY_VERIFIED' },
    { to: 'CANCELLED' },
  ],
  ELIGIBILITY_VERIFIED: [
    { to: 'PREAUTH_SUBMITTED' },
    { to: 'DISCHARGED' },              // reimbursement path — no pre-auth
    { to: 'CANCELLED' },
  ],
  PREAUTH_SUBMITTED: [
    { to: 'PREAUTH_QUERIED' }, { to: 'PREAUTH_APPROVED' }, { to: 'PREAUTH_REJECTED' },
  ],
  PREAUTH_QUERIED:  [{ to: 'PREAUTH_SUBMITTED' }, { to: 'PREAUTH_REJECTED' }],
  PREAUTH_APPROVED: [{ to: 'TREATMENT_ONGOING' }],
  PREAUTH_REJECTED: [{ to: 'DISCHARGED' }, { to: 'CANCELLED' }],
  TREATMENT_ONGOING:      [{ to: 'DISCHARGE_AUTH_PENDING' }],
  DISCHARGE_AUTH_PENDING: [{ to: 'DISCHARGED' }],
  DISCHARGED:             [{ to: 'CLAIM_SUBMITTED' }],
  CLAIM_SUBMITTED: [
    { to: 'CLAIM_QUERIED' }, { to: 'CLAIM_APPROVED' }, { to: 'CLAIM_DENIED' },
  ],
  CLAIM_QUERIED:  [{ to: 'CLAIM_SUBMITTED' }, { to: 'CLAIM_APPROVED' }, { to: 'CLAIM_DENIED' }],
  CLAIM_APPROVED: [{ to: 'PAYMENT_PENDING' }],
  CLAIM_DENIED:   [{ to: 'APPEAL_PENDING' }, { to: 'ACCEPTED_AS_DENIED' }],
  APPEAL_PENDING: [{ to: 'APPEAL_DECIDED' }],
  APPEAL_DECIDED: [
    { to: 'PAYMENT_PENDING' },
    { to: 'WRITTEN_OFF', guards: [requireHumanWriteOff] },
  ],
  ACCEPTED_AS_DENIED: [{ to: 'WRITTEN_OFF', guards: [requireHumanWriteOff] }],
  PAYMENT_PENDING:  [{ to: 'PAID' }],
  PAID:             [{ to: 'RECONCILED' }, { to: 'RECOVERY_PENDING' }],
  RECOVERY_PENDING: [{ to: 'RECONCILED' }, { to: 'WRITTEN_OFF', guards: [requireHumanWriteOff] }],
  RECONCILED:  [{ to: 'CLOSED', guards: [requireReconciled] }],
  WRITTEN_OFF: [],   // terminal
  CLOSED:      [],   // terminal
  CANCELLED:   [],   // terminal
};

export function assertTransition(from: CaseState, to: CaseState, ctx: CaseContext): void {
  const edge = TRANSITIONS[from]?.find((e) => e.to === to);
  if (!edge) throw new InvalidTransitionError(from, to);

  for (const guard of edge.guards ?? []) {
    const result = guard(ctx);
    if (result !== true) throw new InvalidTransitionError(from, to, result);
  }
}

export const isTerminal = (s: CaseState) => TRANSITIONS[s].length === 0;
```

### 7.3 Service — `modules/cases/application/cases.service.ts`

Where the use case lives: transaction, invariants, events, audit, outbox.

```ts
@Injectable()
export class CasesService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: CasesRepository,
    private readonly events: CaseEventService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly numbering: NumberingService,
    private readonly consent: ConsentService,
  ) {}

  async create(input: CreateCaseInput, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      // Consent is captured before the case exists, not bolted on afterwards.
      // DPDP notice-and-purpose is a precondition of processing, not a checkbox.
      const consent = await this.consent.record(tx, {
        patientId:     input.patientId,
        purpose:       input.consent.purpose,
        noticeVersion: input.consent.noticeVersion,
        capturedVia:   input.consent.capturedVia,
        capturedById:  ctx.userId,
        facilityId:    ctx.facilityId,
      });

      const caseNumber = await this.numbering.next(tx, ctx.facilityId, 'INS');

      const created = await this.repo.create(tx, {
        facilityId: ctx.facilityId,
        caseNumber,
        state: 'REGISTERED',
        mode:  input.mode,
        patientId:   input.patientId,
        admissionId: input.admissionId,
        payerId:     input.payerId,
        policyId:    input.policyId,
        memberId:    input.memberId,
        estimatedAmount: input.estimatedAmount ? new Decimal(input.estimatedAmount) : null,
      });

      await this.consent.linkToCase(tx, consent.id, created.id);

      await this.events.append(tx, created.id, {
        type: 'CASE_REGISTERED',
        toState: 'REGISTERED',
        payload: { payerId: input.payerId, mode: input.mode, consentId: consent.id },
      }, ctx);

      await this.audit.append(tx, {
        facilityId: ctx.facilityId, action: 'CREATE',
        resourceType: 'insurance_case', resourceId: created.id, caseId: created.id,
        actorUserId: ctx.userId, actorRole: ctx.primaryRole,
        actorIp: ctx.ip, sessionId: ctx.sessionId, traceId: ctx.traceId,
      });

      // Downstream reacts to this: eligibility auto-checks, workflow creates the
      // first task, sla starts the Cashless Everywhere intimation clock if the
      // admission is planned. None of that is this service's business.
      await this.outbox.emit(tx, {
        facilityId: ctx.facilityId,
        aggregateType: 'InsuranceCase', aggregateId: created.id,
        type: 'case.registered',
        payload: {
          caseId: created.id, caseNumber, payerId: input.payerId,
          patientId: input.patientId, admissionId: input.admissionId, mode: input.mode,
        },
        traceId: ctx.traceId,
      });

      return toSummary(created);
    });
  }

  async transition(caseId: string, to: CaseState, reason: string, ctx: RequestContext) {
    return this.rls.run(ctx, async (tx) => {
      // SELECT … FOR UPDATE. Two executives acting on one case at the same moment
      // is not hypothetical — it happens at every discharge.
      const current = await this.repo.findForUpdate(tx, caseId);
      if (!current) throw new NotFoundError('CASE_NOT_FOUND', { caseId });

      assertTransition(current.state, to, await this.buildContext(tx, current, ctx));

      const updated = await this.repo.updateState(tx, caseId, to);

      await this.events.append(tx, caseId, {
        type: eventTypeFor(to),
        fromState: current.state, toState: to,
        payload: {}, reason,
      }, ctx);

      await this.audit.append(tx, {
        facilityId: ctx.facilityId, action: 'UPDATE',
        resourceType: 'insurance_case', resourceId: caseId, caseId,
        changes: { state: { from: current.state, to } }, reason,
        actorUserId: ctx.userId, actorRole: ctx.primaryRole,
        actorIp: ctx.ip, sessionId: ctx.sessionId, traceId: ctx.traceId,
      });

      await this.outbox.emit(tx, {
        facilityId: ctx.facilityId,
        aggregateType: 'InsuranceCase', aggregateId: caseId,
        type: `case.${to.toLowerCase()}`,
        payload: { caseId, from: current.state, to },
        traceId: ctx.traceId,
      });

      return toSummary(updated);
    });
  }
}
```

### 7.4 Controller — `modules/cases/api/cases.controller.ts`

Thin by design. Parse, authorise, delegate, serialise.

```ts
@ApiTags('cases')
@Controller('v1/cases')
// No @UseGuards here: AuthGuard, PermissionGuard and FacilityScopeGuard are
// registered globally in app.module.ts (§3.5). Repeating them at the controller
// runs each one twice per request, including a second token validation.
export class CasesController {
  constructor(private readonly cases: CasesService) {}

  @Post()
  @RequirePermission('case:create')
  @Idempotent()                              // Idempotency-Key header required
  @ApiCreatedResponse({ type: CaseSummaryDto })
  create(@Body(new ZodValidationPipe(CreateCaseInput)) dto: CreateCaseInput,
         @Ctx() ctx: RequestContext) {
    return this.cases.create(dto, ctx);
  }

  @Get()
  @RequirePermission('case:read')
  list(@Query(new ZodValidationPipe(ListCasesQuery)) q: ListCasesQuery,
       @Ctx() ctx: RequestContext) {
    return this.cases.list(q, ctx);
  }

  @Get(':id')
  @RequirePermission('case:read')
  get(@Param('id', CuidPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.cases.getDetail(id, ctx);
  }

  @Get(':id/timeline')
  @RequirePermission('case:read')
  timeline(@Param('id', CuidPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.cases.timeline(id, ctx);
  }

  @Post(':id/transition')
  @RequirePermission('case:transition')
  @Idempotent()
  transition(@Param('id', CuidPipe) id: string,
             @Body(new ZodValidationPipe(TransitionCaseInput)) dto: TransitionCaseInput,
             @Ctx() ctx: RequestContext) {
    return this.cases.transition(id, dto.toState, dto.reason, ctx);
  }
}
```

### 7.5 Repository — `modules/cases/infrastructure/cases.repository.ts`

The only file in this module that imports Prisma. Note that it never adds a `facilityId` filter — RLS does that, and duplicating it here would hide an RLS misconfiguration rather than expose it.

```ts
@Injectable()
export class CasesRepository {
  async create(tx: Tx, data: CreateCaseData) {
    return tx.insuranceCase.create({ data, include: CASE_SUMMARY_INCLUDE });
  }

  async findForUpdate(tx: Tx, id: string) {
    const [row] = await tx.$queryRaw<CaseRow[]>`
      SELECT * FROM insurance_case WHERE id = ${id} FOR UPDATE
    `;
    return row ?? null;
  }

  async updateState(tx: Tx, id: string, state: CaseState) {
    return tx.insuranceCase.update({
      where: { id }, data: { state }, include: CASE_SUMMARY_INCLUDE,
    });
  }

  /** Keyset pagination. OFFSET degrades badly past a few thousand cases. */
  async list(tx: Tx, q: ListCasesQuery) {
    return tx.insuranceCase.findMany({
      where: {
        state:   q.state   ? { in: q.state }   : undefined,
        payerId: q.payerId ? { in: q.payerId } : undefined,
        openedAt: q.from ? { gte: q.from, lte: q.to } : undefined,
      },
      include: CASE_SUMMARY_INCLUDE,
      orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
      cursor: q.cursor ? { id: q.cursor } : undefined,
      skip:   q.cursor ? 1 : 0,
      take:   Math.min(q.limit ?? 50, 200),
    });
  }
}
```

### 7.6 Tests — `modules/cases/__tests__/`

Three levels, three purposes:

```ts
// case.state-machine.spec.ts — pure, no I/O, runs in milliseconds
describe('case state machine', () => {
  it('has no direct PAID -> CLOSED edge at all', () => {
    expect(() => assertTransition('PAID', 'CLOSED', ctx({ isReconciled: true })))
      .toThrow(InvalidTransitionError);
  });

  it('refuses RECONCILED -> CLOSED while the guard is unsatisfied', () => {
    // Distinct from the test above: here the edge EXISTS and the guard rejects.
    // Asserting on the message proves the guard ran, not just that the edge is missing.
    expect(() => assertTransition('RECONCILED', 'CLOSED', ctx({ isReconciled: false })))
      .toThrow(/before it is reconciled/);
  });

  it('refuses WRITTEN_OFF without an authorised human approval', () => {
    expect(() => assertTransition('ACCEPTED_AS_DENIED', 'WRITTEN_OFF',
      ctx({ hasWriteOffApproval: false }))).toThrow(/explicit approval/);
  });

  it('allows the reimbursement path to skip pre-auth entirely', () => {
    expect(() => assertTransition('ELIGIBILITY_VERIFIED', 'DISCHARGED', ctx()))
      .not.toThrow();
  });

  it('has no edges out of any terminal state', () => {
    for (const s of ['CLOSED', 'WRITTEN_OFF', 'CANCELLED'] as const) {
      expect(isTerminal(s)).toBe(true);
    }
  });
});

// cases.service.spec.ts — real Postgres via testcontainers, mocked queue
it('writes case event, audit entry and outbox row in one transaction', async () => {
  const created = await service.create(input, ctx);
  expect(await countCaseEvents(created.id)).toBe(1);
  expect(await countAuditEntries(created.id)).toBe(1);
  expect(await countOutbox('case.registered')).toBe(1);
});

it('rolls all three back when the outbox write fails', async () => {
  outbox.emit.mockRejectedValueOnce(new Error('boom'));
  await expect(service.create(input, ctx)).rejects.toThrow();
  expect(await countCases()).toBe(0);      // nothing partially committed
});

// rls.e2e-spec.ts — the test that matters most
//
// Both statements MUST be in one interactive transaction. set_config(…, true) is
// transaction-scoped: run outside a transaction it is discarded at the end of
// that statement, so the findMany would execute with the setting *unset* and the
// test would pass for the wrong reason — it would still pass if the empty-string
// case failed open, which is exactly the case it claims to cover.
it('returns zero rows when the facility context is empty', async () => {
  await prismaAsAppRole.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.facility_id', '', true)`;
    expect(await tx.insuranceCase.findMany()).toHaveLength(0);   // fail closed
  });
});

it('returns zero rows when the facility context was never set', async () => {
  await prismaAsAppRole.$transaction(async (tx) => {
    expect(await tx.insuranceCase.findMany()).toHaveLength(0);
  });
});

it('cannot read another facility even with a known case id', async () => {
  const other = await seedCaseIn('facility-B');
  const rows = await asFacility('facility-A', (tx) =>
    tx.insuranceCase.findMany({ where: { id: other.id } }));
  expect(rows).toHaveLength(0);
});
```

> **The RLS e2e tests are not optional and are not "nice to have".** They are the only proof that tenant isolation actually works. Run them in CI on every commit, against real Postgres, as the `insurance_os_app` role — never as the migration role.

---

## 8. Async — Redis and BullMQ

### 8.1 Queue topology

Every queue is registered in one file, `infrastructure/queue/queues.ts`, so the full set is visible at a glance.

| Queue | Owner module | Job kinds | Concurrency | Retry |
|---|---|---|---|---|
| `outbox` | platform | drain | 1 (repeatable, 1s; batch 500, re-drains immediately while batches return full — §6.3) | n/a — attempts column |
| `sla` | `sla` | evaluate, warn, escalate, breach | 4 | 3, exponential |
| `documents` | `documents` | scan, hash, classify, extract, index | 8 | 5, exponential |
| `integrations.outbound` | `integrations` | submit, poll-status | 4 per payer | 6, exponential + jitter |
| `integrations.inbound` | `integrations` | handle-callback, parse-advice | 8 | 5 |
| `search` | platform | index-case, index-document, index-audit | 4 | 3 |
| `notifications` | `notifications` | send-email, send-sms, send-whatsapp, send-inapp | 8 | 5 |
| `ai` | platform | extract, classify, draft, analyse | 4 | 2 (models are expensive; fail fast to human) |
| `reconciliation` | `reconciliation` | match-payment, detect-short, age-receivables | 2 | 3 |
| `reports` | platform | nightly-ageing, payer-scorecard, chain-verify | 1 | 1 |

### 8.2 Rules every processor follows

```ts
// infrastructure/queue/base.processor.ts
export abstract class BaseProcessor<T extends BaseJobData> {
  async process(job: Job<T>): Promise<void> {
    // 1. A job with no facility is a bug, not an edge case.
    if (!job.data.facilityId) throw new UnrecoverableError('job has no facilityId');

    // 2. Synthetic context — background work still passes through RLS.
    const ctx = systemContext(job.data.facilityId, job.data.actor ?? 'system');

    // 3. Trace continuity: the trace id is carried from the HTTP request that
    //    caused this job, so a payer callback is on the same trace as the click.
    return withSpan(job.name, job.data.traceId, () => this.handle(job, ctx));
  }
  protected abstract handle(job: Job<T>, ctx: RequestContext): Promise<void>;
}
```

- **Idempotent.** Jobs are retried. A handler that submits a pre-auth twice has created a duplicate claim at a payer, which is a real-world problem. Guard on the natural key (`preAuthId` + `attempt`).
- **`UnrecoverableError` for permanent failures.** A malformed payload must not burn six retries.
- **Dead-letter on final failure**, routed to `integration_error` or the manager's exception register (§6.2 of the Foundation Document), never silently dropped.
- **No unbounded jobs.** Anything that could process thousands of rows takes a batch and re-enqueues itself.

### 8.3 The SLA engine is where BullMQ earns its place

An SLA clock is three delayed jobs scheduled at creation:

```ts
async startClock(input: StartClockInput) {
  const clock = await this.repo.create(input);   // stores absolute warnAt/escalateAt/deadlineAt

  // BullMQ's `delay` is milliseconds FROM NOW, not an absolute timestamp.
  // Passing at.getTime() adds ~1.8e12 ms to *now* — the job schedules ~56 years
  // out and the clock silently never fires. Much harder to spot than firing early.
  const inMs = (at: Date) => Math.max(0, at.getTime() - Date.now());

  await this.queue.add('warn',     { clockId: clock.id }, { delay: inMs(clock.warnAt),     jobId: `warn:${clock.id}` });
  await this.queue.add('escalate', { clockId: clock.id }, { delay: inMs(clock.escalateAt), jobId: `escalate:${clock.id}` });
  await this.queue.add('breach',   { clockId: clock.id }, { delay: inMs(clock.deadlineAt), jobId: `breach:${clock.id}` });
}
```

Deterministic `jobId`s make cancellation trivial — when a payer responds, `stopClock` removes all three by id. Each handler re-reads the clock and no-ops if it is already stopped, because a race between "payer responded" and "the delayed job fired" is guaranteed to happen eventually.

**The clock must survive losing its jobs.** The delayed jobs live in Redis; the clock row lives in Postgres; they are not one transaction. If `queue.add` fails after the clock commits (Redis full, restart mid-request), the clock exists and silently never fires — the worst failure in the system, because everything looks healthy. Two defences, both required (P0-18): the jobs are scheduled from an outbox handler on `sla.clock_started` (at-least-once + deterministic ids ⇒ idempotent retry), not from the request path; and a repeatable `sla.evaluate` sweep runs every minute over `sla_clock WHERE state = 'RUNNING' AND warn_at < now()` — served by the `(facility_id, state, deadline_at)` index — firing anything whose job went missing and incrementing `sla_sweep_recovered_total`. Any non-zero value of that metric is a page: delayed jobs are being lost. Redis itself runs `maxmemory-policy noeviction` (P0-02) — under any eviction policy BullMQ loses jobs with no error at all.

**The 1-hour IRDAI clock, concretely:**

```ts
const deadlineAt  = addMinutes(submittedAt, 60);   // the regulatory obligation
const warnAt      = addMinutes(submittedAt, 45);   // internal — act before it matters
const escalateAt  = addMinutes(submittedAt, 55);   // internal
```

Thresholds sit inside the deadline, never at it. That is the difference between preventing a breach and reporting one, and it is enforced by a database CHECK constraint (§4.3) so nobody can configure it away.

---

## 9. Documents

### 9.1 Pipeline

```
POST /v1/documents/presign          → short-lived presigned PUT to a quarantine bucket
Browser uploads directly to S3      → the API never proxies file bytes
POST /v1/documents/:id/complete     → enqueue documents:scan
        │
        ├─ scan       ClamAV over TCP. INFECTED → quarantine, alert, notify uploader
        ├─ hash       SHA-256 streamed; written to document_version.sha256
        ├─ promote    move quarantine → durable bucket, versioned key
        ├─ classify   A1 → DocumentType with confidence
        ├─ extract    A1 → fields with per-field confidence + page/bbox provenance
        ├─ review     below threshold, or financially material → human review task
        └─ index      OpenSearch (text + metadata; never the raw file)
```

Two non-negotiables:

- **Nothing leaves quarantine before it is clean.** No path serves a `PENDING` or `INFECTED` version.
- **Every extracted value keeps its provenance.** `{ value, confidence, page, bbox, documentVersionId }`. A reviewer clicks the field and sees the exact place on the exact page it came from. Without that, nobody trusts the extraction and everyone retypes — which is the problem we set out to remove.

### 9.2 Storage key layout

```
s3://insurance-os-docs/{facilityId}/{caseId}/{documentId}/v{version}/{sha256}.{ext}
```

Facility first so a bucket policy or lifecycle rule can be written per tenant. SHA-256 in the filename makes deduplication and integrity checks trivial.

### 9.3 Serving

Never a public URL. `GET /v1/documents/:id/versions/:v/url` checks the permission, writes an audit entry with `action: 'VIEW'`, and returns a presigned GET valid for 60 seconds. Every view of a clinical document is in the audit log — that is a DPDP requirement, not a nicety.

---

## 10. Search

### 10.1 Indices

| Index | Contains | Refresh | Retention |
|---|---|---|---|
| `cases` | case number, patient name, UHID, IP no., policy no., payer, state, amounts | near-real-time via outbox | live |
| `documents` | extracted text, type, case, dates | on extract | live |
| `audit` | actor, action, resource, case, timestamps | batched, 30s | 1 year hot, then archive |

### 10.2 Indexing is always asynchronous

Never index inside the request transaction. The `search` queue consumes outbox events and projects into OpenSearch. If OpenSearch is down, the API stays up and search degrades to a Postgres fallback (`pg_trgm` on `case_number`, `full_name`, `uhid`) — narrower, slower, still usable.

Each index has a documented rebuild path from Postgres. OpenSearch is a projection, never a source of truth, and reindexing must be a routine operation rather than an incident.

### 10.3 What stays in Postgres

Ageing, payer scorecards and leakage analysis are money questions and are answered by SQL window functions against the primary, on a read replica in production. Financial reporting must be transactionally consistent; a search index is eventually consistent, and "eventually" is not a property a CFO's receivable number is allowed to have.

---

## 11. AI service

### 11.1 Boundary

```
NestJS  ──HTTP──▶  ai-service (FastAPI)  ──▶  LLM gateway  ──▶  provider
   │                       │
   │                       └──▶ model registry (versions, evals, thresholds)
   │
   └── stores AiInvocation { service, model, version, input ref, output,
                             confidence, latency, human outcome }
```

- The browser **never** calls the AI service. It is not internet-facing.
- The AI service is **stateless**. It receives references and a signed short-lived document URL; it holds nothing.
- Every response carries `confidence` and `provenance`. A response without them is rejected by the caller as malformed.

### 11.2 Endpoints

| Endpoint | Service | Returns |
|---|---|---|
| `POST /v1/documents/classify` | A1 | `{ type, confidence }` |
| `POST /v1/documents/extract` | A1 | `{ fields: [{ key, value, confidence, page, bbox }] }` |
| `POST /v1/policy/parse` | A2 | `{ coverage, exclusions, limits, rules[], confidence }` |
| `POST /v1/preauth/assess` | A3 | `{ complete, missing[], narrative, confidence }` |
| `POST /v1/claim/qc` | A4 | `{ checks[], passed, warnings, failures }` |
| `POST /v1/query/draft` | A5 | `{ draft, citations[], requiresClinicalSignoff }` |
| `POST /v1/denial/analyse` | A6 | `{ category, clauseAssessment, recoverable, appealViability }` |
| `POST /v1/leakage/detect` | A7 | `{ variances: [{ amount, reason, basis, challengeable }] }` |

### 11.3 The rules that make this defensible

```python
# app/core/guards.py
class AiResponse(BaseModel):
    # Pydantic v2 reserves the `model_` prefix; without this the class emits a
    # protected-namespace warning at import, which fails a -W error CI.
    model_config = ConfigDict(protected_namespaces=())

    output: dict
    confidence: float = Field(ge=0.0, le=1.0)
    model_key: str
    model_version: str
    provenance: list[Provenance]

    @model_validator(mode="after")
    def must_carry_provenance(self):
        # An extraction with no pointer back to the source document is useless
        # to a reviewer and indefensible in a dispute. Reject it here.
        if not self.provenance:
            raise ValueError("AI response must carry provenance")
        return self
```

1. **No AI output changes case state.** The service returns a suggestion; a human transition writes the state.
2. **No AI output leaves the hospital unreviewed.** `QueryResponse.reviewedById` is `NOT NULL` before `sentAt` may be set — enforced in the service, tested in CI.
3. **Clinical assertions need a clinician.** `requiresClinicalSignoff` routes to P3 and blocks send until `signedById` is populated.
4. **Every call is logged** as an `AiInvocation` with the human outcome. This is the DPDP algorithmic-due-diligence artefact.
5. **Model changes ship only after evals pass.** `evals/` holds versioned sets built from real de-identified cases; CI runs them and blocks a regression.
6. **Fallback is manual, always.** If the AI service is down, every workflow still completes — slower, with more typing, but completely.

---

## 12. Integrations

### 12.1 The adapter interface

One interface, six implementations. The core never learns how a particular TPA works.

```ts
// modules/integrations/domain/payer-adapter.port.ts
export interface PayerAdapter {
  readonly channel: Channel;
  supports(op: AdapterOperation): boolean;

  checkEligibility(req: EligibilityRequest, ctx: AdapterContext): Promise<AdapterResult<EligibilityResponse>>;
  submitPreauth(req: PreauthRequest,       ctx: AdapterContext): Promise<AdapterResult<SubmissionAck>>;
  submitEnhancement(req: EnhancementRequest, ctx: AdapterContext): Promise<AdapterResult<SubmissionAck>>;
  requestDischargeAuth(req: DischargeRequest, ctx: AdapterContext): Promise<AdapterResult<SubmissionAck>>;
  submitClaim(req: ClaimRequest,           ctx: AdapterContext): Promise<AdapterResult<SubmissionAck>>;
  respondToQuery(req: QueryResponseRequest, ctx: AdapterContext): Promise<AdapterResult<SubmissionAck>>;
  pollStatus(correlationId: string,        ctx: AdapterContext): Promise<AdapterResult<StatusResponse>>;
  ingestPayment(advice: RawAdvice,         ctx: AdapterContext): Promise<AdapterResult<ParsedAdvice>>;
}
```

Selection is by priority from `integration_channel`, in the hierarchy from §8.6 of the Foundation Document:

```
priority 10  NhcxAdapter          FHIR R4 + JWE over the HCX protocol
priority 20  PayerRestAdapter     per-payer REST, config-driven
priority 30  PartnerAdapter       contracted aggregator
priority 40  StructuredEmailAdapter  templated outbound, parsed inbound
priority 50  PortalRpaAdapter     only where permitted, hospital-held credentials
priority 99  ManualAdapter        always available; records what a human did outside
```

`ManualAdapter` is what makes a pilot possible before a single integration exists. The executive submits through the payer's own portal and records it here; the case, the clock and the audit trail stay complete. Build it **first**, not last.

### 12.2 NHCX adapter

```ts
async submitPreauth(req: PreauthRequest, ctx: AdapterContext) {
  // 1. Map to the NRCeS ABDM profile pinned for THIS participant.
  //    NHCX and base HCX differ on cardinality and on which resource carries what,
  //    so the mapper is selected per participant + profile version, never hardcoded.
  const bundle = this.mapper.forParticipant(ctx.participantCode).toClaimBundle(req);

  // 2. Validate before encrypting. Fail closed — a malformed bundle must never
  //    consume the payer's one-hour window.
  const validation = await this.validator.validate(bundle, 'ClaimBundle');
  if (!validation.ok) throw new AdapterValidationError(validation.issues);

  // 3. JWE per RFC 7516: recipient key from the participant registry,
  //    CEK wrapped RSA-OAEP, AES-GCM ciphertext, 128-bit tag.
  //    api_call_id is generated here and KEPT — callbacks are keyed on it, and
  //    generating it inline inside the headers object throws it away.
  const apiCallId = randomUUID();
  const jwe = await this.crypto.encrypt(bundle, {
    recipient: ctx.participantCode,
    headers: {
      'x-hcx-sender_code':    ctx.senderCode,
      'x-hcx-recipient_code': ctx.participantCode,
      'x-hcx-api_call_id':    apiCallId,
      'x-hcx-correlation_id': req.correlationId,
      'x-hcx-workflow_id':    req.workflowId,     // our InsuranceCase maps here
      'x-hcx-timestamp':      Date.now(),
    },
  });

  // 4. 202 Accepted. The answer arrives later on /preauth/on_submit.
  const ack = await this.http.post('/preauth/submit', { payload: jwe });
  return ok({ correlationId: req.correlationId, apiCallId, ack });
}
```

Four properties that follow from NHCX being asynchronous, and which the code must have:

| Property | Implementation |
|---|---|
| Callbacks arrive out of order | Handlers are keyed on `api_call_id`; `correlation_id` resolves to case + stage |
| Callbacks arrive twice | Idempotent handlers; a duplicate is recorded as an event, not reprocessed |
| Callbacks never arrive | A reconciliation job polls `/hcx/status` on exponential backoff. A case never silently stalls |
| Keys must rotate | JWE keys in KMS/HSM, never in config or source control; rotation is a runbook, not a redeploy |

**Certification dependency.** NHCX production access requires an HFR ID and ABDM M1. That is a Phase 0 workstream even though it delivers nothing until Phase 3 — it cannot be compressed later. Assign it to a named person now.

### 12.3 HIS integration tiers

| Tier | Mechanism | Where the code lives |
|---|---|---|
| A | Vendor REST/GraphQL | `integrations/his/adapters/rest/` |
| B | HL7 v2 / FHIR via an integration engine | `integrations/his/adapters/hl7/` |
| C | Read-only replica or views | `integrations/his/adapters/db/` |
| D | Scheduled CSV/XML drop | `integrations/his/adapters/file/` |
| E | On-prem agent (outbound-only, no inbound connection) | separate deployable in `infra/agent/` |
| F | Manual entry with structured capture | no adapter — the UI |

Every tier maps into one canonical inbound model: `patient · encounter · diagnosis · procedure · order · chargeItem · document · practitioner`. Adding an HIS means writing one mapper. **No HIS-specific logic is permitted above the integration layer** — the lint boundary rule enforces this.

Start any pilot at Tier F or D. Deep access is granted to vendors a hospital already trusts, and trust arrives after the desk is visibly working better, not before.

---

## 13. Frontend

### 13.1 Portals as route groups

Each portal is a route group with its own layout, navigation and permission gate. One deployable, nine experiences.

```
app/
├── (desk)/
│   ├── layout.tsx                    # gate: role INSURANCE_EXECUTIVE
│   ├── page.tsx                      # My Work Queue — the landing screen
│   ├── cases/
│   │   ├── page.tsx                  # case list, saved views
│   │   └── [caseId]/
│   │       ├── layout.tsx            # case shell: header, coverage rail, timeline rail
│   │       ├── page.tsx              # current stage + its action
│   │       ├── eligibility/page.tsx
│   │       ├── preauth/page.tsx
│   │       ├── enhancement/page.tsx
│   │       ├── discharge/page.tsx
│   │       ├── claim/page.tsx
│   │       ├── queries/page.tsx
│   │       └── documents/page.tsx
├── (manager)/    …  sla-board, escalations, approvals, workload, exceptions
├── (medical)/    …  clinical queue, justification composer
├── (billing)/    …  bill validation, item classification, implant register
├── (finance)/    …  three-way match, payment inbox, short payments, ageing
├── (tower)/      …  control tower, payer scorecard, leakage, cashflow
├── (admin)/      …  org, users, payers, contracts, rule studio, integrations, audit
├── (payer)/      …  external, single-case scope
└── (patient)/    …  external, link-scoped, read-only
```

### 13.2 Data fetching

Server components for first paint of read-heavy screens; TanStack Query for everything interactive. The pattern:

```tsx
// features/cases/api/use-case.ts
export function useCase(caseId: string) {
  return useQuery({
    queryKey: caseKeys.detail(caseId),
    queryFn:  () => api.cases.get(caseId),          // generated client, typed
    staleTime: 30_000,
  });
}

// Work queue and SLA clocks are the exception: they poll, because a
// deadline that updates on refresh is not a deadline anyone will trust.
export function useWorkQueue() {
  return useQuery({
    queryKey: caseKeys.workQueue(),
    queryFn:  api.workflow.myQueue,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,   // don't burn a laptop battery on a locked screen
  });
}

// Mutations invalidate precisely. Blowing the whole cache on every write
// makes a dense operational UI feel broken.
export function useTransitionCase(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TransitionCaseInput) => api.cases.transition(caseId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: caseKeys.detail(caseId) });
      qc.invalidateQueries({ queryKey: caseKeys.timeline(caseId) });
      qc.invalidateQueries({ queryKey: caseKeys.workQueue() });
    },
  });
}
```

### 13.3 Validation

`packages/contracts` is imported directly by forms. One schema, both sides:

```tsx
const form = useForm<CreateCaseInput>({
  resolver: zodResolver(CreateCaseInput),      // the exact schema the API validates with
});
```

If a field is optional on the client and required on the server, that is now impossible to express. That is the whole point of the shared package.

### 13.4 Shared components that carry the product's character

| Component | Rule it enforces |
|---|---|
| `<SlaClock />` | Same states and colours everywhere: running / warning / escalated / breached. Renders time *remaining*, never a raw timestamp |
| `<Money />` | Indian digit grouping (₹8,42,000 not ₹842,000). Decimal string in, never a JS number |
| `<CaseTimeline />` | Reads `case_event`, renders for the viewer's role |
| `<VarianceBreakdown />` | Requested vs approved with per-line attribution and a challengeable flag |
| `<DocumentViewer />` | Presigned URL, highlights the bbox for a selected extracted field |
| `<AuditRibbon />` | Who last changed this record, when, and what it was before |
| `<WorkQueue />` | Ranked by deadline proximity × amount at stake. Never a plain chronological list |

### 13.5 The rule for every operational screen

**Status without money is not information.** Every list row, every card, every queue group carries a rupee figure and a deadline. "12 cases pending" is a number nobody can act on; "12 cases · ₹18.2 L · earliest deadline 47 min" is a decision.

---

## 14. API conventions

| Concern | Convention |
|---|---|
| Versioning | Path: `/v1/…`. A breaking change is a new version, never a silent field change |
| Naming | Plural nouns, kebab-case paths, camelCase JSON |
| Errors | RFC 9457 `application/problem+json` with a stable machine-readable `code` |
| Pagination | Keyset (`cursor` + `limit`). Never OFFSET on case or audit lists |
| Filtering | Explicit query params validated by Zod. No generic query language on the wire |
| Idempotency | `Idempotency-Key` header required on every POST that submits to a payer or moves money |
| Money | Decimal **strings** in JSON. Never a float |
| Dates | ISO-8601 with offset. Never a bare date-time |
| Correlation | `X-Request-Id` in, echoed out; W3C `traceparent` propagated everywhere |
| OpenAPI | Generated from decorators at build; the frontend client is generated from that spec in CI |

**Error shape:**

```json
{
  "type": "https://api.insurance-os.in/errors/invalid-transition",
  "title": "Invalid case transition",
  "status": 409,
  "code": "CASE_INVALID_TRANSITION",
  "detail": "A case cannot move from PAID directly to CLOSED; it must be reconciled first.",
  "instance": "/v1/cases/clx.../transition",
  "traceId": "0af7651916cd43dd8448eb211c80319c",
  "meta": { "from": "PAID", "to": "CLOSED" }
}
```

`code` is the contract; `detail` is for humans and may be reworded freely. Frontend logic branches on `code`, never on `detail`.

---

## 15. Observability

### 15.1 Tracing

OpenTelemetry is initialised **before** Nest so auto-instrumentation catches the HTTP server, Prisma and Redis:

```ts
// main.ts
import './infrastructure/telemetry/otel';   // must be the first import
import { NestFactory } from '@nestjs/core';
```

One trace spans: browser click → Next.js BFF → NestJS → Postgres → BullMQ job → NHCX call → payer callback → job → notification. The trace id appears in every log line and in every error response, so a support question ("what happened to case INS-2026-000183 at 10:42?") is one search.

### 15.2 Metrics that matter

Beyond the usual RED metrics:

| Metric | Type | Why |
|---|---|---|
| `sla_clock_state` | gauge by kind, facility | Live count in each state. The single most operationally important number |
| `sla_breach_total` | counter by kind, payer | Trend, and payer scorecard input |
| `payer_submission_duration_seconds` | histogram by payer, channel | Which payer is slow, on evidence |
| `payer_callback_lag_seconds` | histogram by payer | Detects a payer that has silently stopped calling back |
| `outbox_lag_seconds` | gauge | If this grows, the whole event spine is behind |
| `outbox_unpublished_total` | gauge | Alert above a small threshold |
| `document_extraction_confidence` | histogram by type | Model drift shows up here first |
| `ai_human_override_rate` | gauge by service | Near 0% means humans stopped reviewing; near 100% means the model is useless. Both are incidents |
| `rls_context_missing_total` | counter | Must be zero. Any non-zero value is a security bug, paged immediately |
| `sla_sweep_recovered_total` | counter | Clocks the sweep found past-due with no delayed job. Non-zero = Redis is losing jobs — page (§8.3) |
| `audit_append_wait_ms` | histogram by facility | Time from `append()` call to advisory lock acquired. p95 > 20 ms means someone is holding the lock across work — the measured append-late baseline at 32 concurrent writers |
| `db_txn_duration_ms` / `prisma_pool_wait_ms` | histograms | The pool only exhausts via long transactions (§5.4). Alert: txn p95 > 250 ms, pool wait p95 > 100 ms |
| `outbox_drain_batch_fill` | gauge | Average batch size / 500. Sustained > 0.8 = the drain cadence ceiling is approaching; add a second drainer |

### 15.3 Logging

Structured JSON, one line per event, always carrying `traceId`, `facilityId`, `userId`, `caseId` where applicable. **Never** log: patient name, policy number, document contents, tokens, or any extracted clinical field. Log identifiers and let the reader look the record up through an audited path — logs are not an audit trail and must not become a back door around one.

---

## 16. Local development

### 16.1 `infra/docker-compose.yml`

```yaml
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: insurance_os
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    ports: ["5432:5432"]
    volumes: ["pgdata:/var/lib/postgresql/data"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s

  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]
    # noeviction is mandatory for BullMQ: under any eviction policy delayed jobs
    # vanish silently — SLA clocks that never fire, nothing that alerts (§8.3).
    # A full Redis then makes queue.add throw loudly instead, which the sweep covers.
    command: ["redis-server", "--appendonly", "yes",
              "--maxmemory", "1gb", "--maxmemory-policy", "noeviction"]

  minio:                                   # S3-compatible, same SDK as production
    image: minio/minio:latest
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: minioadmin
      MINIO_ROOT_PASSWORD: minioadmin
    ports: ["9000:9000", "9001:9001"]
    volumes: ["miniodata:/data"]

  clamav:
    image: clamav/clamav:stable
    ports: ["3310:3310"]
    healthcheck:
      test: ["CMD", "clamdscan", "--ping", "1"]
      interval: 30s
      start_period: 120s                   # the signature database takes a while

  opensearch:
    image: opensearchproject/opensearch:2
    environment:
      discovery.type: single-node
      DISABLE_SECURITY_PLUGIN: "true"
      OPENSEARCH_JAVA_OPTS: "-Xms512m -Xmx512m"
    ports: ["9200:9200"]

  keycloak:                                # stands in for the hospital IdP
    image: quay.io/keycloak/keycloak:26.0
    command: ["start-dev", "--import-realm"]
    environment:
      KEYCLOAK_ADMIN: admin
      KEYCLOAK_ADMIN_PASSWORD: admin
    ports: ["8080:8080"]
    volumes: ["./keycloak/realm.json:/opt/keycloak/data/import/realm.json"]

  jaeger:
    image: jaegertracing/all-in-one:latest
    ports: ["16686:16686", "4318:4318"]

volumes: { pgdata: {}, miniodata: {} }
```

### 16.2 `Makefile`

```makefile
up:            ## start every dependency
	docker compose -f infra/docker-compose.yml up -d
	@echo "waiting for postgres…" && sleep 5

migrate:       ## prisma migrations + hand-written roles, constraints and RLS
	cd backend && npx prisma migrate dev
	cd backend && npx tsx ../infra/sql/apply.ts   # 00_roles, 01_constraints, 02_rls — all idempotent

seed:          ## roles, permissions, demo facility, payers, one worked case
	cd backend && npx tsx prisma/seed.ts

dev:           ## api + web + ai, all with hot reload
	npx concurrently -n api,web,ai -c blue,green,magenta \
	  "cd backend && npm run start:dev" \
	  "cd frontend && npm run dev" \
	  "cd ai-service && uvicorn app.main:app --reload --port 8001"

test:          ## unit + integration (testcontainers)
	cd backend && npm test

test-rls:      ## the tenant-isolation suite. run this before every deploy
	cd backend && npm run test:rls

contracts:     ## regenerate the typed client from OpenAPI
	cd backend && npm run openapi:generate
	cd frontend && npm run client:generate

reset:         ## nuke and rebuild local state
	docker compose -f infra/docker-compose.yml down -v
	$(MAKE) up migrate seed
```

### 16.3 Seed data

`prisma/seed.ts` produces a working environment, not an empty one:

- The 8 system roles from §9.1 of the Foundation Document, with their permissions.
- One hospital group, two hospitals, three facilities, departments.
- One user per role, all resolvable in Keycloak.
- Five payers: two TPAs, two insurers, one scheme — each with a contract, tariffs, packages and non-payables.
- Ten patients with admissions across the lifecycle: one at `REGISTERED`, one at `PREAUTH_QUERIED`, one at `DISCHARGE_AUTH_PENDING`, one `CLAIM_DENIED` with an open appeal window, one `RECOVERY_PENDING` with a ₹5,000 short payment.
- Live SLA clocks in every state, including one deliberately breaching in two minutes so the escalation path can be watched end to end.

A new engineer should run `make up migrate seed dev`, log in as the executive, and see a populated work queue. If they see an empty screen, the seed is broken and fixing it is the highest-priority task in the repo.

### 16.4 Environment variables

```bash
NODE_ENV=development
DATABASE_URL=postgresql://insurance_os_app:…@localhost:5432/insurance_os
DATABASE_MIGRATE_URL=postgresql://insurance_os_migrate:…@localhost:5432/insurance_os
DATABASE_DRAINER_URL=postgresql://insurance_os_drainer:…@localhost:5432/insurance_os
REDIS_URL=redis://localhost:6379
S3_ENDPOINT=http://localhost:9000
S3_BUCKET=insurance-os-docs
S3_REGION=ap-south-1
CLAMAV_HOST=localhost
CLAMAV_PORT=3310
OPENSEARCH_URL=http://localhost:9200
OIDC_ISSUER=http://localhost:8080/realms/insurance-os
OIDC_CLIENT_ID=insurance-os-api
OIDC_AUDIENCE=insurance-os-api
AI_SERVICE_URL=http://localhost:8001
AI_SERVICE_TOKEN=…                 # mTLS in production
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
NHCX_BASE_URL=https://sandbox…     # sandbox only until certified
NHCX_PARTICIPANT_CODE=…
NHCX_PRIVATE_KEY_REF=…             # a pointer into KMS. never the key itself
```

Validated at boot with Zod in `config/`. A missing or malformed variable fails startup loudly rather than surfacing as a null three hours later.

Note the three database URLs. The application connects as `insurance_os_app` (no `BYPASSRLS`); only migrations use `insurance_os_migrate`; and the outbox drainer uses `insurance_os_drainer`, which can see every facility but only on `outbox_event` (§4.3, shape 3). If the app ever connects with the migrate role, RLS silently stops protecting anything — so the API asserts its runtime role at startup and refuses to boot with `BYPASSRLS`.

---

## 17. Testing

| Level | Tool | Scope | Runs |
|---|---|---|---|
| Unit | Vitest | `domain/` — state machines, rules, calculators. No I/O | Every commit, seconds |
| Integration | Vitest + testcontainers | Services against real Postgres + Redis | Every commit |
| **RLS** | Vitest + testcontainers | Tenant isolation as `insurance_os_app` | **Every commit, blocking** |
| Contract | Zod round-trip + OpenAPI diff | Backend and frontend agree | Every commit |
| E2E | Playwright | Critical paths through real screens | Every PR |
| Adapter | Recorded fixtures + a mock NHCX | Payer adapters, including malformed and duplicate callbacks | Every commit |
| Load | k6 | Work queue and case list at 150 concurrent users per facility | Before each release |
| AI eval | Python harness | Extraction and drafting accuracy against versioned sets | On any model or prompt change, blocking |

**The five E2E paths that must always pass:**

1. Register a case → verify eligibility → submit a pre-auth → receive an approval → see the case advance.
2. Approval below request → variance attributed line by line → patient liability computed.
3. Discharge blocked on a missing implant invoice → the OT store uploads it → readiness clears → submit.
4. Payer query received → routed to the right owner → answered inside the window → closed on acknowledgement.
5. Claim approved ₹3,01,400 → ₹2,96,400 credited → short payment detected → recovery task raised with an owner.

Those five are the product. If they pass, the system does its job; if any of them breaks, nothing else matters.

**Test data.** Synthetic only, generated by factories in `test/factories/`. Never a copy of production. Never a real patient name, policy number or UHID in a fixture — including in a commented-out line.

---

## 18. CI/CD and environments

### 18.1 Pipeline

```
push / PR
  ├─ lint            eslint incl. the boundary rules (§3.3), prettier, ruff
  ├─ typecheck       tsc --noEmit across backend, frontend, contracts; mypy on ai-service
  ├─ unit
  ├─ integration     testcontainers: postgres, redis
  ├─ rls             ← blocking. tenant isolation
  ├─ contract        OpenAPI diff; a breaking change without a version bump fails
  ├─ ai-eval         only when ai-service/ or a prompt changed
  ├─ build           docker images, SBOM, image scan
  ├─ e2e             playwright against an ephemeral stack
  └─ deploy          integration → staging → production (manual gate on production)
```

### 18.2 Environments

| Env | Data | Deploys | Notes |
|---|---|---|---|
| Local | Synthetic | — | `make up migrate seed dev` |
| CI | Ephemeral | Every commit | Torn down after |
| Integration | Synthetic + payer sandboxes | Auto on merge | Where NHCX sandbox certification is done |
| Staging | De-identified, production-shaped | Auto on merge | Mirrors production configuration exactly |
| Production | Real | Manual gate | India region. Access audited |

No real patient data leaves production. Debugging a production issue happens through a time-boxed, audited access path — never by copying a database down.

### 18.3 Deployment

Docker Compose on a single host is fine through Phase 1 and possibly Phase 2. Move to managed Kubernetes when either the queue workers need independent scaling or you are running more than one hospital group's traffic — not before. Terraform from day one regardless, so the move is a refactor rather than an archaeology project.

Migrations run as a separate job before the new version rolls, using the migrate role. Every migration must be safe with both the old and new application versions live, because rolling deploys mean both run simultaneously.

---

## 19. Security checklist

Verify each of these before the first production hospital, and again at every release.

**Access**
- [ ] Application connects as a role without `BYPASSRLS`; asserted at startup
- [ ] `FORCE ROW LEVEL SECURITY` on every tenant table; the policy generator has no gaps
- [ ] RLS test suite green, run as the app role
- [ ] Permission check at the API boundary **and** RLS at the data layer — both, on every route
- [ ] No endpoint returns data across facilities without an explicit group-scoped role
- [ ] External portals (P8, P9) are case-scoped and expire

**Data**
- [ ] TLS 1.3 everywhere, including service-to-service
- [ ] AES-256 at rest: database, object storage, backups, snapshots
- [ ] Documents served only by short-lived presigned URLs, after an authorisation check, with an audit entry
- [ ] No PHI in logs, traces, metric labels or error messages
- [ ] Backups encrypted, restore rehearsed, RPO 15 min / RTO 4 h demonstrated not assumed

**Secrets**
- [ ] Nothing in source control; secret store injected at runtime
- [ ] NHCX/JWE keys in KMS or HSM, rotation runbook written and executed once
- [ ] Payer portal credentials held by the hospital, retrieved just-in-time, never persisted by us, never visible to our staff

**Audit**
- [ ] Every view, change, submission, approval, export and permission change recorded
- [ ] Audit table append-only, enforced by trigger, no application delete path
- [ ] Hash chain verified nightly, alert on first mismatch
- [ ] Audit search available to admins in P7 without an engineer

**DPDP**
- [ ] Consent captured at case registration with purpose, notice version and withdrawal path
- [ ] Purpose tagging at field and document level
- [ ] Breach detection hooks live; the 72-hour notification workflow rehearsed, not just documented
- [ ] Retention policy per data class, aligned to medical-record and IRDAI rules
- [ ] Data residency: primary and backups in India region
- [ ] `AiInvocation` complete enough to satisfy an algorithmic due-diligence request

**Supply chain**
- [ ] Dependency scanning, SBOM per image, base images pinned by digest
- [ ] Penetration test before the first production hospital, then annually

---

## 20. Build order

What to write, in what sequence, and why that sequence. Each step assumes the previous one works.

### Step 1 — Make the skeleton run
`docker-compose` up, empty NestJS app with a health endpoint, empty Next.js app, `packages/contracts` importable by both. Prisma pointed at Postgres with one trivial model. CI green.
*Done when:* `make up migrate dev` gives you an API responding on `/health` and a page rendering.

### Step 2 — Identity and tenancy before anything else
Keycloak realm, `AuthGuard`, `PermissionGuard`, `RequestContext`, `RlsContext`, the `insurance_os_app` role, RLS policies on one table, and the RLS test suite.
*Done when:* a query with no facility context returns zero rows, and the test proving it runs in CI.
**Do not skip ahead.** Retrofitting tenancy onto twenty modules is a rewrite; adding it now is a day.

### Step 3 — The audit and event spine
`audit_log`, `case_event`, `outbox_event`, hash chaining, the `AuditInterceptor`, the outbox drainer.
*Done when:* every read is audited by the interceptor, every write appends inside its own transaction, and the nightly chain verification passes.

### Step 4 — The full schema
The whole of §4.2 in one migration, plus constraints and generated RLS. It is easier to write it once, now, than to add twelve tables at a time later.
*Done when:* `prisma migrate` and `apply.ts` both run clean from scratch, and `make reset` works.

### Step 5 — The Cases vertical slice
Everything in §7 — contract, state machine, service, controller, repository, tests. Plus the first frontend screen: the case list and the case workspace shell.
*Done when:* you can create a case in the UI, transition it, and see the timeline and audit trail populate.
**This is the milestone that matters.** Everything after it is the same shape.

### Step 6 — Documents
Presign, upload, ClamAV, hash, versioning, presigned serving with audit. No AI yet — classification and extraction are manual.
*Done when:* a file uploads, is scanned, is versioned, and can be viewed only through an audited path.

### Step 7 — The manual payer path, end to end
`ManualAdapter`, plus eligibility, pre-auth, enhancement, discharge and claim as workflow with human submission recorded. The rules engine for document requirements. The SLA engine with all clocks.
*Done when:* an insurance desk could genuinely run a day's work on it, submitting through payer portals and recording it here.
**This is the Phase 1 exit condition from the Foundation Document**, and it is reachable without a single payer integration.

### Step 8 — Queries, denials, appeals
The middle of the lifecycle. Query capture, classification, routing, ownership, SLA. Denial decomposition. Appeal workflow.
*Done when:* E2E path 4 passes.

### Step 9 — Money
Bills, item classification, payments, advice parsing, UTR matching, the three-way match, short-payment detection, recovery tasks, ageing.
*Done when:* E2E path 5 passes — this is the loop competitors leave open.

### Step 10 — AI services
A1 and A4 first (document extraction and claim QC): the highest value, lowest risk, most measurable. Then A5, A6, A2, A3, A7.
*Done when:* extraction accuracy is tracked against a versioned eval set and the review threshold is tuned on real documents.

### Step 11 — NHCX
FHIR mapper, validator, JWE, transport, callbacks, status reconciliation. Certification in the sandbox.
*Done when:* a pre-auth submitted through NHCX comes back on `/preauth/on_submit` and advances the case.
**The HFR and M1 work must have started at Step 1** or this step blocks on paperwork you cannot compress.

### Step 12 — The remaining portals
P6 Control Tower, P9 Patient view, then P8 Payer portal last — it only creates value once you carry enough volume that a payer prefers it to their own process.

---

## 21. Conventions quick reference

| Thing | Convention | Example |
|---|---|---|
| Files | kebab-case | `cases.service.ts`, `case.state-machine.ts` |
| Classes | PascalCase | `CasesService`, `NhcxAdapter` |
| Prisma models | PascalCase singular | `InsuranceCase`, `PayerQuery` |
| Tables / columns | snake_case via `@@map` | `insurance_case`, `facility_id` |
| Enums | SCREAMING_SNAKE values | `PREAUTH_APPROVED` |
| Events | `aggregate.past_tense` | `case.registered`, `preauth.submitted` |
| Permissions | `resource:action` | `case:create`, `claim:write_off` |
| Queues | lowercase, dotted | `integrations.outbound` |
| Business keys | `PREFIX-YYYY-NNNNNN` | `INS-2026-000183`, `CLM-2026-004412` |
| Branches | `type/short-description` | `feat/preauth-completeness-check` |
| Commits | Conventional Commits | `feat(preauth): block submission on missing operative note` |
| ADRs | `docs/adr/NNNN-title.md` | `docs/adr/0003-outbox-over-direct-enqueue.md` |

---

## 22. Decisions that need an ADR before they are made

Write a short ADR in `docs/adr/` for any of these. They are the choices that are expensive to reverse.

1. Splitting a module into its own deployable.
2. Adding a datastore beyond Postgres, Redis, S3 and OpenSearch.
3. Any use of `$queryRaw` beyond the four documented in §4.1.
4. Changing the tenancy model, or introducing a route that reads across facilities.
5. Letting an AI output take effect without a human checkpoint.
6. Adding a third-party service that processes patient data.
7. Depending on portal automation for any workflow that has no manual fallback.
8. Storing anything in JSONB that you will later need to filter, sum or join on.
9. Putting anything other than identifiers into an outbox payload. The drainer role reads across every facility, so a payload carrying clinical or policy content turns a queue into a cross-tenant leak.

---

## 23. What this document does not cover

Deliberately out of scope here; each is a natural next artefact.

- **Screen-by-screen wireframes** for P1–P4. The Desk Console needs design before it needs code.
- **The full OpenAPI specification.** §14 gives the conventions; the spec itself is generated from the code once the first modules exist.
- **The rule catalogue** — document requirements per payer and per procedure. This is the highest-value domain artefact in the whole product and only a domain expert can author it. Start collecting it at the pilot site from day one.
- **Terraform modules** for the production environment.
- **The on-prem HIS agent** design (Tier E).
- **Runbooks**: key rotation, chain-verification failure, payer outage, restore drill.

---

*Companion document: Hospital Insurance Operating System — Foundation Document v1.0 (product, portals, modules, regulatory context, execution plan). Section references above of the form "§8.6 of the Foundation Document" point at that document; bare "§n" references point within this one.*
