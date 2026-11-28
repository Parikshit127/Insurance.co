# Phase 0 & Phase 1 — Build Specification

**Hospital Insurance Operating System** · v1.1 · 28 August 2026, amended 9 September 2026
**Companions** — `ARCHITECTURE.md` (system architecture of record) · *Foundation Document v1.0* (product, portals, modules, regulatory context) · `docs/BACKEND-SCALING-PLAN.md` (measured capacity review; its §10 decisions are folded into the tasks below, marked **Capacity:**)

---

## 0. How to use this document

This is an **executable build spec**. Every unit of work is a numbered task you can hand to a coding agent or an engineer without further explanation.

### 0.1 Task format

```
### P0-XX · Replace the AuthGuard with real OIDC validation
Depends  P0-02, P0-07
Files    backend/src/common/guards/auth.guard.ts  (rewrite)
         backend/src/modules/identity/**          (new)
Build    …what it must do
Accept   …observable, checkable conditions
Test     …the test that proves it
```

- **Depends** — hard prerequisites. Do not start a task whose dependencies are unfinished.
- **Files** — exact paths, relative to repo root. `(new)`, `(rewrite)`, `(edit)`.
- **Accept** — binary. If you cannot demonstrate it, the task is not done.
- **Test** — the file and the assertion. A task without a passing test is not done.

Task prefixes: **`P0-`** Phase 0 · **`DS-`** design system · **`P1-`** Phase 1.

### 0.2 The Definition of Done, applied to every task without exception

A task is complete only when **all** of these hold. They are not repeated in each task.

| # | Rule |
|---|---|
| 1 | `npm run lint` passes, **including the boundary rules**. No `eslint-disable` without a comment saying why. |
| 2 | `tsc --noEmit` passes. No `any`, no `@ts-ignore`, no non-null `!` on a value that can genuinely be null. |
| 3 | Every database read/write goes through `RlsContext.run`. No bare `prisma.*` call in a service. |
| 4 | Every mutating operation writes an audit entry **inside** the same transaction. |
| 5 | Every state change emits a case event **and** an outbox event in that transaction. |
| 6 | Every money value is `Decimal` in the domain and a decimal **string** on the wire. Never `number`. |
| 7 | Every user-facing error is a `DomainError` with a stable `code`, rendered as `problem+json`. |
| 8 | New UI uses design tokens only. No hard-coded hex, px spacing, or font size. |
| 9 | New UI is keyboard-operable and passes an axe scan with zero criticals. |
| 10 | Tests written in the same commit as the code, not after. |

### 0.3 Reading order for an agent

1. §2 — know what already exists and what is wrong with it.
2. §3 — the invariants. These constrain every later task.
3. §4 — Phase 0, in order. Do not skip ahead; §4 is what makes §6 safe.
4. §5 — the design system, before any Phase 1 UI task.
5. §6 and §7 — Phase 1 backend and screens.
6. §10 — the tests that define "working".

---

## 1. Scope

### 1.1 What Phase 0 delivers

The spine. Nothing user-visible ships. This is where the decisions that are expensive to reverse get made correctly.

**Exit gate (all must be demonstrable):**

- A user authenticates through Keycloak with authorization-code + PKCE; no token ever reaches client-side JavaScript.
- An `InsuranceCase` can be created from data entered by hand, moved through every state in the state machine, and every action on it appears in an immutable, hash-chained audit trail.
- A database query with no tenant context returns **zero rows**, proven by a test running as the application role.
- The outbox drains reliably, exactly once per event under concurrent drainers.
- A document can be uploaded, virus-scanned, hashed, versioned, and served only through an audited presigned URL.
- `make reset` rebuilds the entire local environment from nothing, and the seed produces a populated demo hospital.
- CI runs lint, typecheck, unit, integration and the RLS suite on every commit, and the RLS suite blocks merge.

### 1.2 What Phase 1 delivers

A complete, usable insurance desk. Manual where it must be — but complete.

**Portals in scope (four):**

| | Portal | Primary user |
|---|---|---|
| **P1** | Insurance Desk Console | Insurance Executive |
| **P2** | Insurance Manager Console | Insurance Manager |
| **P4** | Billing Console | Billing Executive |
| **P7** | Group Administration Console | Group IT / platform admin |

**Modules in scope:** M1 Case registration · M2 Eligibility · M3 Pre-authorisation · M4 Approval & liability · M5 Enhancement · M6 Discharge authorisation · M7 Claim assembly & submission · M8 Query management · M11 Payment (basic recording only) · M13 SLA & escalation engine · plus the Rules engine, Documents, Workflow, Notifications, and the `ManualAdapter`.

**Exit gate:** a pilot hospital's insurance desk runs a full calendar month on the platform with no parallel spreadsheet and no shadow process. Measured: every case in the system, every query owned, no clock untracked.

### 1.3 Explicitly out of scope

Deferring these is a decision, not an oversight. Do not let them creep in.

| Deferred | Phase | Why not now |
|---|---|---|
| P3 Medical Officer console | 2 | Clinical sign-off is handled inside P1 behind a role filter until there is real query volume to justify a separate surface. |
| P5 Finance, P6 Control Tower, P9 Patient view | 2 | All three need data the MVP has not yet accumulated. |
| P8 Payer Collaboration Portal | 4 | Worthless until we carry enough volume that a payer prefers it to their own process. |
| M9 Denials, M10 Appeals | 2 | Denials are recorded as claim outcomes in Phase 1; decomposition and appeal workflow come with the intelligence layer. |
| M12 Analytics, M14 Leakage engine | 2 | Require a Phase 1 baseline to measure against. |
| All AI services (A1–A7) | 2 | Extraction, drafting and QC are rule-based in Phase 1. |
| NHCX, payer APIs, portal RPA | 3 | `ManualAdapter` only. The workflow must be worth using before any integration exists. |
| OpenSearch | 2 | Postgres `pg_trgm` covers search at pilot volume. The indexer interface ships in Phase 0 so the swap is additive. |
| Payment reconciliation, UTR matching, three-way match | 3 | Phase 1 records payments; it does not reconcile them. |
| Four-eyes submission approval (maker-checker) | 2 | Needs a new `SubmissionState` value, a release step in the submit service and a maker-checker model. A manager-only button with no server-side gate behind it would breach our own rule that a disabled control is a courtesy, not a control. |

### 1.4 The one thing that must start in Phase 0 and is not code

**HFR registration and ABDM M1 compliance.** These gate NHCX production access in Phase 3 and cannot be compressed later. Assign a named owner in week one. Tracked as **P0-00**.

---

## 2. Current-state audit

The repository already contains a substantial skeleton: the four-layer `common/` and `infrastructure/` layers, all twenty module folders, the full 80-model Prisma schema, the `cases` module across all four layers, nine frontend route groups, and the three SQL files.

Four things need correcting before anything is built on top of them.

### 2.1 🔴 Critical — the AuthGuard is a complete authentication bypass

`backend/src/common/guards/auth.guard.ts` builds its `RequestContext` from **request headers**:

```ts
const facilityId = (req.headers['x-facility-id'] as string) || 'facility_default';
const role       = (req.headers['x-role'] as string)        || 'INSURANCE_EXECUTIVE';
const userId     = (req.headers['x-user-id'] as string)     || 'user_dev';
req.ctx = { …, permissions: new Set(['*']) };
return true;
```

Any caller can set `x-facility-id` to any value and `permissions` is granted as `*`. Every guard downstream, and RLS itself, then trusts that header — because `RlsContext` sets `app.facility_ids` from it. **This is not a partial implementation; it is an open door into every tenant.** Fixed by **P0-08**.

It is also the single most dangerous kind of scaffold: it works, so nothing complains.

### 2.2 🔴 Critical — the application role owns the database

`infra/docker-compose.yml` starts Postgres as:

```yaml
POSTGRES_USER: insurance_os_app
```

`POSTGRES_USER` in the official Postgres image creates the **cluster bootstrap superuser**, not merely an owner. That matters more than it first appears:

- A superuser **always bypasses row security**. `FORCE ROW LEVEL SECURITY` binds a table's *owner*; it does not bind a superuser or a `BYPASSRLS` role.
- So **tenant isolation is not enforced at all today.** Every policy in `02_rls.sql` exists and does nothing.
- The role also owns every object `prisma migrate` creates and can `ALTER TABLE … DISABLE ROW LEVEL SECURITY` at will.
- There is no `insurance_os_migrate` and no `insurance_os_drainer` role.

Fixed by **P0-03**. Until then, do not treat any RLS behaviour observed locally as evidence of anything.

### 2.3 🟠 Ordering bug — request context is built too late

`app.module.ts` registers `RequestContextInterceptor` as an `APP_INTERCEPTOR`, but NestJS runs **guards before interceptors**:

```
middleware → guards → interceptors(pre) → pipes → handler → interceptors(post) → filters
```

So `req.ctx` cannot exist when `AuthGuard`, `PermissionGuard` or `FacilityScopeGuard` run — which is exactly why the AuthGuard ended up building the context itself. Request context must be established in **middleware**. Fixed by **P0-07**.

### 2.4 🟡 Gaps and smaller corrections

| Item | Current | Required | Task |
|---|---|---|---|
| Keycloak | absent from compose | present, with an imported realm | P0-02 |
| Jaeger / OTLP collector | absent | present locally | P0-02 |
| `insurance_os_migrate` / `_drainer` roles | absent | created by `00_roles.sql`, used by the right clients | P0-03 |
| Seed hospital name | "Apollo Hospitals Group", "Apollo Main Hospital" | a **fictional** hospital. Seeding a real hospital's brand makes any demo look like a customer relationship that does not exist | P0-23 |
| `frontend/src/app/globals.css` | 213 bytes, no tokens | full token layer | DS-01 |
| Desk page | falls back to hard-coded mock cases | real data or a real empty state | P1-38 |
| NestJS | 10.x | 11.x — and note the app runs on **Fastify**, so guards/interceptors must use `req.raw` where Express idioms are assumed | P0-01 |
| `cuid` package | `cuid@3` (deprecated) | `@paralleldrive/cuid2`, or rely on Prisma's server-side `@default(cuid())` | P0-01 |
| Tailwind config | none (v4 CSS-first) | tokens in `globals.css`, `components.json` for shadcn | DS-01 |
| Test infrastructure | `jest-e2e.json` referenced but absent; no testcontainers | full harness | P0-25 |
| `packages/contracts` | directory exists, unpopulated | the shared Zod contract layer | P0-05 |
| OpenAPI generation | none | spec generated in CI, client generated from it | P0-22 |
| Playwright | absent | installed with the five E2E paths | P0-27 |

### 2.5 What is already correct and should not be touched

- The four-layer module shape in `modules/cases/` — keep it, copy it.
- Global guard registration order in `app.module.ts` (Auth → Permission → FacilityScope) is right.
- `RlsContext.run` uses parameterised `$executeRaw` and a transaction-scoped `set_config`. Correct.
- The Prisma schema. 80 models, relations verified. Do not restructure it; extend it.
- The **file layout** of `infra/sql/00_roles.sql`, `01_constraints.sql` and `02_rls.sql`. Keep the three-file structure; the contents of all three are incomplete and are edited or regenerated by P0-03, P0-12 and P0-04.

---

## 3. Cross-cutting invariants

These bind every task in §4 and §6. Where a task seems to conflict with one of these, the invariant wins.

### 3.1 Tenancy

1. Every tenant-scoped table carries `facilityId`; RLS filters on it. No exceptions.
2. The application connects as `insurance_os_app` — **no `BYPASSRLS`**. The API asserts its runtime role at boot and refuses to start otherwise.
3. Repositories **never** add a `facilityId` filter. RLS does it. Duplicating it hides an RLS misconfiguration instead of exposing it.
4. Background jobs carry `facilityId` in the payload and build a synthetic context. A job that cannot name its facility throws.
5. Tenant context comes from the **validated token**, never from a request header.

### 3.2 Money

1. `Decimal` in the domain, `Decimal(14,2)` in the database, decimal **string** on the wire.
2. Never `number`. Never `parseFloat`. Never `toFixed` for arithmetic.
3. Always INR. Rendered with Indian digit grouping — ₹8,42,000, not ₹842,000.
4. Every rendered amount uses tabular figures so columns align.

### 3.3 Time

1. Stored `timestamptz`, UTC. Rendered in the facility's timezone (`Asia/Kolkata`).
2. SLA arithmetic happens server-side. The client renders remaining time; it never computes a deadline.
3. Deadlines under 24 hours render as remaining duration ("47 min left"); beyond that, absolute date and time.

### 3.4 Errors

1. Every failure is a `DomainError` subclass with a stable `code`.
2. Wire format is RFC 9457 `application/problem+json`, always carrying `traceId`.
3. Frontend logic branches on `code`, never on `detail`. `detail` is human copy and may be reworded freely.
4. An error message names what failed and what to do next. "An error occurred" is a defect.

### 3.5 Auditability

1. Reads **of records and exports** are audited by `ReadAuditInterceptor`, outside the transaction. Auditing is **opt-in per route** via `@AuditedRead()` — record views (`GET /cases/:id`, document URL issuance) and exports carry it; list and poll endpoints do **not**. A 30-second work-queue poll is not a human viewing a record, and auditing every GET writes ~144k chained rows/day at 150 users — ~10× the domain write volume, every one taking the per-facility chain lock (BACKEND-SCALING-PLAN.md §4.4).
2. Writes call `audit.append(tx, …)` **inside** the transaction, so the entry commits or rolls back with the change it describes.
3. `audit_log` and `case_event` are append-only, enforced by trigger for `UPDATE`/`DELETE` **and** `TRUNCATE`.
4. Every submission to a payer records an evidentiary timestamp to the millisecond, the channel, and the hash of every document version sent.

### 3.6 Idempotency

1. Every `POST` that submits to a payer, moves money, or creates a case requires an `Idempotency-Key` header.
2. Every queue consumer is idempotent. The outbox guarantees at-least-once, never exactly-once.

### 3.7 UI

1. Tokens only. No literal colour, spacing or font-size value in a component.
2. Work queue first. The landing screen of every operational role is a ranked list of actions, never a chart.
3. Status without money is not information. Every list row and queue group carries a rupee figure and, where one exists, a deadline.
4. State is never conveyed by colour alone — always colour **plus** icon **plus** text.
5. Every interactive element is reachable and operable by keyboard, with a visible focus ring.

### 3.8 Transactions and serialisation

Added 9 Sep 2026 from `BACKEND-SCALING-PLAN.md` §4.3–§4.5. These exist because the system's serialisation points are safe individually and deadlock in combination — reproduced, not hypothesised.

1. **No outbound I/O inside `RlsContext.run`.** No HTTP call, no ClamAV, no S3, no AI service while a transaction holds a pooled connection. One endpoint that awaits a 500 ms call inside a transaction multiplies connection hold-time 100× and drains the pool at ~1 rps. Enforced in review; lint rule proposed in P0-28.
2. **Canonical write order in every mutating transaction:** numbering row lock (creation only) → case row `SELECT … FOR UPDATE` → domain writes → `audit.append` (the per-facility advisory lock, acquired **last**) → `caseEvents.append` → `outbox.emit`.
3. **No `case_event` insert without holding that case's row lock.** Two same-case writers then serialise entirely on the row lock and can never race the `(case_id, sequence)` unique index against the advisory lock — the reproduced deadlock pair.
4. `set_config` is called nowhere outside `RlsContext`, and only ever transaction-scoped (`is_local = true`). A single session-scoped set leaks tenant context across pooled connections the day PgBouncer arrives — demonstrated in the capacity review.
5. Keep domain transactions short and append audit late: the advisory lock is held from acquisition to commit, and chain throughput is exactly 1/(that window) — measured 1,300 appends/s/facility append-late vs 115/s with 5 ms of work inside the window.

---

## 4. Phase 0 — Foundation

30 tasks in eight workstreams. W0.1 → W0.4 are strictly sequential; W0.5 onward can run in parallel once W0.4 lands.

| Workstream | Tasks | Can parallelise with |
|---|---|---|
| W0.1 Environment & tooling | P0-00 … P0-02 | — |
| W0.2 Data layer & roles | P0-03 … P0-05 | — |
| W0.3 Identity & tenancy | P0-06 … P0-11 | — |
| W0.4 Audit & event spine | P0-12 … P0-16, P0-29 | — |
| W0.5 Platform services | P0-17 … P0-21 | W0.6, W0.7 |
| W0.6 Contracts & API surface | P0-22, P0-24 | W0.5, W0.7 |
| W0.7 Seed & demo tenant | P0-23 | W0.5, W0.6 |
| W0.8 Test harness & CI | P0-25 … P0-28 | after W0.4 |

---

### W0.1 · Environment and tooling

#### P0-00 · Open the ABDM compliance track
Depends nothing · Files `docs/compliance/abdm-m1.md` (new)
**Build** Register the pilot facility in the Health Facility Registry and obtain an HFR ID. Read NHA's own M1 documentation (not vendor summaries) and record what M1 actually requires. Name an owner.
**Accept** A document exists naming the owner, the HFR application status, and the verified M1 requirement list with source URLs.
**Test** None — this is not code. It is here because it gates Phase 3 and takes months.

#### P0-01 · Correct and pin the dependency baseline
Depends nothing · Files `backend/package.json`, `frontend/package.json`, `package.json`
**Build** NestJS 10 → 11. Replace deprecated `cuid@3` with `@paralleldrive/cuid2` or drop it and rely on Prisma's `@default(cuid())`. Add `@nestjs/terminus` (health), `nestjs-pino` (structured logs), `testcontainers`, `@testcontainers/postgresql`. Frontend: add `next-themes`, `@tanstack/react-query-devtools`, `react-hook-form`, `@hookform/resolvers`, `date-fns`, `date-fns-tz`, `sonner`, `cmdk`, `@radix-ui/*` for the shadcn primitives in use. Pin exact versions — no `^` in the lockfile-adjacent deps that affect runtime behaviour. Because the app runs on **Fastify**, audit every guard/interceptor for Express-only idioms (`res.status().json()`, `req.get()`) and use `FastifyRequest`/`FastifyReply` types.
**Accept** `npm ci && npm run build` succeeds in `backend/` and `frontend/` from a clean checkout. No deprecation warnings on install.
**Test** `backend/test/smoke/boot.spec.ts` — the Nest app instantiates and `/health` returns 200.

#### P0-02 · Complete the local stack
Depends P0-01 · Files `infra/docker-compose.yml` (edit), `infra/keycloak/realm.json` (new), `.env.example` (edit), `Makefile` (edit)
**Build** Add to compose: **Keycloak 26** (`start-dev --import-realm`, realm mounted), **Jaeger** (OTLP on 4318, UI on 16686), and **mailpit** for notification testing. Change Postgres to `POSTGRES_USER: postgres` — see P0-03. Give ClamAV a healthcheck with `start_period: 120s` (the signature database takes minutes; without this, every fresh `make up` looks broken).

Author the Keycloak realm: realm `insurance-os`, confidential client `insurance-os-web` (authorization-code + PKCE, redirect to `http://localhost:3001/api/auth/callback`), audience-mapped client `insurance-os-api`, eight realm roles matching §9.1 of the Foundation Document, and one seeded user per role.

**Capacity:** configure Redis with `maxmemory` (1 GB locally), `maxmemory-policy noeviction` and AOF on. BullMQ **requires** `noeviction` — under any eviction policy delayed jobs vanish silently, which means SLA clocks that never fire and nothing that alerts. Under `noeviction` a full Redis makes `queue.add` throw loudly instead, which P0-18's sweep then covers. Mirror the same three settings in the production config.
**Accept** `make up` brings every service to healthy. Keycloak's realm is importable repeatedly without manual steps. `make reset` returns to a working state from nothing.
**Test** `make up && make migrate && make seed` from a clean volume, in CI, on every PR.

---

### W0.2 · Data layer and roles

#### P0-03 · Fix the database role separation
Depends P0-02 · Files `infra/docker-compose.yml` (edit), `infra/sql/00_roles.sql` (edit), `infra/sql/apply.ts` (new), `.env.example` (edit)
**Build** Postgres superuser becomes `postgres`. `00_roles.sql` creates three roles idempotently, each with `LOGIN` (bare `CREATE ROLE` defaults to `NOLOGIN` — the app then cannot connect at all):
- `insurance_os_migrate` — `BYPASSRLS`, owns migrations, used **only** by `prisma migrate`
- `insurance_os_app` — no `BYPASSRLS`, `SELECT/INSERT/UPDATE` on all tables plus `ALTER DEFAULT PRIVILEGES`
- `insurance_os_drainer` — `SELECT/UPDATE` on `outbox_event` and nothing else

Write `apply.ts` to run `00_`, `01_`, `02_` in order, idempotently, after every `prisma migrate`. Three env vars: `DATABASE_URL` (app), `DATABASE_MIGRATE_URL`, `DATABASE_DRAINER_URL`.
**Accept** Running `make migrate` twice in a row succeeds with no "already exists" errors. `SELECT rolbypassrls FROM pg_roles WHERE rolname='insurance_os_app'` returns `false`.
**Test** `backend/test/integration/roles.spec.ts` — asserts the app role lacks `BYPASSRLS` and cannot `ALTER TABLE … DISABLE ROW LEVEL SECURITY`.

#### P0-04 · Generate RLS policies from the schema
Depends P0-03 · Files `infra/sql/gen-rls.ts` (new), `infra/sql/02_rls.sql` (regenerated), `backend/src/infrastructure/postgres/rls-context.ts` (edit), `ARCHITECTURE.md` §4.3/§4.4/§5.4 (edit — they name `gen_rls.ts` and the array-form policy; standardise on the hyphen and the scalar shape)
**Build** A script that parses `schema.prisma` and emits a policy per table, choosing one of three shapes.

**Capacity — the policies use scalar equality, not the array form.** `facility_id = ANY(string_to_array(current_setting('app.facility_ids', …), ','))` is index-usable for filtered lookups but blocks **ordered** index scans on Postgres 16: measured against 150k seeded rows, the default case list (`ORDER BY opened_at DESC LIMIT 50`) plans as a parallel seq scan + top-N sort at 45 ms per page, growing linearly with the facility's case count. The scalar form `facility_id = current_setting('app.facility_id', true)` restores the `(facility_id, opened_at)` backward index scan: 0.32 ms, 140× faster (`BACKEND-SCALING-PLAN.md` §4.1). A request acts on exactly one facility (`X-Facility-Id` + `FacilityScopeGuard`), so the scalar is the natural shape; the rare group-scoped read (Control Tower, Phase 2) fans out per facility in the service — do **not** re-introduce an `OR`-of-arrays policy, it recreates the planning problem.

- **Shape 1** `facilityId` non-null → `facility_id = current_setting('app.facility_id', true)` on both `USING` and `WITH CHECK`.
- **Shape 2** `facilityId` nullable (`Rule`, `RuleVersion`, `UserRoleScope`) → `facility_id IS NULL OR facility_id = current_setting('app.facility_id', true)` on `USING`; strict equality on `WITH CHECK`. You may **read** a platform default; you may not **write** one through the app role.
- **Shape 3** `outbox_event` → per-role policies: tenant-scoped for `insurance_os_app`, `USING (true)` for `insurance_os_drainer`.

`RlsContext.run` changes with it: set `app.facility_id` (scalar, the acting facility), and fold the `set_config` calls into **one** statement (`SELECT set_config(…), set_config(…), set_config(…)`) — three round trips per transaction becomes one. Fail-closed behaviour is unchanged: unset ⇒ `NULL` comparison ⇒ zero rows, verified in the capacity review.

Every table gets `ENABLE` **and** `FORCE ROW LEVEL SECURITY`. The script fails loudly on any table it cannot classify — silence is how a table gets missed.
**Accept** Regenerating produces a file identical to the committed one (checked in CI). Every tenant table in the schema has a policy. `EXPLAIN` on the case list as `insurance_os_app` shows an index scan on `(facility_id, opened_at)`, not a seq scan.
**Test** `infra/sql/__tests__/gen-rls.spec.ts` — a table added to a fixture schema without `facilityId` and not on the allow-list causes the generator to throw.

#### P0-05 · Populate `packages/contracts`
Depends P0-01 · Files `packages/contracts/src/**` (new), `packages/contracts/package.json`
**Build** The shared Zod layer, imported by both backend and frontend. Structure: `primitives.ts` (Money, CuidId, IsoDateTime, Pagination), `enums.ts` (mirroring every Prisma enum), one file per domain (`cases.ts`, `preauth.ts`, `claims.ts`, …), `errors.ts` (the `code` union), `index.ts`.

**Every schema exports its inferred type under the same name** — `export type X = z.infer<typeof X>` — or the schema is a value only and using it in type position is a compile error.

Add a CI check that the enums here match the Prisma enums exactly; drift between them is a runtime bug that types will not catch.
**Capacity:** add one money round-trip contract test — `99999999999.99` (the `Decimal(14,2)` boundary) survives create → read → list → aggregate → wire unchanged, as a string throughout. This plus P0-28's lint gate is the scalable proof that no float coercion exists on the read path; eyeballing 100+ Decimal columns is not.
**Accept** Both apps import from `@insurance-os/contracts` and typecheck. Enum-parity check passes.
**Test** `packages/contracts/__tests__/enum-parity.spec.ts` — reads `schema.prisma`, compares every enum member set. `money-roundtrip.spec.ts` — the boundary-value round trip above.

---

### W0.3 · Identity and tenancy

#### P0-06 · Typed, validated configuration
Depends P0-01 · Files `backend/src/config/**` (rewrite)
**Build** A Zod schema over `process.env` validated at boot. Fail startup loudly on a missing or malformed value — a config error must not surface as a null three hours later. Include the three database URLs, Redis, S3, ClamAV, the OIDC issuer/audience/JWKS, and OTLP.

**Capacity:** the pool and timeouts are set explicitly, never left to defaults. `DATABASE_URL` carries `connection_limit=30` (Prisma's default is `cpus×2+1`, which nobody has ever consciously chosen); the app role gets `statement_timeout=10s` and the database `idle_in_transaction_session_timeout=20s` as the backstop behind `RlsContext`'s 15 s transaction timeout. Arithmetic: at target load (~10 rps × 30 ms transactions) mean pool occupancy is ~0.3 connections — the pool only exhausts when a transaction holds a connection across slow work, which invariant §3.8.1 forbids and these timeouts cap.
**Accept** Removing any required variable makes the app refuse to start with a message naming the variable. `SHOW statement_timeout` as the app role returns 10s.
**Test** `backend/src/config/__tests__/config.spec.ts`.

#### P0-07 · Move request context into middleware
Depends P0-06 · Files `backend/src/common/middleware/request-context.middleware.ts` (new), `backend/src/common/interceptors/request-context.interceptor.ts` (delete), `backend/src/app.module.ts` (edit), `ARCHITECTURE.md` §2.1 and §3.5 (edit)
**Build** NestJS runs guards **before** interceptors, so an interceptor cannot populate the context the guards need (§2.3). Establish a partial context in middleware: `requestId`, `traceId` (from `traceparent`, W3C), `ip`, `userAgent`, `startedAt`. `AuthGuard` then enriches it with identity. Use `AsyncLocalStorage` so the logger and audit service can reach the context without threading it through every signature.
**Accept** A log line emitted from deep inside a service carries the same `traceId` as the HTTP response header. `ARCHITECTURE.md` §3.5 no longer lists `RequestContextInterceptor` as pipeline step 1 — it encodes the very ordering bug this task fixes, and anyone building from it would reintroduce the problem. §2.1's `common/` tree gains `middleware/`.
**Test** `backend/test/integration/request-context.spec.ts` — asserts trace propagation from request to a queued job.

#### P0-08 · 🔴 Replace the AuthGuard with real OIDC validation
Depends P0-02, P0-07 · Files `backend/src/common/guards/auth.guard.ts` (rewrite), `backend/src/modules/identity/**` (new)
**Build** Delete the header-trusting implementation entirely (§2.1). The new guard:
1. Extracts the bearer token; 401 with `AUTH_TOKEN_MISSING` if absent.
2. Verifies signature against the issuer's JWKS via `jose.createRemoteJWKSet`, cached with rotation. Validates `iss`, `aud`, `exp`, `nbf`.
3. Resolves the `sub` claim to a local `User`, creating one on first login (just-in-time provisioning) but **never** granting roles from token claims alone.
4. Loads effective permissions and facility scope from `user_role_scope` in **our** database, not from the token.
5. Writes `userId`, `facilityIds`, `primaryRole`, `permissions`, `sessionId` into the context.

`IdentityService.effectivePermissions(userId, facilityId)` is the union across every role whose scope covers that facility. Cache in Redis with a 60-second TTL, invalidated on any `user_role_scope` write.

**No code path anywhere may read identity, role or facility from a request header.** Add a lint rule banning `headers['x-facility`, `headers['x-role` and `headers['x-user-id`.
**Accept** A request with a forged `x-facility-id` header and a valid token for facility A cannot read facility B. A request with no token gets 401. An expired token gets 401 with `AUTH_TOKEN_EXPIRED`.
**Test** `backend/test/e2e/auth.e2e-spec.ts` — token absent, expired, wrong audience, wrong issuer, valid-but-unknown subject, and the header-forgery attempt. All six.

#### P0-09 · Permission and facility-scope guards
Depends P0-08 · Files `backend/src/common/guards/permission.guard.ts` (rewrite), `facility-scope.guard.ts` (rewrite)
**Build** `PermissionGuard` reads `@RequirePermission(...)` metadata and checks against the resolved set. On denial it throws `ForbiddenError('PERMISSION_DENIED', { required })` — **never echo the permissions the user does have**; that is an enumeration oracle. `FacilityScopeGuard` asserts the `X-Facility-Id` being acted on is inside the user's scope.
**Accept** An executive scoped to facility A calling a facility-B route gets 403, and the audit log records the attempt.
**Test** `backend/test/e2e/rbac.e2e-spec.ts` — a matrix of all eight roles against a representative route per module.

#### P0-10 · Seed the role and permission model
Depends P0-05, P0-09 · Files `backend/prisma/seed/roles.ts` (new)
**Build** The eight system roles from §9.1 of the Foundation Document with their permission sets, marked `isSystem: true`. Permissions follow `resource:action`. A hospital may add roles; it may not edit system ones.
**Accept** Seeding is idempotent. Every `@RequirePermission` string in the codebase exists in the seeded permission table.
**Test** `backend/test/integration/permission-coverage.spec.ts` — scans the source for `@RequirePermission('…')` and asserts each is seeded. This catches typos, which otherwise fail closed and silently.

#### P0-11 · The Next.js auth bridge
Depends P0-08 · Files `frontend/src/app/(auth)/**`, `frontend/src/app/api/auth/**`, `frontend/src/lib/auth.ts`, `frontend/src/middleware.ts` (all new)
**Build** Authorization-code + PKCE handled entirely in route handlers. Tokens live in an `httpOnly`, `Secure`, `SameSite=Lax` cookie and **never** reach client-side JavaScript. A BFF proxy route attaches the bearer token server-side. Silent refresh before expiry. Middleware redirects unauthenticated requests to login and preserves the return path. A facility switcher for users scoped to more than one.
**Accept** `document.cookie` in the browser console reveals no token. Session survives a full page reload. Logout clears the cookie and ends the Keycloak session.
**Test** `frontend/e2e/auth.spec.ts` (Playwright) — login, reload, switch facility, logout, and a direct navigation to a protected route while logged out.

---

### W0.4 · Audit and event spine

#### P0-12 · Append-only enforcement
Depends P0-03 · Files `infra/sql/01_constraints.sql` (edit)
**Build** Make the file idempotent (`ensure_check` helper; `DROP TRIGGER IF EXISTS` before create). Add the CHECK constraints from ARCHITECTURE.md §4.3. Critically, add **statement-level TRUNCATE triggers** alongside the row-level UPDATE/DELETE triggers on `audit_log` and `case_event` — a row trigger never fires for `TRUNCATE`, so without this the audit log can be emptied in one statement.

**Capacity:** `audit_log`, `case_event` and `outbox_event` are created as **declaratively partitioned tables, by month** (`occurred_at` / `created_at`), in the first real migration — while they are empty and it is free. These are the three tables that grow without bound (~4M, ~2M and ~2–3M rows/yr at target after P0-13's read-audit decision; 20× that at scale), and retrofitting partitioning onto a populated hash-chained append-only table means rewriting the chain-read query and re-validating the verifier under an auditor's gaze. Consequence to design in, not discover: a unique constraint on a partitioned table must include the partition key, so `audit_log`'s `(facility_id, sequence)` becomes per-`(facility, month)` — the chain carries a head-hash link row across month boundaries (defined here, consumed by P0-13 and verified by P0-14). Append-only triggers attach to every partition; the partition-creation helper (P0-29) does this automatically.
**Accept** `UPDATE audit_log SET action='x'` raises. `DELETE FROM audit_log` raises. `TRUNCATE audit_log` raises.
**Test** `backend/test/integration/append-only.spec.ts` — all three, for both tables.

#### P0-13 · Audit service with hash chaining
Depends P0-12 · Files `backend/src/modules/audit/**`
**Build** `append(tx, entry)` inside the caller's transaction. Serialise per facility with `pg_advisory_xact_lock(hashtext(facilityId))`, then a single `WITH prev AS (…) INSERT … SELECT` that reads the previous hash and writes `sha256(prevHash || canonicalPayload)`.

`canonicalPayload` must be **deterministic**: sorted keys, no whitespace, UTC ISO-8601. Non-deterministic serialisation makes chain verification fail spuriously, and a verifier you do not trust is worse than none.

Document the cost honestly in a comment: the advisory lock is held until the **caller's** transaction commits, so all writes for one facility serialise for that span. Keep domain transactions short and append late. Measured ceiling (`BACKEND-SCALING-PLAN.md` §4.2): ~1,300 appends/s/facility append-late — throughput is exactly 1/(lock-to-commit window), so 5 ms of work inside the window collapses it 11×.

**Capacity — two additions:**
1. **The lock-ordering invariant §3.8 binds this service.** `append()` is the *last* serialisation point acquired in any transaction, and any transaction that also appends a `case_event` must already hold that case's row lock. The alternative interleaving — case-event insert, then advisory lock, racing a writer that took the locks in the other order — deadlocks; reproduced in two psql sessions in the capacity review. This is a correctness rule, not a performance preference.
2. **The read-audit volume decision (invariant §3.5.1)** is implemented here: `append()` is called for record views and exports via `@AuditedRead()` routes, never for list/poll endpoints. Blanket GET auditing writes ~10× the domain volume into the chain and makes reads queue on the write lock.
**Accept** Two concurrent writers in the same facility produce a linear chain with no fork and no duplicate sequence. The month-boundary link row (P0-12) chains correctly: the first entry of a new month carries the previous month's head hash as `prevHash`.
**Test** `backend/test/integration/audit-chain.spec.ts` — 50 concurrent appends, assert sequence is `1..50` with every `prevHash` matching. `audit-deadlock.spec.ts` — two concurrent transactions on the same case, each writing a case event and an audit entry, looped 50×: zero deadlocks with the §3.8 ordering, and a deliberately mis-ordered variant demonstrates the deadlock the rule prevents.

#### P0-14 · Chain verification job
Depends P0-13 · Files `backend/src/modules/audit/infrastructure/chain-verify.processor.ts`
**Build** A nightly repeatable job walking each facility's chain, alerting on the first mismatch with the sequence number. Also verify `case_event` chains.

**Capacity:** the verifier is **checkpointed from day one** — persist `(facility, lastVerifiedSequence, headHash)` and verify only rows appended since, with a full re-walk monthly. A full nightly walk is O(all rows ever) and stops fitting the night window somewhere in year two; a verifier nobody runs is worse than none, because it claims coverage. It must also understand the P0-12 month-boundary link rows, or every 1st of the month is a false alarm.
**Accept** Manually corrupting a hash in a test database causes the job to report that exact row. Nightly runtime is proportional to the day's appends, not to table size. A month boundary verifies clean.
**Test** `backend/test/integration/chain-verify.spec.ts`.

#### P0-15 · Case events
Depends P0-13 · Files `backend/src/modules/cases/domain/case.events.ts` (edit), `application/case-event.service.ts` (new)
**Build** Hash-chained per case with a monotonic `sequence`. Define `CaseEventType` and a **total** `EVENT_FOR_STATE: Record<CaseState, CaseEventType>` map so the compiler rejects a new state that has no event. An `eventTypeFor` that can return `undefined` writes `null` into a `NOT NULL` column, and a cancelled case then leaves no trace on the timeline.

**Capacity:** `sequence` allocation obeys invariant §3.8.3 — the service asserts the case row is locked (`SELECT … FOR UPDATE` earlier in the same transaction) before inserting, and allocates the next sequence under that lock. The current scaffold's unlocked `findFirst` max+1 (`cases.service.ts`) produces duplicate-sequence P2002s under the first pair of concurrent writers; and an insert made *without* the row lock is one half of the reproduced advisory-lock deadlock. Replace it here.
**Accept** Every one of the 23 `CaseState` values maps to an event type. Adding a state without an event fails typecheck. 50 concurrent appends to one case produce sequence `1..50`, no gaps, no P2002, no deadlock.
**Test** `case-events.spec.ts` — exhaustiveness assertion over the enum, plus the concurrent-append test above.

#### P0-16 · Transactional outbox and drainer
Depends P0-04, P0-13 · Files `backend/src/infrastructure/queue/outbox.service.ts` (rewrite), `outbox-drainer.processor.ts` (new)
**Build** `emit(tx, event)` writes inside the domain transaction. The drainer runs on a **separate Prisma client connected as `insurance_os_drainer`** and must get two things right that the obvious implementation gets wrong:

1. **Claim and mark in one interactive transaction.** `FOR UPDATE SKIP LOCKED` only holds a lock for the life of its transaction; claiming in one statement and updating in another releases it in between, and two drainers publish the same row.
2. **Alias columns explicitly.** `$queryRaw` returns raw column names, not Prisma's camelCase mapping — `SELECT trace_id AS "traceId"`, or `row.traceId` is silently `undefined`.

On publish failure, reset `publishedAt` to null and increment `attempts`.

**Capacity — three changes to the obvious implementation** (`BACKEND-SCALING-PLAN.md` §4.7):
1. Replace the schema's `@@index([publishedAt, createdAt])` with a **partial index** `ON outbox_event (created_at) WHERE published_at IS NULL`. Measured at 1M rows / 5k pending: 4.4 ms claim (scan + sort of all pending, and the full index churns once per row published) vs **0.19 ms** with the partial, which stays at pending-set size.
2. Batch **500**, and if a batch comes back full, drain again immediately instead of waiting out the interval. This lifts the ceiling from batch/interval = 200 ev/s to ~2–5k ev/s — enough that a 4,000-row tariff import doesn't visibly lag the spine.
3. State the ordering contract in `ARCHITECTURE.md` §6.3: delivery is **at-least-once and out-of-order** (parallel drainers reorder; consumers key on the aggregate and use `sequence` to reject stale). It is already the contract for NHCX callbacks; make it the internal one before consumers exist to assume otherwise.
**Accept** Two drainers running concurrently against 1,000 rows publish each exactly once. Killing the drainer mid-batch loses at most one batch and re-publishes on restart. The claim query's `EXPLAIN` shows the partial index, no sort.
**Test** `backend/test/integration/outbox.spec.ts` — concurrent drainers, publish failure, restart-after-crash.

#### P0-29 · Partition lifecycle and archival
Depends P0-12, P0-16 · Files `backend/src/modules/audit/infrastructure/partition.processor.ts` (new), `infra/sql/03_partitions.sql` (new), `docs/adr/0004-outbox-disposal.md` (new)
**Build** The operational half of P0-12's partitioning, on the `reports` queue:
1. **Partition creation** — a monthly job creates next month's partitions for `audit_log`, `case_event`, `outbox_event` ahead of time (a missing partition turns every insert into an error at midnight on the 1st), and attaches the append-only triggers to each new partition.
2. **Archival** — closed `audit_log`/`case_event` partitions older than the hot window (1 year — DPDP Rule 6 wants access logs ≥ 1 year) are copied to S3 (`s3://…/archive/{table}/{yyyy-mm}/`), verified against the chain, and detached. Archive is a copy, never a purge — these tables have no delete path.
3. **Outbox disposal** — published `outbox_event` partitions older than ~30 days are **dropped**. `ARCHITECTURE.md` §4.1 lists `OutboxEvent` as no-delete; partition-drop of fully-published plumbing rows is the amendment, and it goes through an ADR (`0004`) rather than silently — that is what ADRs are for. Without disposal the busiest table in the system grows ~2–3M rows/yr and its dead-tuple churn (one UPDATE per row at publish) makes vacuum a permanent tenant.
**Accept** A month rollover under load loses no writes. An archived partition's chain verifies from S3. Dropping an outbox partition containing any unpublished row is refused.
**Test** `backend/test/integration/partitions.spec.ts` — rollover insert continuity, archive-and-verify, refused drop with one unpublished row.

---

### W0.5 · Platform services

#### P0-17 · Queue topology and base processor
Depends P0-16 · Files `backend/src/infrastructure/queue/**`
**Build** Register the ten queues from ARCHITECTURE.md §8.1 in one file. `BaseProcessor` enforces: a job without `facilityId` throws `UnrecoverableError`; a synthetic `RequestContext` is built and all work runs inside `RlsContext.run`; the trace id from the originating request is carried through. Dead-letter handling routes to `integration_error` or the manager's exception register — never a silent drop.
**Accept** A job with no `facilityId` fails immediately without retrying. A failing job lands in the DLQ after its configured attempts.
**Test** `backend/test/integration/queue.spec.ts`.

#### P0-18 · SLA clock primitives
Depends P0-17 · Files `backend/src/modules/sla/**`
**Build** `startClock` persists absolute `warnAt`/`escalateAt`/`deadlineAt` and schedules three delayed jobs with deterministic ids (`warn:{clockId}`, `escalate:{clockId}`, `breach:{clockId}`).

**BullMQ's `delay` is milliseconds from now, not an absolute timestamp.** Passing `at.getTime()` adds ~1.8 × 10¹² ms to *now*, scheduling the job roughly 56 years out — the clock silently never fires, which is a much harder bug to spot than one that fires immediately. Convert: `Math.max(0, at.getTime() - Date.now())`.

Note `ARCHITECTURE.md` §8.3 carries the same sentence with the wrong consequence; correct it there as part of this task.

`stopClock` removes all three by id. Every handler re-reads the clock and no-ops if already stopped — the race between "payer responded" and "the delayed job fired" is guaranteed to happen.

**Capacity — the clock must survive losing its jobs.** The delayed jobs are scheduled *after* the clock row commits; if `queue.add` fails (Redis full, restart mid-request) the clock exists in Postgres and silently never fires — the worst failure in the system, because everything looks healthy. Two defences, both required:
1. Schedule the three jobs from an outbox handler (`sla.clock_started` emitted in the clock's transaction), not from the request path — at-least-once delivery plus the deterministic job ids make the retry idempotent.
2. A repeatable `sla.evaluate` sweep (already in the §8.1 job-kind list) runs every minute over `sla_clock WHERE state = 'RUNNING' AND warn_at < now()` — the `(facility_id, state, deadline_at)` index serves it — and fires anything whose delayed job went missing, incrementing `sla_sweep_recovered_total`. That metric is a **page** at any non-zero value: it means delayed jobs are being lost.
**Accept** A clock started with a 60-minute deadline fires warn at 45 and escalate at 55. Stopping it cancels all three. Deleting a clock's delayed jobs from Redis by hand fires the transitions via the sweep within one cycle, and the recovery metric increments.
**Test** `sla.spec.ts` with fake timers, plus an integration test asserting deterministic job ids exist in Redis, plus the deleted-jobs sweep-recovery test above.

#### P0-19 · Document pipeline
Depends P0-17 · Files `backend/src/modules/documents/**`
**Build** Presign → direct browser upload to a **quarantine** bucket → `complete` endpoint enqueues scan. Pipeline: ClamAV scan → SHA-256 (streamed) → promote to the durable bucket at `{facilityId}/{caseId}/{documentId}/v{n}/{sha256}.{ext}` → version row → index.

Nothing leaves quarantine before it is clean; no path serves a `PENDING` or `INFECTED` version. Serving is `GET /v1/documents/:id/versions/:v/url` → permission check → audit entry with `action: 'VIEW'` → 60-second presigned GET. Never a public URL.
**Accept** An EICAR test file is quarantined and never served. A clean file is retrievable only through the audited path, and the audit entry exists.
**Test** `documents.spec.ts` with the EICAR string, plus an assertion that a direct bucket URL is not publicly readable.

#### P0-20 · Search abstraction (Postgres-backed)
Depends P0-05 · Files `backend/src/infrastructure/search/**`
**Build** A `SearchService` interface with a `pg_trgm` implementation over `case_number`, `full_name`, `uhid`, `policy_number`. Indexing is driven off outbox events, never inside a request transaction. The interface must be shaped so an OpenSearch implementation drops in later without touching callers.
**Accept** Universal search resolves a UHID, case number, patient name or policy number to the right case in under 300 ms at seed volume.
**Test** `search.spec.ts` covering each resolvable identifier type.

#### P0-21 · Health, telemetry and the role assertion
Depends P0-06 · Files `backend/src/infrastructure/telemetry/**`, `backend/src/main.ts` (edit)
**Build** Import the OTel bootstrap as the **first import in `main.ts`**, before Nest, or auto-instrumentation misses the HTTP server and Prisma. Structured JSON logs carrying `traceId`, `facilityId`, `userId`, `caseId`. `/health` (liveness) and `/health/ready` (Postgres, Redis, S3, Keycloak JWKS).

**At boot, assert the runtime database role has no `BYPASSRLS` and refuse to start if it does.** If the app ever connects with the migrate role, RLS silently stops protecting anything and nothing else will tell you.

Never log: patient name, policy number, document content, tokens, or any extracted clinical field.
**Accept** A trace in Jaeger spans browser → BFF → Nest → Postgres → queued job. Booting with `DATABASE_URL` pointed at the migrate role fails with a clear message.
**Test** `telemetry.spec.ts` for the role assertion and a log-redaction test asserting a patient name never appears in output.

---

### W0.6 · Contracts and API surface

#### P0-22 · OpenAPI generation and the typed client
Depends P0-05 · Files `backend/src/main.ts` (edit), `backend/scripts/openapi.ts` (new), `frontend/scripts/generate-client.ts` (new), `.github/workflows/ci.yml`
**Build** Generate OpenAPI 3.1 from decorators at build time, write it to `docs/openapi.json`, and generate the frontend client from that artefact in CI. Add a spec-diff check: a breaking change without a version bump fails the build.
**Accept** `make contracts` regenerates both. The frontend client is fully typed with no hand-written request code.
**Test** CI job asserting the committed spec matches a freshly generated one.

### W0.7 · Seed and demo tenant

#### P0-23 · Seed the demo tenant
Depends P0-10, P0-05 · Files `backend/prisma/seed/**` (rewrite)
**Build** A populated environment, not an empty one. **Use a fictional hospital name** — seeding "Apollo Hospitals" makes every demo look like a customer relationship that does not exist, and that is a claim you cannot make. Suggested: *Meridian Healthcare Group* with *Meridian City Hospital*.

Realistic Indian payer structure: a mix of insurers and TPAs with plausible product shapes, contracted tariffs, packages and non-payable lists. Realistic procedures and rupee amounts. **All patient data synthetic** — generated names, no real UHIDs, no real policy numbers.

Ten cases spread across the lifecycle: one `REGISTERED`, one `PREAUTH_QUERIED`, one `DISCHARGE_AUTH_PENDING`, one `CLAIM_SUBMITTED`, one `PREAUTH_APPROVED` mid-treatment with an enhancement due. Live SLA clocks in every state, **including one deliberately breaching two minutes after seed** so the escalation path can be watched end to end.

This seeded tenant is also what App Review and any prospect demo sees. Treat it as a product surface.
**Accept** `make reset` then login as the executive shows a populated work queue. An empty screen means the seed is broken and fixing it is the highest-priority task in the repo.
**Test** `seed.spec.ts` — asserts every case state in the fixture set exists and at least one clock is in each SLA state.

#### P0-24 · Error taxonomy and the problem+json filter
Depends P0-05 · Files `backend/src/common/errors/**` (edit), `filters/domain-exception.filter.ts` (edit)
**Build** The `DomainError` hierarchy with a stable `code` union exported from contracts. RFC 9457 rendering with `type`, `title`, `status`, `code`, `detail`, `instance`, `traceId`, `meta`. Prisma errors map to domain errors — a unique-constraint violation must never reach the client as a Prisma stack trace.
**Accept** Every thrown error renders as problem+json with a `traceId`. No stack trace or SQL leaves the process in a response.
**Test** `errors.e2e-spec.ts` — one assertion per error class, plus a Prisma P2002 mapping test.

---

### W0.8 · Test harness and CI

#### P0-25 · Integration test harness
Depends P0-03 · Files `backend/test/**`
**Build** Testcontainers spinning real Postgres and Redis. A helper that runs migrations plus `apply.ts`, seeds a minimal fixture, and exposes `asFacility(id, fn)` and `asRole(role, fn)`. **Test clients connect as `insurance_os_app`, never the migration role** — testing RLS as a `BYPASSRLS` role proves nothing.
**Accept** `npm test` runs green from a clean machine with only Docker available.
**Test** The harness itself is exercised by every other integration test.

#### P0-26 · 🔴 The RLS suite
Depends P0-25, P0-04 · Files `backend/test/e2e/rls.e2e-spec.ts`
**Build** The only proof that tenant isolation works. All cases run against the **scalar** `app.facility_id` policy shape from P0-04. Minimum cases:
1. Facility context never set → zero rows.
2. Context set to the empty string → zero rows.
3. Facility A cannot read a known case id belonging to facility B.
4. Facility A cannot **write** a row carrying facility B's id (`WITH CHECK`).
5. A nullable-facility row (a platform-default `Rule`) is readable by every facility but writable by none.
6. The outbox drainer role sees all facilities; the app role sees only its own.
7. **Capacity:** the case list under a set context uses the `(facility_id, opened_at)` index — assert via `EXPLAIN` that no seq scan appears. This is the regression guard for the P0-04 scalar-policy decision; if someone reverts to the array shape, the plan flips back to a seq scan and this test, not production, is where it surfaces.

**Both statements of a context test must sit inside one interactive transaction.** `set_config(…, true)` is transaction-scoped: run outside a transaction the value is discarded at the end of that statement, the query then runs with the setting *unset*, and the test passes for the wrong reason — it would still pass if the empty-string case failed open, which is exactly the case it claims to cover.
**Accept** All seven pass as `insurance_os_app`. The job is **blocking** in CI.
**Test** This is the test.

#### P0-27 · Playwright and the E2E skeleton
Depends P0-11, P0-23 · Files `frontend/e2e/**`, `playwright.config.ts`
**Build** Playwright against an ephemeral stack, with an auth fixture that logs in once per role and reuses storage state. Stub the five paths from §10 as skipped tests so the gaps are visible in the report rather than forgotten.
**Accept** `npm run test:e2e` runs against `make up` locally and in CI.
**Test** The auth fixture itself, run as a smoke test.

#### P0-28 · CI pipeline
Depends P0-25, P0-26 · Files `.github/workflows/ci.yml`
**Build** Stages: lint (including boundary rules) → typecheck (backend, frontend, contracts) → unit → integration → **rls (blocking)** → contract/OpenAPI diff → build + image scan → e2e. Cache node_modules and the Prisma client. Fail the build on any `eslint-disable` added without an accompanying comment.

**Capacity — three lint gates join the boundary rules** (same logic: an invariant that lives only in prose decays):
1. **Money**: ban `parseFloat` and `Number(` in `src/modules/*/application/**` and `src/modules/*/infrastructure/**` — invariant §3.2.2 in the linter, not just the document. The two real leak paths are raw-SQL aggregates (node-postgres returns `numeric` as a string; one `parseFloat` destroys it) and event payloads built with `Number(x)`.
2. **Tenancy**: ban `set_config` outside `backend/src/infrastructure/postgres/` (invariant §3.8.4 — one session-scoped set is a cross-tenant context leak under connection pooling).
3. **Transactions**: flag `HttpClient`, `fetch`, S3, ClamAV and AI-service imports inside `application/**` files that also import `RlsContext` — an approximation of invariant §3.8.1 (no outbound I/O holding a transaction). It will need occasional `eslint-disable`-with-comment, which is exactly the review conversation the rule exists to force.
**Accept** A PR that breaks tenant isolation cannot be merged.
**Test** Deliberately break an RLS policy in a branch and confirm CI goes red.

---

## 5. Design system

Build this **before** any Phase 1 UI task. Retrofitting tokens onto twenty screens is a rewrite; defining them now is a day.

### 5.0 What this interface is

An insurance executive will look at this software for seven hours a day, on a hospital desktop, under fluorescent light, often on a 1366×768 screen. It is not a marketing site and it is not a consumer app. The design goals, in priority order:

1. **Scanability** — find the case that is about to breach, in under two seconds.
2. **Density** — as many actionable rows on screen as legibility allows.
3. **Calm** — colour means something. If everything is coloured, nothing is urgent.
4. **Legibility of numbers** — money and clocks are the content. They must align, never wrap, and never be mistaken for one another.

### 5.1 Colour tokens

Every semantic foreground below is verified at **≥4.5:1 against all three surfaces it can land on** — `--surface`, `--surface-2` (zebra) and `--surface-3` (row hover) — because `<SLAClock>` and `<StateBadge>` render inside table rows at 13px and a hover state must not drop a label below AA. Component boundaries are verified at ≥3:1 per SC 1.4.11. The two ratios quoted per token are on `--surface` and on `--surface-3`, the best and worst cases.

**Light** — `:root`

```css
--bg:              #FAFBFC;   /* page ground — softer than pure white under fluorescent light */
--surface:         #FFFFFF;   /* cards, table rows */
--surface-2:       #F1F5F8;   /* table headers, zebra, inset panels */
--surface-3:       #E7EDF2;   /* hover on surface-2 */
--border:          #DCE3E9;   /* hairlines — decorative, outside SC 1.4.11 */
--border-strong:   #7F8C99;   /* 3.43:1 — input borders. A control's boundary is
                                 information, so it needs 3:1, not a pale grey. */

--text:            #14202B;   /* 16.5 / 14.0 — primary */
--text-muted:      #536270;   /*  6.3 /  5.3 — labels, secondary */
--text-subtle:     #5E6C7A;   /*  5.4 /  4.6 — timestamps, metadata */

--accent:          #0E6E6B;   /*  6.1 /  5.1 — primary action, links */
--accent-hover:    #0B5754;
--accent-fg:       #FFFFFF;   /*  6.1 on accent */
--accent-bg:       #E8F3F2;
--accent-bg-fg:    #0A5754;   /*  7.4:1 on accent-bg */

/* SLA and semantic — foreground on --surface */
--ok:              #166B3D;   /* 6.6 / 5.6  running, healthy, recovered */
--warn:            #8A5900;   /* 6.0 / 5.1  approaching threshold */
--escalate:        #B8460E;   /* 5.4 / 4.5  escalated */
--breach:          #B81D36;   /* 6.4 / 5.5  breached, denied, at risk */
--info:            #1B5FA6;   /* 6.5 / 5.5  informational */

/* Subtle semantic fills — badge backgrounds, all ≥5.7:1 with their fg */
--ok-bg: #E4F3EA;        --ok-bg-fg: #14663C;
--warn-bg: #FBF0DC;      --warn-bg-fg: #835400;
--escalate-bg: #FBEBE2;  --escalate-bg-fg: #93370B;
--breach-bg: #FBE7EB;    --breach-bg-fg: #93172B;
--info-bg: #E6EFF9;      --info-bg-fg: #164C85;

--focus:           #1B5FA6;   /* focus ring — never removed, never colour-only */
--overlay:         rgb(20 32 43 / 0.45);
```

**Dark** — `:root[data-theme="dark"]` and `@media (prefers-color-scheme: dark) :root:not([data-theme="light"])`

```css
--bg:              #0E1519;
--surface:         #151E24;
--surface-2:       #1D2830;
--surface-3:       #26333C;
--border:          #2A3742;
--border-strong:   #617485;   /*  3.50 — same reasoning as light */

--text:            #E6EDF3;   /* 14.3 / 11.0 */
--text-muted:      #9FB0BD;   /*  7.6 /  5.8 */
--text-subtle:     #92A4B0;   /*  6.6 /  5.0 */

--accent:          #3FB0AC;   /*  6.5 /  5.0 */
--accent-hover:    #5AC4C0;
--accent-fg:       #0A1F1E;
--accent-bg:       #10312F;
--accent-bg-fg:    #6FCDC9;

--ok:              #4ECB84;   /*  8.2 /  6.3 */
--warn:            #E0A33A;   /*  7.6 /  5.8 */
--escalate:        #F08050;   /*  6.4 /  4.9 */
--breach:          #F5809A;   /*  6.8 /  5.2 */
--info:            #6AA9E8;   /*  6.8 /  5.2 */

--ok-bg: #12301F;        --ok-bg-fg: #7BDCA5;
--warn-bg: #35270C;      --warn-bg-fg: #EFC073;
--escalate-bg: #3A1D0E;  --escalate-bg-fg: #F5A582;
--breach-bg: #3A1520;    --breach-bg-fg: #F79AAC;
--info-bg: #10263D;      --info-bg-fg: #96C4F0;

--focus:           #6AA9E8;
--overlay:         rgb(0 0 0 / 0.6);
```

**Rules**

1. Define the complete light palette on bare `:root`. Redefine **only** the tokens that change in the dark blocks. A colour whose only definition lives inside a media query breaks the explicit toggle.
2. `--breach` is reserved for breach, denial and at-risk money. Do not use it for a delete button.
3. **Never convey state by colour alone.** Every semantic use pairs colour with an icon and a text label. Roughly 1 in 12 men has a colour vision deficiency; several of them work at every hospital insurance desk.
4. A semantic foreground must clear 4.5:1 on `--surface`, `--surface-2` **and** `--surface-3`. Verify against the hover surface, not just the resting one — a label that becomes unreadable when you point at it is a real failure that no static screenshot catches.
5. `--border` is decorative and may stay pale. `--border-strong` carries information (it is what tells you where an input is) and must clear 3:1.
6. No hex literal in a component. Ever.

### 5.2 Typography

```css
--font-ui:   'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
--font-mono: 'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace;

--text-2xs:  11px / 16px;   /* table micro-labels, badge text */
--text-xs:   12px / 16px;   /* metadata, timestamps, helper text */
--text-sm:   13px / 18px;   /* DEFAULT for table cells and dense lists */
--text-base: 14px / 20px;   /* DEFAULT for body, forms, paragraphs */
--text-lg:   16px / 24px;   /* section headings, card titles */
--text-xl:   20px / 28px;   /* page titles */
--text-2xl:  24px / 32px;   /* control-tower figures */
--text-3xl:  30px / 36px;   /* the one headline number on a screen */

--weight-normal: 400;  --weight-medium: 500;
--weight-semibold: 600;  --weight-bold: 700;
```

**Rules**

1. **Every number uses `font-variant-numeric: tabular-nums`.** Money, counts, clocks, percentages. Proportional figures make a column of rupee amounts impossible to scan, and this is a product about scanning columns of rupee amounts.
2. Identifiers — case numbers, claim numbers, UTRs, policy numbers, ICD codes — render in `--font-mono` at `--text-xs` or `--text-sm`. They are read character by character, and a monospace face makes a transposed digit visible.
3. Body text never below `--text-sm` (13px). `--text-2xs` is for badges and column micro-labels only, never a sentence.
4. Never centre body text. Never justify. Numbers right-align; text left-aligns; the header aligns with its column.

### 5.3 Spacing, density, radius, elevation

```css
--space-1: 4px;   --space-2: 8px;   --space-3: 12px;  --space-4: 16px;
--space-5: 20px;  --space-6: 24px;  --space-8: 32px;  --space-10: 40px;
--space-12: 48px; --space-16: 64px;

--radius-sm: 4px;  --radius-md: 6px;  --radius-lg: 8px;  --radius-full: 9999px;

--row-compact: 36px;   /* default for case lists and queues */
--row-default: 44px;   /* forms, settings, anything with a control in the row */
--control-h:   32px;   /* inputs, buttons, selects */
--control-h-sm: 26px;

--shadow-sm: 0 1px 2px rgb(20 32 43 / 0.06);
--shadow-md: 0 4px 12px rgb(20 32 43 / 0.10);
--shadow-lg: 0 12px 32px rgb(20 32 43 / 0.16);

--motion-fast: 120ms cubic-bezier(0.2, 0, 0.2, 1);   /* state changes */
--motion-base: 200ms cubic-bezier(0.2, 0, 0.2, 1);   /* overlays, drawers */
```

**Rules**

1. **Borders over shadows.** This is a dense tool; shadows on every card create visual noise. Shadow is for things that genuinely float — dropdowns, dialogs, popovers.
2. Radius `--radius-full` only on badges and avatars. Everything else is `sm` or `md`.
3. `--row-compact` is the default. A 1366×768 screen must show at least 14 case rows without scrolling.
4. Wrap every transition in `@media (prefers-reduced-motion: reduce) { transition: none }`.

### 5.4 Accessibility — the non-negotiable set

Target **WCAG 2.2 Level AA**.

| Requirement | Rule |
|---|---|
| Contrast | 4.5:1 body text, 3:1 large text and UI component boundaries. Tokens above are pre-verified. |
| Target size (2.5.8, AA) | Interactive targets ≥ 24×24 CSS px, or with ≥24px spacing. Table row actions must not be 16px icons crammed together. |
| Focus visible (2.4.7) | A 2px `--focus` ring with a 2px offset on every focusable element. `outline: none` without a replacement is a defect. |
| Focus not obscured (2.4.11, new in 2.2) | A sticky table header must not cover the focused row. Test by tabbing through a long list. |
| Keyboard | Every action reachable without a mouse. No keyboard trap. Dialogs trap focus and restore it on close. |
| Colour independence (1.4.1) | Colour + icon + text, always. |
| Labels | Every input has a `<label>`. Placeholder text is never the label. |
| Errors (3.3.1, 3.3.3) | Errors identified in text, associated with the field via `aria-describedby`, and a correction suggested. |
| Live regions | SLA state changes and toasts announce via `aria-live="polite"`. A breach announces `assertive`. |
| Motion | Respect `prefers-reduced-motion`. Nothing auto-animates a clock. |
| Zoom (1.4.10) | Usable at 200% zoom and at 320px reflow width without horizontal scrolling of the page (wide tables scroll inside their own container). |

**Testing**: `axe-core` runs in the Playwright suite on every screen. Zero criticals is a merge gate.

### 5.5 The nine signature components

These carry the product's character. Build them once, in `frontend/src/components/shared/`, and use them everywhere.

---

#### `<SLAClock>` — the most important component in the product

Renders time **remaining**, never a raw timestamp. Server supplies `deadlineAt`, `warnAt`, `escalateAt`, `state`; the client only counts down.

| State | Colour | Icon | Label | Behaviour |
|---|---|---|---|---|
| `RUNNING` | `--ok` | ● circle | `47 min left` | ticks every 30s |
| `WARNING` | `--warn` | ▲ triangle | `12 min left` | ticks every 10s |
| `ESCALATED` | `--escalate` | ▲▲ | `4 min left · escalated` | ticks every 5s |
| `BREACHED` | `--breach` | ■ square | `Breached 18 min ago` | counts up |
| `MET` | `--text-subtle` | ✓ | `Met in 34 min` | static |
| `CANCELLED` | `--text-subtle` | — | `Cancelled` | static |

Rules: tabular numerals; never re-render the whole row on tick; announce a transition into `WARNING` or `BREACHED` via `aria-live`; show the source (`IRDAI 1h`, `Contract`, `GIC 48h`) in a tooltip, because a user challenged on a deadline needs to know where it came from.

---

#### `<Money>`

Props `{ value: string | null, tone?: 'default'|'positive'|'negative'|'muted', size?, showSign? }`.

Rules: Indian digit grouping (`₹8,42,000`); tabular numerals; right-aligned in tables; `null` renders as `—` in `--text-subtle`, **never** `₹0` — zero and unknown are different facts and conflating them is how a claim gets written off. Accepts a decimal **string**; never a `number`.

---

#### `<StateBadge>`

All 23 `CaseState` values, grouped into five visual families so the eye learns them. Every state must have a tone — a badge with no mapping renders as an unstyled string, and `TREATMENT_ONGOING` and `DISCHARGED` are on the happy path of E2E-1 and E2E-3:

| Family | States | Tone |
|---|---|---|
| Neutral | `REGISTERED`, `ELIGIBILITY_VERIFIED`, `APPEAL_DECIDED` | `--surface-2` / `--text-muted` |
| In flight | `PREAUTH_SUBMITTED`, `TREATMENT_ONGOING`, `DISCHARGE_AUTH_PENDING`, `DISCHARGED`, `CLAIM_SUBMITTED`, `PAYMENT_PENDING`, `APPEAL_PENDING` | `--info-bg` |
| Needs action | `PREAUTH_QUERIED`, `CLAIM_QUERIED`, `RECOVERY_PENDING` | `--warn-bg` |
| Good | `PREAUTH_APPROVED`, `CLAIM_APPROVED`, `PAID`, `RECONCILED`, `CLOSED` | `--ok-bg` |
| Bad | `PREAUTH_REJECTED`, `CLAIM_DENIED`, `ACCEPTED_AS_DENIED`, `WRITTEN_OFF`, `CANCELLED` | `--breach-bg` |

Always text + tone. Never a bare colour dot.

---

#### `<WorkQueue>`

The landing screen of every operational role. A ranked list of groups, each carrying a count, a rupee total and the earliest deadline.

```
● BREACHING NOW                                    ₹6.4 L
  Pre-auth SLA breached              3 cases   ›
  Query window closing < 2h          7 cases   ›
● TODAY                                            ₹18.2 L
  Documents missing before submission 12 cases  ›
```

Rules: ordered by `deadline proximity × amount at stake`, computed server-side. Group headers are buttons that filter the case list. Empty state is a real achievement, not a blank panel — say so. Polls every 30s, and **not** while the tab is hidden.

---

#### `<CaseTimeline>`

The chronological `case_event` record, rendered for the viewer's role. Grouped by day, newest first, with actor, action and rupee delta where one exists. Every entry is expandable to its payload and hash. Exportable to PDF — a hospital defending a discharge delay needs a document, not a screenshot.

---

#### `<VarianceBreakdown>`

Requested vs approved, attributed line by line, each row carrying its rule, its evidence and whether it is challengeable.

```
Requested  ₹3,25,000     Approved  ₹2,75,000     Difference  ₹50,000
  Non-payables       ₹12,500   policy exclusion 4.2      not challengeable
  Co-pay             ₹18,750   10% contractual           not challengeable
  Room differential   ₹8,500   entitlement ₹7,500/day    CHALLENGEABLE
  Excluded items     ₹10,250   clause 6.1                CHALLENGEABLE
```

An unattributed residual is **shown explicitly**, never distributed across the categories. An unexplained gap is itself a finding and routes to the manager's exception register.

---

#### `<DocumentChecklist>`

Discharge readiness and pre-auth completeness. Three states per item: ✓ present, ✗ **blocking**, ! advisory. Blocking items show the owning department and a one-click "notify". Submission is gated on zero blocking items and the gate is enforced server-side too — a disabled button is a courtesy, not a control.

---

#### `<AuditRibbon>`

On any record: who last changed it, when, and what it was before. One line, `--text-xs`, `--text-subtle`. Expands to the full field history.

---

#### `<DataTable>`

Dense, keyboard-navigable, keyset-paginated.

Rules: sticky header; `--row-compact`; zebra on `--surface-2`; row hover on `--surface-3`; **whole row is a link target** but inner action buttons stop propagation; arrow keys move the focused row, `Enter` opens it; column visibility persisted per user; horizontal overflow scrolls **inside the table container**, never the page; loading renders a skeleton with the same row height and column count as the real thing, so nothing shifts when data arrives.

### 5.6 Interaction patterns

| Pattern | Rule |
|---|---|
| **Loading** | Skeletons that match the final layout. Never a centred spinner where a table will be — it shifts everything when data lands. |
| **Empty (no data yet)** | Explain what will appear here and give the action that creates the first one. |
| **Empty (no results)** | Different message, and offer to clear the filter. Conflating these two is the most common empty-state mistake. |
| **Error** | What failed, what to do, a retry, and the `traceId` in small text so support can find it. |
| **Optimistic update** | Permitted for assignment, notes, filters. **Never** for anything that submits to a payer or moves money. |
| **Destructive confirm** | Say what will happen, not "Are you sure?". Write-off and permission changes require typing the case number to confirm. |
| **Toasts** | Success is a toast. Failure is inline, next to the thing that failed. A failure that scrolls away is a failure you did not see. |
| **Unsaved changes** | Warn on navigation away from a composed pre-auth or query response. Autosave drafts every 10s to local state. |
| **Long operations** | Anything over 2s gets progress. Anything over 10s becomes a background job with a notification. |

### 5.7 Copy rules

- Money always carries `₹` and Indian grouping.
- Deadlines under 24h render as remaining duration; beyond that, absolute.
- Never "An error occurred". Name the thing and the next step: *"Cannot submit: the operative note is missing. Ask the OT store to upload it."*
- Never "Are you sure?" — *"This writes off ₹84,000 on case INS-2026-000183. It cannot be undone."*
- Payer-facing language stays formal; internal language stays plain.
- The word "claim" means the object; "case" means the whole lifecycle. Never use them interchangeably in UI copy.

### 5.8 Design system tasks

#### DS-01 · Token layer and theming
Depends P0-01 · Files `frontend/src/app/globals.css` (rewrite), `frontend/src/lib/theme.ts`, `components.json`, `ARCHITECTURE.md` §2.2 (edit — remove `tailwind.config.ts`; Tailwind v4 is CSS-first and there is no config file)
**Build** All tokens from §5.1–5.3 as CSS custom properties, Tailwind v4 CSS-first `@theme`. `next-themes` with light/dark/system, no flash on load. shadcn configured to consume the tokens.
**Accept** Toggling the theme changes every surface with no hard-coded colour left behind. `grep -rE "#[0-9a-fA-F]{6}" frontend/src/components frontend/src/app --include=*.tsx` returns nothing.
**Test** `frontend/e2e/theme.spec.ts` — screenshot both themes, assert the grep gate in CI.

#### DS-02 · Primitives
Depends DS-01 · Files `frontend/src/components/ui/**`
**Build** Button, Input, Select, Checkbox, Radio, Switch, Textarea, Label, Badge, Card, Dialog, Sheet, Popover, Tooltip, Tabs, Toast (sonner), Skeleton, Separator, DropdownMenu, Command. Every one with all states: default, hover, active, focus-visible, disabled, invalid, loading.
**Accept** A Storybook-or-equivalent page renders every primitive in every state, in both themes.
**Test** axe scan of that page, zero criticals.

#### DS-03 · The nine signature components
Depends DS-02 · Files `frontend/src/components/shared/**`
**Build** All nine from §5.5, each with the states in its table.
**Accept** Each renders every documented state. `<Money>` renders `null` as `—`. `<SLAClock>` counts down without re-rendering its parent row.
**Test** Unit tests per component covering every state, plus an `<SLAClock>` test with fake timers asserting the transition into `WARNING` fires an `aria-live` announcement.

#### DS-04 · App shell and navigation
Depends DS-03, P0-11 · Files `frontend/src/components/shell/**`
**Build** Sidebar scoped to the user's roles (only permitted portals appear), facility switcher, universal search (⌘K), notification bell, user menu, theme toggle. Responsive: sidebar collapses below 1024px.
**Accept** A user with only the executive role sees only the Desk portal. Keyboard-only navigation reaches every nav item.
**Test** `frontend/e2e/shell.spec.ts` — per-role navigation visibility.

---

## 6. Phase 1 — modules

The rules engine comes first because six later modules read from it, and the SLA engine comes early because every submission needs a clock from the first day rather than retrofitted after.

**Task numbers group by domain, not by build order.** Follow the `Depends` line, and note the one place where the two diverge: **W1.9 (Billing) must be built before W1.7 (Enhancement) and W1.8 (Discharge)** — enhancement detection reads a live bill (P1-17 → P1-20) and discharge readiness reads a validated one (P1-18 → P1-21). Build sequence:

`W1.1 → W1.2 → W1.3 → W1.4 → W1.5 → W1.6 → W1.9 → W1.7 → W1.8 → W1.10 → W1.11 → W1.12 → W1.13 → W1.14 → W1.15`

| # | Workstream | Tasks |
|---|---|---|
| W1.1 | Rules engine | P1-01 … P1-03 |
| W1.2 | M1 Case registration + import | P1-04 … P1-07 |
| W1.3 | M2 Eligibility | P1-08 … P1-09 |
| W1.4 | ManualAdapter + connectivity | P1-10 … P1-11 |
| W1.5 | M3 Pre-authorisation | P1-12 … P1-14 |
| W1.6 | M4 Approval & liability | P1-15 … P1-16 |
| W1.7 | M5 Enhancement | P1-17 |
| W1.8 | M6 Discharge | P1-18 … P1-19 |
| W1.9 | Billing (M6/M7 input) | P1-20 … P1-22 |
| W1.10 | M7 Claim | P1-23 … P1-24 |
| W1.11 | M8 Queries | P1-25 … P1-26 |
| W1.12 | M11 Payment recording | P1-27 |
| W1.13 | Workflow & notifications | P1-28 … P1-30 |
| W1.14 | Portals | P1-31 … P1-43 |
| W1.15 | Retention & exports | P1-44 |

---

### W1.1 · Rules engine

#### P1-01 · Rule definition language and evaluator
Depends P0-16 · Files `backend/src/modules/rules/**`
**Build** Rules are **data**, versioned and testable — never hardcoded. A small declarative DSL stored in `RuleVersion.definition` as JSON:

```json
{
  "when": { "all": [
    { "fact": "procedure.code", "op": "in", "value": ["JR001", "JR002"] },
    { "fact": "payer.type", "op": "eq", "value": "TPA" }
  ]},
  "require": [
    { "document": "IMPLANT_INVOICE", "severity": "BLOCKING",
      "message": "Implant invoice required for joint replacement" },
    { "document": "OPERATIVE_NOTE", "severity": "BLOCKING" },
    { "document": "INVESTIGATION_REPORT", "severity": "ADVISORY",
      "message": "This payer queries 84% of these without pre-op investigations" }
  ]
}
```

Five rule kinds: `DOCUMENT_REQUIREMENT`, `VALIDATION`, `CLASSIFICATION`, `ROUTING`, `ESCALATION`. Evaluation is **pure** — facts in, results out, no I/O — so it is unit-testable without a database and fast enough to run on every keystroke in the composer.

Resolution order: facility+payer specific → facility → payer → platform default. The most specific match wins.
**Accept** A rule evaluates identically in the composer preview and at submission time. Evaluating 200 rules against one case takes under 20 ms.
**Test** `rules-engine.spec.ts` — every operator, resolution precedence, and a fixture set per rule kind.

#### P1-02 · Rule activation gate
Depends P1-01 · Files `backend/src/modules/rules/application/rule-activation.service.ts`
**Build** A `RuleVersion` carries `fixtures` — test cases it must pass before `activatedAt` may be set. Activating a rule that fails its own fixtures is rejected.
**Accept** A rule with a failing fixture cannot be activated, and the failure names the fixture.
**Test** `rule-activation.spec.ts`.

#### P1-03 · Seed the Phase 1 rule catalogue
Depends P1-02, P0-23 · Files `backend/prisma/seed/rules.ts`
**Build** A starter catalogue: document requirements for the ten most common procedures across the seeded payers; validation rules for bill/approval consistency; classification rules for common non-payables (attendant charges, admission kit, documentation fee); routing rules mapping query categories to departments.

Note in the file that **this catalogue is the highest-value domain artefact in the product** and only a real insurance-desk expert can complete it. The seed is a starting point to be replaced at the pilot site, not a finished asset.
**Accept** Seeded rules evaluate without error against every seeded case.
**Test** `seed-rules.spec.ts`.

---

### W1.2 · M1 Case registration

#### P1-04 · Case registration service
Depends P0-15, P0-16, P1-01 · Files `backend/src/modules/cases/**` (extend)
**Build** Extend the existing `CasesService`. Registration captures patient, policy, admission, clinical and financial groups per Foundation Document M1, plus a **consent record written before the case exists** — DPDP notice-and-purpose is a precondition of processing, not a checkbox afterwards.

Support **multiple concurrent policies** on one case (secondary policy, top-up). The data model allows it; the service must not assume one case, one policy.

Compute the Cashless Everywhere intimation clock at registration: 48h before a planned admission, or within 48h of an emergency admission.
**Accept** Creating a case writes case, consent, case event, audit entry and outbox event in one transaction. Failing any one rolls back all five.
**Test** `cases.service.spec.ts` — the five-write transaction and its rollback.

#### P1-05 · Case numbering
Depends P1-04 · Files `backend/src/modules/cases/infrastructure/numbering.service.ts`
**Build** `INS-YYYY-NNNNNN`, unique **per facility**, gap-free, allocated inside the transaction. Use a per-facility sequence table with `SELECT … FOR UPDATE`, not a `MAX(...)+1` read.

**Capacity:** gap-free stays — with `FOR UPDATE` inside the transaction a rollback rolls the increment back too, so it costs nothing over monotonic-with-gaps, and gaps create "why is INS-2026-000184 missing?" audit questions. The counter row serialises creation per facility at ~1/(transaction duration) ≈ 100–200/s against a real need of ~1/minute — four orders of magnitude of headroom (`BACKEND-SCALING-PLAN.md` §4.6). One rule: `numbering.next()` is the **first** lock acquired, per the §3.8 canonical order — before the case row, before the advisory lock.
**Accept** 100 concurrent registrations in one facility produce 100 distinct sequential numbers with no gaps and no duplicates.
**Test** `numbering.spec.ts` — concurrent allocation.

#### P1-06 · Patient and admission entry (Tier F)
Depends P1-04 · Files `backend/src/modules/cases/api/**`
**Build** Endpoints to create/find a patient by UHID and to record an admission by hand. Deduplicate on `(facilityId, uhid)` — the desk will type the same patient twice on the same day.
**Accept** Registering a case for an existing UHID reuses the patient rather than creating a duplicate.
**Test** `patient-dedupe.spec.ts`.

#### P1-07 · CSV/Excel admission import (Tier D)
Depends P1-06 · Files `backend/src/modules/integrations/his/adapters/file/**`
**Build** Admin uploads a day's admissions export. Pipeline: upload → parse (`xlsx` + `csv-parse`) → **column mapping UI**, because no two HIS exports share a header layout → validate row by row → preview with per-row errors → commit.

Import must be: idempotent on `(facilityId, ipNumber)`; partial — good rows commit, bad rows report; and fully audited, with the source file retained as a `Document` so an import can be explained six weeks later.

**Capacity:** the commit step runs as a **queued job** with progress the UI polls, never inside the HTTP request. A synchronous import holds one pooled connection for its whole parse-validate-commit span (invariant §3.8.1), and commits in batches (~100 rows per transaction) so it neither monopolises the audit chain lock nor emits a thundering burst into the outbox in one transaction.
**Accept** Re-importing the same file creates no duplicates. A file with 3 bad rows out of 200 imports 197 and reports 3 with row numbers and reasons.
**Test** `import.spec.ts` — happy path, re-import, partial failure, malformed file, and a file with a UTF-8 BOM (Excel exports carry one and it silently corrupts the first header).

---

### W1.3 · M2 Eligibility

#### P1-08 · Coverage assessment
Depends P1-04, P1-01 · Files `backend/src/modules/eligibility/**`
**Build** Produce an assessment that supports a decision, not a boolean. Fields per Foundation Document M2: policy status, network status, sum insured, available balance, room entitlement, co-pay, deductible, sub-limits, waiting period, PED flag, and an **expected coverage range** with a confidence level.

**Every field records its source** — `PAYER_API`, `PORTAL`, `POLICY_DOCUMENT`, `POLICY_TEMPLATE`, `MANUAL` — in `Coverage.sourceMap`. An executive acts differently on an API-verified balance than on a number read off a PDF, and the UI must be able to show which it is.

In Phase 1 the sources available are `POLICY_TEMPLATE` and `MANUAL`; the ranking logic ships now so Phase 3 only adds sources.
**Accept** Every returned field carries a source. Expected coverage is a range, never a point estimate, and is labelled an estimate.
**Test** `eligibility.spec.ts` — source ranking, range computation, confidence downgrade when a material field is manual.

#### P1-09 · Room entitlement check at admission
Depends P1-08 · Files `backend/src/modules/eligibility/application/entitlement.service.ts`
**Build** Compare the planned room class against the policy's room entitlement **at registration** and raise a warning if the patient is being admitted above it. Proportionate deduction on the whole bill is one of the largest causes of unexpected patient liability and it is entirely preventable at this moment — discovered at discharge, it is not.
**Accept** Admitting to a ₹9,000 room on a ₹7,500 entitlement raises a warning on the case and a task for the desk before treatment starts.
**Test** `entitlement.spec.ts`.

---

### W1.4 · Connectivity

#### P1-10 · Adapter port and registry
Depends P0-17 · Files `backend/src/modules/integrations/**`
**Build** The `PayerAdapter` interface from ARCHITECTURE.md §12.1 and a registry that selects by `integration_channel.priority`. The core asks "submit pre-auth for case X to payer Y" and never learns the channel.
**Accept** Adding an adapter requires no change above the integration layer. The boundary lint rule proves it.
**Test** `adapter-registry.spec.ts` — selection by priority, fallback when a channel is `DOWN`.

#### P1-11 · ManualAdapter
Depends P1-10 · Files `backend/src/modules/integrations/adapters/manual/**`
**Build** Priority 99, always available, always succeeds. The executive submits through the payer's own portal or email, then records here: what was sent, when, through which channel, by whom, with an optional acknowledgement reference and screenshot.

**Build this first, not last.** It is what makes a pilot possible before a single integration exists — the case, the clock and the audit trail stay complete with no payer cooperation whatsoever.
**Accept** A manually recorded submission starts the SLA clock, writes the evidentiary timestamp, and appears on the timeline identically to an API submission.
**Test** `manual-adapter.spec.ts`.

---

### W1.5 · M3 Pre-authorisation

#### P1-12 · Pre-auth assembly
Depends P1-08, P1-11, P1-01 · Files `backend/src/modules/preauth/**`
**Build** Assemble from the case — patient, admission, diagnosis, procedure, doctor, estimate, documents — so the executive reviews a pre-filled package rather than composing one. Any field the executive has to retype is a defect to be logged against this task.
**Accept** A pre-auth for a seeded case pre-fills every field available from the case, with only the clinical narrative left to write.
**Test** `preauth-assembly.spec.ts` — assert zero manually-entered fields for a fully-populated seeded case.

#### P1-13 · Completeness check
Depends P1-12, P1-01 · Files `backend/src/modules/preauth/application/completeness.service.ts`
**Build** Requirements are rules, varying by payer, procedure, admission type and amount. **BLOCKING** failures prevent submission and state exactly what is missing. **ADVISORY** warnings inform and are overridable, with the override recorded — who, when, why.

Server-side enforcement is the control; the disabled button is a courtesy.
**Accept** Submitting via a direct API call with a blocking item missing returns 409 `PREAUTH_INCOMPLETE` listing the missing items. An advisory override is recorded in the audit log.
**Test** `completeness.spec.ts` — blocking, advisory, override recording, and the direct-API bypass attempt.

#### P1-14 · Submission and clocking
Depends P1-13, P0-18 · Files `backend/src/modules/preauth/application/submit.service.ts`
**Build** Hand the validated package to the connectivity layer, record the submission timestamp **to the millisecond immutably**, and start the SLA clock: deadline +60 min (IRDAI), warn +45, escalate +55. Thresholds sit **inside** the deadline, never at it — that is the difference between preventing a breach and reporting one, and the database CHECK constraint enforces it.
**Accept** Submission starts exactly one clock. The recorded timestamp appears unaltered in the audit trail and the case timeline.
**Test** `preauth-submit.spec.ts` + an integration test asserting the three delayed jobs exist with deterministic ids.

---

### W1.6 · M4 Approval and liability

#### P1-15 · Variance attribution
Depends P1-14 · Files `backend/src/modules/preauth/application/variance.service.ts`
**Build** When approved ≠ requested, attribute the difference line by line — non-payables, co-pay, deductible, room differential, sub-limit, excluded items — each with the rule and evidence that produced it and a `challengeable` flag.

Where the system cannot attribute the full difference it **says so explicitly** rather than distributing the remainder. An unexplained residual is itself a finding and routes to the manager's exception register.
**Accept** A ₹50,000 variance decomposes into attributed components plus, if any, a named unattributed residual. The residual creates an exception-register entry.
**Test** `variance.spec.ts` — full attribution, partial attribution, zero variance.

#### P1-16 · Patient liability
Depends P1-15 · Files `backend/src/modules/cases/application/liability.service.ts`
**Build** Compute total patient liability with a plain-language breakdown. **Always labelled an estimate, always carrying the basis on which it was computed.** Any figure shown to a patient will be treated by that patient as a commitment; this is legal and reputational exposure, not a UX preference.
**Accept** Liability is stored with `isEstimate: true` and a breakdown array. Communicating it to the patient sets `communicatedAt` and writes an audit entry.
**Test** `liability.spec.ts`.

---

### W1.7 · M5 Enhancement

#### P1-17 · Automatic gap detection
Depends P1-15, P1-20 · Files `backend/src/modules/enhancement/**`
**Build** A job comparing approved amount against projected final amount from live billing, firing when the gap exceeds a configured threshold or when length of stay exceeds the authorised period. It drafts the enhancement — justification, additional procedures, revised estimate, running bill, updated LOS — and creates a task.

**This is deliberately not a manual module.** Enhancements raised late are the most common cause of a discharge held for hours, because the gap is discovered at discharge rather than when the treatment changed.
**Accept** Adding bill items that push projection ₹1,10,000 above approval creates a drafted enhancement within one job cycle, and a task with the value attached.
**Test** `enhancement-detection.spec.ts` — threshold crossing, LOS overrun, no duplicate draft on repeated evaluation.

---

### W1.8 · M6 Discharge

#### P1-18 · Discharge readiness
Depends P1-01, P1-21 · Files `backend/src/modules/discharge/**`
**Build** Readiness computed from rules, not a static list. Blocking items generate a **task assigned to the owning department** — the OT store, the ward, billing — not a message to the insurance desk asking them to chase it. That distinction is the entire point.
**Accept** A case missing an implant invoice shows `CANNOT SUBMIT — 1 blocking item`, and the OT store has a task with the case, the item and a deadline.
**Test** `discharge-readiness.spec.ts` — blocking gate, task routing, gate clearing when the document arrives.

#### P1-19 · Discharge authorisation request
Depends P1-18, P0-18 · Files `backend/src/modules/discharge/application/submit.service.ts`
**Build** Submission gated on zero blocking items. Records the evidentiary timestamp — **this is what starts the insurer's three-hour obligation under the IRDAI Master Circular, and it is the hospital's evidence if the delay is later disputed.** Starts the 3h clock: warn +2h, escalate +2h40m.
**Accept** Submission is impossible with a blocking item, by API as well as by UI. The timestamp is immutable and exportable.
**Test** `discharge-submit.spec.ts`.

---

### W1.9 · Billing

#### P1-20 · Bill and item entry
Depends P1-04 · Files `backend/src/modules/billing/**` (new module), `backend/eslint.config.js` (edit), `ARCHITECTURE.md` §2.1 and §3.2 (edit)
**Build** `billing` is a **twenty-first module** — the architecture's original twenty already has `enhancement` consuming `bill.updated` and `discharge` consuming `bill.finalised` with nothing emitting them, so this fills a genuine hole rather than inventing scope. Register it everywhere the other twenty are registered: the `src/modules/` tree in `ARCHITECTURE.md` §2.1, the module table in §3.2 (retitle to twenty-one, and add the `bill.*` emitter row), and the `boundaries/elements` list in `eslint.config.js` — a module absent from that list is silently outside the boundary enforcement every other module is held to.

Interim and final bills with line items. Items may be entered by hand or imported from the same CSV pipeline as admissions. Running total feeds enhancement detection (P1-17).
**Accept** A bill's net is the sum of its items less discount, enforced by the service and asserted by a constraint.
**Test** `bill.spec.ts`.

#### P1-21 · Item classification and tariff validation
Depends P1-20, P1-01 · Files `backend/src/modules/billing/application/validation.service.ts`
**Build** Classify every item `PAYABLE` / `NON_PAYABLE` / `PATIENT_BORNE` against the payer's non-payable list, and validate rates against the contracted tariff and applicable package. Detect: rates outside contract, package components billed separately, package breaches.

**Every classification shows the rule and source that produced it.** A deduction the hospital cannot explain is a deduction it cannot challenge.
**Accept** An item billed at ₹1,200 against a contracted ₹950 is flagged with the tariff row that proves it. A package component billed separately is flagged with the package that includes it.
**Test** `bill-validation.spec.ts` — tariff breach, package conflict, non-payable match by code and by trigram pattern.

#### P1-22 · Implant and high-value register
Depends P1-20, P0-19 · Files `backend/src/modules/billing/application/implant.service.ts`
**Build** Enforce invoice, sticker, batch and serial capture **at the point of use**, not at discharge when the sticker is already lost. An implant billed without its documentation creates a blocking item on the case immediately.
**Accept** Adding an implant line item with no invoice creates a blocking readiness item on the same day.
**Test** `implant.spec.ts`.

---

### W1.10 · M7 Claim

#### P1-23 · Claim assembly
Depends P1-19, P1-21 · Files `backend/src/modules/claims/**`
**Build** Assemble from the case — admission, pre-auth and responses, all enhancements, clinical records, validated final bill, discharge summary, investigations, implant documents. **The claim is assembled, never rebuilt.** Everything it needs already exists.
**Accept** Claim assembly for a completed seeded case requires zero manual data entry.
**Test** `claim-assembly.spec.ts`.

#### P1-24 · Claim QC and submission
Depends P1-23, P1-01 · Files `backend/src/modules/claims/application/qc.service.ts`
**Build** Rule-based pre-submission checks across completeness, internal consistency (does the bill match the approvals; does the discharge summary match the procedure claimed), payer format compliance and tariff conformance. Failures block; warnings show the historical query rate for submitting despite them, and an override is recorded with who, when and why.
**Accept** QC returns `{ checks, passed, warnings, failures }`. A failure blocks submission server-side. An override is auditable.
**Test** `claim-qc.spec.ts` — each check class, plus override recording.

---

### W1.11 · M8 Queries

#### P1-25 · Query capture and routing
Depends P1-14, P0-18, P1-01 · Files `backend/src/modules/queries/**`
**Build** A query is not an email. It is a tracked object with an ask, a category, an owner, a deadline and a response. Categories: document request, clinical justification, billing clarification, policy/eligibility, coding challenge.

Routing by category: document requests go to the department holding the document; clinical questions to a medical officer; billing questions to billing. **The insurance desk supervises; it does not have to answer everything itself.**
**Accept** A document-request query lands as a task on the owning department with a clock, without the desk touching it.
**Test** `query-routing.spec.ts` — one case per category.

#### P1-26 · Query response and closure
Depends P1-25 · Files `backend/src/modules/queries/application/response.service.ts`
**Build** Compose a response with attachments. Clinically material responses require a named clinician's signature before `sentAt` may be set — enforced in the service, not just the UI. **A query closes on payer acknowledgement, not on the hospital hitting send.**
**Accept** A clinical response cannot be sent without `signedById`. Sending sets `RESPONDED`, not `CLOSED`; acknowledgement sets `CLOSED`.
**Test** `query-response.spec.ts` — the signature gate and the two-step closure.

---

### W1.12 · Payments (recording only)

#### P1-27 · Payment recording
Depends P1-24 · Files `backend/src/modules/payments/**`
**Build** Record settlement advice and bank credits against claims, manually. **No matching engine, no three-way match, no short-payment detection** — those are Phase 3. What ships now is the data capture so Phase 3 has history to reconcile against.
**Accept** A payment can be recorded against a claim and appears on the case timeline and in the case's `receivedAmount`.
**Test** `payment-record.spec.ts`.

---

### W1.13 · Workflow and notifications

#### P1-28 · Task engine, work queue, workload and exception register
Depends P0-16 · Files `backend/src/modules/workflow/**`, `backend/prisma/schema.prisma` (edit), `ARCHITECTURE.md` §4.2 (edit)
**Build** Three endpoints, one module.

1. **Task engine and work queue.** Tasks created from events, with kind, owner or department, priority, `amountAtStake` and deadline. `GET /v1/workflow/my-queue` returns groups **ranked server-side** by deadline proximity × amount at stake — the client must not compute this, or two portals will rank differently and no one will be able to say which is right.
2. **Workload.** `GET /v1/workflow/workload` returns per-assignee open cases, ageing buckets and breach rate, scoped to the caller's facility and gated on a manager permission. P1-42's workload screen has no other source.
3. **Exception register.** A new `ExceptionEntry` model — `facilityId`, `caseId?`, `kind` (`INTEGRATION_FAILURE` | `UNATTRIBUTED_VARIANCE` | `AMBIGUOUS_IMPORT` | `RULE_CONFLICT` | `UNMATCHED_PAYMENT`), `detail` JSON, `raisedAt`, `resolvedAt`, `resolvedById`, `resolutionNote`. Add it to the Prisma schema and to `ARCHITECTURE.md` §4.2's platform domain. **P0-17 and P1-15 both already route to "the manager's exception register"; without this task it does not exist**, and both those references dangle.

**Accept** `my-queue` ranking matches between Desk and Manager. An unattributed variance from P1-15 appears in the exception register within one job cycle. The workload endpoint refuses a caller without the manager permission.
**Test** `work-queue.spec.ts` — ranking, grouping, per-role scoping; `exception-register.spec.ts` — one entry per `kind`, and resolution; `workload.spec.ts` — permission gate.

#### P1-29 · Escalation ladders
Depends P0-18, P1-28 · Files `backend/src/modules/sla/application/escalation.service.ts`
**Build** Configurable ladders per payer and severity, per Foundation Document M13. Each escalation records the level, the target, the time raised, and the action taken — including a manual note when someone phones the payer, because that call is evidence.
**Accept** A breaching pre-auth escalates desk → manager → payer contact on schedule, and each step is recorded.
**Test** `escalation.spec.ts` with fake timers.

#### P1-30 · Notifications
Depends P1-28 · Files `backend/src/modules/notifications/**`
**Build** In-app and email (mailpit locally). Per-role, per-event subscription. Every send writes a `NotificationDelivery` row — a notification nobody can prove was sent is not a notification.
**Accept** An SLA warning notifies the case owner in-app and by email, and both deliveries are logged.
**Test** `notifications.spec.ts`.

---

### W1.15 · Retention and exports

#### P1-44 · Retention, purge and user-triggered exports
Depends P0-19, P0-29, P1-28 · Files `backend/src/modules/documents/infrastructure/retention.processor.ts` (new), `backend/src/modules/audit/application/export.service.ts` (new), `backend/src/infrastructure/queue/queues.ts` (edit)
**Build** The capacity review's workload taxonomy found three classes of work with no home in the twenty-one modules (`BACKEND-SCALING-PLAN.md` §2: W9, W11). This task gives them one:
1. **Object retention** (owner: `documents`) — a daily job consuming `Document.purgeAfter` / `retentionClass`, which the schema carries and nothing reads today. Applies S3 lifecycle transitions and, where a class permits, deletion — every purge writes an audit entry naming the retention rule that authorised it. DPDP erasure requests route through the same path with an explicit human approval, never automatically.
2. **Audit archival** (owner: `audit`) — the policy half of P0-29's mechanics: which partitions archive when, per data class, aligned to medical-record and IRDAI retention rules. A written table, not tribal knowledge.
3. **User-triggered exports** — an `exports` job kind (on the `reports` queue): timeline-to-PDF (§5.5 CaseTimeline), audit search export (P1-37), case-list export. Job produces a file in S3, notifies the requester, download goes through the audited presigned path like any document. Anything over 10 s becomes a background job per §5.6 — this is where those jobs live.
**Accept** A document past its purge date is transitioned per its class, with an audit entry naming the rule. An audit export lands as a notification with a working, audited download link. No export path streams from a request handler.
**Test** `retention.spec.ts` — purge with audit entry, DPDP path requires approval; `exports.spec.ts` — job produces file, notification carries the link, download is audited.

---

## 7. Phase 1 — portals and screens

Four portals. Build P7 first — without payers, contracts and rules configured, nothing else has data to work with.

### 7.1 P7 · Group Administration Console

The configuration surface. A hospital group that cannot configure payers, contracts, rules and roles itself stays permanently dependent on us, and that does not scale.

#### P1-31 · Admin shell and organisation structure
Depends DS-04 · Files `frontend/src/app/(admin)/**`
**Screens** Group → hospital → facility → department tree with inherited settings. Create, edit, deactivate. Never delete — deactivate, so history stays intact.
**Accept** Creating a facility makes it selectable in the facility switcher for users scoped to its hospital, without a reload.
**Test** `frontend/e2e/admin-org.spec.ts` + axe scan.

#### P1-32 · Users, roles and scopes
Depends P1-31, P0-10 · Files `frontend/src/app/(admin)/admin/users/**`
**Screens** User list with role chips and facility scope. Role assignment scoped to group / hospital / facility / department — exactly one level, enforced by the CHECK constraint. A permission-matrix view showing what each role can do, generated from the seeded permissions rather than hand-maintained.
**Accept** Granting a role takes effect on the user's next request (60s cache TTL, invalidated on write). Every grant writes an audit entry naming the authoriser.
**Test** `frontend/e2e/admin-users.spec.ts` — grant, revoke, scope-level enforcement + axe scan.

#### P1-33 · Payer master
Depends P1-31 · Files `frontend/src/app/(admin)/admin/payers/**`
**Screens** Insurers, TPAs, schemes, corporates. Per payer: channel configuration, escalation contacts and ladder, TAT commitments, NHCX participant code (unused until Phase 3, captured now).
**Accept** A new TPA with a manual channel can immediately receive a submission via `ManualAdapter`.
**Test** `frontend/e2e/admin-payers.spec.ts` + axe scan.

#### P1-34 · Contracts, tariffs and packages
Depends P1-33 · Files `frontend/src/app/(admin)/admin/contracts/**`
**Screens** Contract per payer per facility, versioned with effective dates. Tariff and package tables with **CSV import** — no one is hand-typing 4,000 tariff rows, and the first hospital will hand you a spreadsheet. Non-payable list with code and free-text pattern entries. A "what changed" diff between contract versions.

**Capacity:** the tariff import goes through the same job pipeline as P1-07 — 4,000 rows inside one HTTP request is 4,000 rows holding a pooled connection, and if each row emits an outbox event the burst is the drainer's worst case (see P0-16's batch sizing, which exists partly for this). The 30 s budget is end-to-end job time with progress shown, not response time.
**Accept** Importing a 4,000-row tariff CSV completes under 30s with a per-row error report. Bill validation immediately uses the new rates.
**Test** `frontend/e2e/admin-contracts.spec.ts` + `backend/test/integration/tariff-import.spec.ts` (4,000 rows, timing assertion) + axe scan.

#### P1-35 · Rule studio
Depends P1-31, P1-02 · Files `frontend/src/app/(admin)/admin/rules/**`
**Screens** Rule list by kind and scope. A visual editor over the P1-01 DSL — condition builder plus requirement list, not raw JSON. **A test panel** where an admin picks a real case and sees the rule evaluate against it before activating. Version history with rollback.
**Accept** An admin authors a document-requirement rule, tests it against a live case, activates it, and the next pre-auth composer reflects it — with no deployment.
**Test** `frontend/e2e/rule-studio.spec.ts` — author, test against a seeded case, activate, verify it appears in the composer + axe scan.

#### P1-36 · Import console and integration health
Depends P1-07, P1-34 · Files `frontend/src/app/(admin)/admin/import/**`
**Screens** Upload → column mapping (persisted per hospital, because their export format does not change) → validation preview with per-row errors → commit → history with the source file retained. Integration health: channel status per payer, error queue with replay.
**Accept** A second import of the same format skips mapping. A failed row can be corrected and re-imported without duplicating the good rows.
**Test** `frontend/e2e/admin-import.spec.ts` — mapping persistence, partial failure, correction re-import + axe scan.

#### P1-37 · Audit search
Depends P1-31, P0-13, P0-20 · Files `frontend/src/app/(admin)/admin/audit/**`
**Screens** Query by case, actor, action, resource, date range. Exportable. Chain-verification status per facility.

**Capacity:** export runs as a background job (P1-44's `exports` kind), delivered as a notification with an audited download link — a 10,000-entry export streamed inline holds a pooled connection for its duration (invariant §3.8.1). The search screens themselves stay synchronous.
**Accept** "Who changed the claim amount on INS-2026-000183?" is answerable in under 10 seconds, by an admin, without an engineer.
**Test** `frontend/e2e/audit-search.spec.ts` — the question above, answered against seeded data + axe scan.

---

### 7.2 P1 · Insurance Desk Console

The primary operating surface. If an executive spends seven hours a day inside software, this is that software.

#### P1-38 · Work queue (landing screen)
Depends DS-03, P1-28 · Files `frontend/src/app/(desk)/desk/page.tsx` (rewrite)
**Build** Replace the mock-data fallback (§2.4) with real data and a real empty state. Groups per §5.5 `<WorkQueue>`: **Breaching now** / **Today** / **Follow up**, each with count, rupee total and earliest deadline. Group headers filter the case list.
**Accept** Ranking matches the server's; no client-side sorting. On a 1366×768 screen every group is visible without scrolling. An executive with nothing due sees a stated achievement, not a blank panel.
**Test** `frontend/e2e/work-queue.spec.ts` — ranking order, group filter navigation, empty state.

#### P1-39 · Case list and case workspace shell
Depends P1-38 · Files `frontend/src/app/(desk)/desk/cases/**`
**Build** Case list with saved views (ward, payer, state, doctor, value), keyset pagination, column visibility persisted per user.

The workspace is the single most important screen in the product. Three regions:
- **Left rail** — case facts, coverage assessment with per-field source labels, patient liability.
- **Centre** — the current stage and its action. The user never leaves this screen to complete a stage.
- **Right rail** — timeline and documents.

**Accept** Every stage is completable without navigating away from the workspace. Deep-linking to `/desk/cases/:id/preauth` opens the workspace with that stage active.
**Test** `frontend/e2e/case-workspace.spec.ts`.

#### P1-40 · Stage panels — eligibility, pre-auth, enhancement, discharge, claim
Depends P1-39, P1-08, P1-13, P1-17, P1-18, P1-23 · Files `frontend/src/features/{eligibility,preauth,enhancement,discharge,claims}/**`, `frontend/src/app/(desk)/desk/cases/[caseId]/**`
**Build**
- **Eligibility** — the coverage assessment panel from Foundation Document M2, with a source chip per field and an explicit confidence level. Room-entitlement warning surfaced prominently at admission, not at discharge.
- **Pre-auth composer** — pre-filled from the case; `<DocumentChecklist>` for completeness; blocking items disable submit and say why; advisory warnings show the historical query rate; drafts autosave every 10s.
- **Enhancement** — the detected gap with the drafted justification, editable.
- **Discharge** — `<DocumentChecklist>` with blocking items showing the owning department and a notify button.
- **Claim** — QC result panel with pass/warn/fail per check; overriding a warning requires a typed reason.

**Accept** Composing a pre-auth for a fully-populated seeded case requires typing only the clinical narrative. A blocking item cannot be bypassed from the UI or by direct API call.
**Test** `frontend/e2e/preauth.spec.ts`, `discharge.spec.ts`.

#### P1-41 · Query workspace, documents and timeline
Depends P1-39, P1-25, P0-19, P0-15 · Files `frontend/src/features/{queries,documents,timeline}/**`, `frontend/src/app/(desk)/desk/cases/[caseId]/{queries,documents,timeline}/**`
**Build** Query list with ask, owner, deadline `<SLAClock>` and response composer; clinical responses show the signature requirement before send. Document vault with type, version, extraction status, uploader, and audited viewing. `<CaseTimeline>` grouped by day with rupee deltas, exportable to PDF.
**Accept** Answering a query from the workspace closes the loop without leaving it. Viewing a clinical document writes an audit entry visible in P7 audit search within seconds.
**Test** `frontend/e2e/query-workspace.spec.ts` — compose, sign, send, acknowledge; document view producing an audit entry + axe scan.

---

### 7.3 P2 · Insurance Manager Console

Supervision, not data entry. The manager's job is that nothing breaches and nothing is unowned.

#### P1-42 · Manager console
Depends P1-38, P1-28, P1-29 · Files `frontend/src/app/(manager)/**`
**Screens**
- **SLA board** — every clock in the facility grouped healthy / warning / escalated / breached, with money and owner. The default view of this role.
- **Escalation console** — ladders, escalation contact, last action, and a one-click record of a call or message made.
- **Workload** — cases, ageing and breach rate per executive, from `GET /v1/workflow/workload` (P1-28). Framed for rebalancing, not for punishment; the copy matters here.
- **Exception register** — everything the system could not resolve: failed integrations, unattributed variances, ambiguous imports, rule conflicts. Backed by `ExceptionEntry` (P1-28).

Submission approval (the four-eyes gate) is **deferred to Phase 2** — see §1.3. It needs a `SubmissionState` value, a release step in P1-14 and a maker-checker model that does not exist yet, and a manager-only button with no server-side gate behind it would violate this document's own rule that a disabled control is a courtesy, not a control.

**Accept** A breach appears on the SLA board within 30 seconds of occurring. The exception register is empty on a clean seeded environment — anything in it is a real problem.
**Test** `frontend/e2e/sla-board.spec.ts` — the seeded clock that breaches two minutes after seed must appear in the breached group.

---

### 7.4 P4 · Billing Console

Where the claim is made winnable or unwinnable. Most deductions are decided here, days before anyone submits anything.

#### P1-43 · Billing console
Depends DS-04, P1-21, P1-22 · Files `frontend/src/app/(billing)/**`
**Screens**
- **Bill editor** — line items with live classification; each classification shows the rule and source that produced it.
- **Validation panel** — tariff breaches, package conflicts and predicted deductions, before finalisation.
- **Implant register** — invoice, sticker, batch and serial capture at the point of use.
- **Bill-to-claim preview** — what the payer will see, with predicted deductions flagged.

**Accept** Finalising a bill with an unclassified item is blocked. An item priced outside the contracted tariff shows the tariff row that proves it.
**Test** `frontend/e2e/billing.spec.ts` — tariff breach and package conflict surfaced before finalisation.

---

## 8. Security checklist for Phase 0 and 1

Verify at the end of Phase 0, and again before the pilot goes live.

**Identity and access**
- [ ] No code path reads identity, role or facility from a request header — enforced by lint rule (P0-08)
- [ ] Application connects as a role without `BYPASSRLS`; asserted at boot (P0-21)
- [ ] `ENABLE` **and** `FORCE ROW LEVEL SECURITY` on every tenant table; generator has no gaps (P0-04)
- [ ] All seven RLS tests green as `insurance_os_app`, blocking in CI (P0-26)
- [ ] Permission checked at the API boundary **and** RLS at the data layer, on every route
- [ ] `PERMISSION_DENIED` never echoes the permissions the user does hold
- [ ] Tokens never reach client-side JavaScript; verified by inspecting `document.cookie` (P0-11)

**Data**
- [ ] TLS everywhere including service-to-service
- [ ] Documents served only via short-lived presigned URLs, after an authorisation check, with an audit entry (P0-19)
- [ ] Nothing leaves the quarantine bucket before ClamAV clears it
- [ ] No PHI in logs, traces, metric labels or error messages — asserted by a redaction test (P0-21)
- [ ] Backups encrypted; restore rehearsed once, not assumed

**Audit**
- [ ] Every view, change, submission, approval and export recorded
- [ ] `audit_log` and `case_event` reject `UPDATE`, `DELETE` **and** `TRUNCATE` (P0-12)
- [ ] Hash chain verified nightly, alert on first mismatch (P0-14)
- [ ] Audit search usable by an admin without an engineer (P1-37)

**DPDP** — obligations commence May 2027; design now, verify then
- [ ] Consent captured at case registration with purpose, notice version and capture method (P1-04)
- [ ] Standalone, itemised consent notice — not buried in terms
- [ ] Withdrawal path as easy to reach as the original grant
- [ ] Purpose tagging at field and document level
- [ ] Access logs retained ≥ 1 year (Rule 6)
- [ ] Data residency: primary and backups in the India region

**Supply chain**
- [ ] Dependency scanning and SBOM per image in CI (P0-28)
- [ ] No secret in source control; secret store injected at runtime

---

## 9. Scalability decisions taken now

Not premature optimisation — these are the choices that are cheap now and a rewrite later.

| Decision | Made in | Why now |
|---|---|---|
| Multi-tenant RLS from the first table | P0-04 | Retrofitting tenancy onto 20 modules is a rewrite. Adding it now is a day. |
| Keyset pagination on every list | P1-39 | `OFFSET` degrades badly past a few thousand rows, and case and audit lists are the two that grow without limit. |
| Transactional outbox rather than direct enqueue | P0-16 | The alternative loses events on crash, and you discover it in production. |
| Event-sourced case history | P0-15 | Timeline, audit and future analytics all fall out of one mechanism instead of three. |
| Search behind an interface, Postgres implementation | P0-20 | OpenSearch drops in later without touching callers. |
| Ranking computed server-side | P1-28 | Two portals ranking differently is a support nightmare, and the client cannot see other users' load. |
| Rules as versioned data | P1-01 | A hardcoded document requirement means a deployment per payer per procedure. There are thousands. |
| Modular monolith with lint-enforced boundaries | P0-28 | Keeps the option to extract a service without paying distributed-systems cost on day one. |
| Indexes on `(facilityId, state)`, `(facilityId, openedAt)`, `(facilityId, assigneeId, state, dueAt)` | schema | These are the queries every screen makes. Adding them after the table is large means `CREATE INDEX CONCURRENTLY` under load. |
| Money as `Decimal(14,2)` from the first migration | schema | Changing a money column type on a populated financial table is a migration nobody wants to write. |
| Documents uploaded direct-to-S3, never proxied | P0-19 | The API never becomes the bottleneck for a ward uploading a 40 MB scan. |
| `AsyncLocalStorage` for request context | P0-07 | Avoids threading context through every signature, which is the change nobody makes later. |

**Capacity target for Phase 1** — one facility, 150 concurrent users, 60,000 cases/year, case workspace under 2s at p95. Do not build for more until a real load test says otherwise.

---

## 10. Testing

### 10.1 What runs where

| Level | Tool | Scope | Gate |
|---|---|---|---|
| Unit | Vitest/Jest | `domain/` — state machines, rules, calculators. No I/O | every commit |
| Integration | + testcontainers | Services against real Postgres and Redis | every commit |
| **RLS** | + testcontainers | Tenant isolation as `insurance_os_app` | **blocking** |
| Contract | OpenAPI diff | Backend and frontend agree | every commit |
| A11y | axe-core in Playwright | Every screen, zero criticals | blocking |
| E2E | Playwright | The five paths below | every PR |

Deferred to Phase 2: k6 load, adapter fixture tests, AI evals.

### 10.2 The five E2E paths

These five **are the product**. If they pass, the system does its job.

**E2E-1 · Happy path, admission to approval**
Register a case for a seeded patient → verify eligibility (source labels present, expected coverage a range) → compose a pre-auth (only the narrative typed) → submit via `ManualAdapter` → SLA clock starts at 60 min with warn at 45 → record an approval → case reaches `PREAUTH_APPROVED` → timeline shows all five events → audit trail complete.

**E2E-2 · Under-approval and liability**
Request ₹3,25,000, approve ₹2,75,000 → variance decomposes into non-payables, co-pay, room differential and excluded items, each with its rule → challengeable items flagged → patient liability computed, labelled an estimate, with a plain-language breakdown → communicating it writes an audit entry.

**E2E-3 · Discharge blocked on a missing implant invoice**
Bill an implant with no invoice → a blocking readiness item appears the same day → discharge submission is refused, by UI **and** by direct API call → the OT store has a task → uploading the invoice clears the block → submission records the evidentiary timestamp that starts the insurer's three-hour clock.

**E2E-4 · Query routed, answered, closed**
Payer raises a document request → routed to the owning department with a clock, not to the desk → the department uploads → the desk reviews and sends → state becomes `RESPONDED`, **not** `CLOSED` → payer acknowledgement sets `CLOSED` → the whole exchange is on the timeline.

**E2E-5 · SLA breach and escalation**
Submit a pre-auth → clock starts → advance time past `warnAt`: warning fires, notification delivered, `NotificationDelivery` row written → past `escalateAt`: escalation raised to the manager, appears on the SLA board → past `deadlineAt`: breach recorded, appears in the breached group within 30s → recording a payer response stops all three delayed jobs by their deterministic ids.

### 10.3 Test data rules

Synthetic only, generated by factories in `backend/test/factories/`. Never a copy of production. Never a real patient name, UHID or policy number in a fixture — **including in a commented-out line.**

---

## 11. Task index

| Phase 0 | | | |
|---|---|---|---|
| P0-00 ABDM compliance track | P0-01 Dependency baseline | P0-02 Local stack | P0-03 Database roles |
| P0-04 RLS generator | P0-05 Contracts package | P0-06 Typed config | P0-07 Context middleware |
| **P0-08 OIDC AuthGuard** 🔴 | P0-09 Permission guards | P0-10 Role seed | P0-11 Next.js auth bridge |
| P0-12 Append-only | P0-13 Audit chain | P0-14 Chain verify | P0-15 Case events |
| P0-16 Outbox + drainer | P0-17 Queue topology | P0-18 SLA primitives | P0-19 Documents |
| P0-20 Search | P0-21 Telemetry + role assert | P0-22 OpenAPI | P0-23 Demo tenant |
| P0-24 Error taxonomy | P0-25 Test harness | **P0-26 RLS suite** 🔴 | P0-27 Playwright |
| P0-28 CI | P0-29 Partitions & archival | | |

| Design system | | | |
|---|---|---|---|
| DS-01 Tokens | DS-02 Primitives | DS-03 Signature components | DS-04 App shell |

| Phase 1 | | | |
|---|---|---|---|
| P1-01 Rules DSL | P1-02 Rule activation | P1-03 Rule catalogue | P1-04 Case registration |
| P1-05 Numbering | P1-06 Patient entry | P1-07 CSV import | P1-08 Eligibility |
| P1-09 Room entitlement | P1-10 Adapter port | P1-11 ManualAdapter | P1-12 Pre-auth assembly |
| P1-13 Completeness | P1-14 Submit + clock | P1-15 Variance | P1-16 Liability |
| P1-17 Enhancement | P1-18 Discharge readiness | P1-19 Discharge submit | P1-20 Bills |
| P1-21 Classification | P1-22 Implant register | P1-23 Claim assembly | P1-24 Claim QC |
| P1-25 Query routing | P1-26 Query response | P1-27 Payment record | P1-28 Workflow, workload, exceptions |
| P1-29 Escalation | P1-30 Notifications | P1-31 Admin shell | P1-32 Users & roles |
| P1-33 Payer master | P1-34 Contracts | P1-35 Rule studio | P1-36 Import console |
| P1-37 Audit search | P1-38 Work queue UI | P1-39 Case workspace | P1-40 Stage panels |
| P1-41 Queries & docs UI | P1-42 Manager console | P1-43 Billing console | P1-44 Retention & exports |

**78 tasks** — 30 in Phase 0, 4 design system, 44 in Phase 1. The longest chain in the declared dependency graph is 15 tasks:

`P0-01 → P0-02 → P0-03 → P0-12 → P0-13 → P0-16 → P1-01 → P1-04 → P1-20 → P1-21 → P1-18 → P1-19 → P1-23 → P1-24 → P1-27`

Everything else has slack. Staff that chain first.

---

## 12. Exit gates

Neither phase is finished because its tasks are ticked. It is finished when its gate is demonstrable.

### Phase 0

- [ ] Login through Keycloak works; no token in client-side JavaScript
- [ ] A forged facility header cannot cross a tenant boundary
- [ ] All seven RLS tests green as the app role, blocking in CI
- [ ] A case moves through every state; every action is in an immutable hash-chained audit trail
- [ ] `audit_log` survives an attempted `UPDATE`, `DELETE` and `TRUNCATE`
- [ ] Two concurrent outbox drainers publish each event exactly once
- [ ] A document is scanned, hashed, versioned and served only through an audited path
- [ ] `make reset` rebuilds everything from nothing and the seed produces a populated demo hospital
- [ ] CI runs lint, typecheck, unit, integration and RLS on every commit
- [ ] The app refuses to boot with a `BYPASSRLS` database role

### Phase 1

- [ ] All five E2E paths pass
- [ ] An insurance executive completes a full case lifecycle without opening a payer portal, an email client or a spreadsheet — except where `ManualAdapter` records that they did
- [ ] Every screen scores zero axe criticals in both themes
- [ ] Composing a pre-auth for a fully-populated case requires typing only the clinical narrative
- [ ] An admin authors, tests and activates a document rule with no deployment
- [ ] No blocking submission gate can be bypassed by direct API call
- [ ] **The real gate:** a pilot hospital runs its insurance desk on this for a full calendar month with no parallel spreadsheet and no shadow process

That last one is the only gate that matters. If the pilot site is still keeping its own tracker, the product is not finished, whatever the task list says.

---

*Companions: `ARCHITECTURE.md` (system architecture of record) · Foundation Document v1.0 (product, portals, modules, regulatory context, phases). References of the form "Foundation Document M6" point at that document's module numbering; "§n" points within this one; "ARCHITECTURE.md §n" points at the architecture document.*
