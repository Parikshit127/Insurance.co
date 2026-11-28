# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Hospital Insurance Operating System — a modular-monolith NestJS API + Next.js frontend + Python AI service for hospitals to run cashless/reimbursement insurance cases end-to-end (eligibility → pre-auth → discharge → claim → payment → reconciliation) across 9 role-based portals.

**Status: early scaffold, not a working system yet.** `backend/src/modules/cases/` is the only module built out across all four layers (see below); the other 19 modules are stub folders with a single `.module.ts`. Read `PHASE-0-1-BUILD.md` §2 before assuming anything works — in particular:

- **`AuthGuard` is currently a complete auth bypass.** It builds `RequestContext` from request headers (`x-facility-id`, `x-role`, `x-user-id`) with no validation and grants `permissions: new Set(['*'])`. Anyone can set `x-facility-id` to any value.
- **Postgres RLS is not enforced.** `docker-compose.yml` starts Postgres with `POSTGRES_USER: insurance_os_app`, which makes that role the cluster bootstrap superuser — superusers always bypass row security regardless of policies defined in `infra/sql/02_rls.sql`. Do not treat any tenant-isolation behavior observed locally as evidence of anything until this is fixed.
- `insurance_os_migrate` and `insurance_os_drainer` DB roles referenced in `.env.example` don't exist yet — only the single `insurance_os_app` role does.
- `packages/contracts/` exists but is largely unpopulated.
- No test infra yet (`jest-e2e.json` is referenced but absent; no testcontainers).

Two docs are the source of truth and go deeper than this file:
- **`ARCHITECTURE.md`** — the engineering architecture (locked stack decisions, module anatomy, data model, RLS/audit/event spine design, API conventions). This is the target design, not necessarily current code.
- **`PHASE-0-1-BUILD.md`** — the executable build spec: current-state audit, cross-cutting invariants, and numbered tasks (`P0-XX`, `P1-XX`) with explicit Depends/Files/Build/Accept/Test fields. Check this before starting build work — it tracks what's actually broken vs. what's done.

## Commands

```bash
# First-time setup
cp .env.example .env        # then edit with local values
make infra-up                # docker compose: postgres, redis, minio, clamav, opensearch, keycloak, jaeger
npm install                  # root workspace install (backend, frontend, packages/contracts)
make migrate                 # prisma migrate dev + apply infra/sql/{00_roles,01_constraints,02_rls}.sql
make seed                    # roles, permissions, demo facility, payers, sample cases
make dev                     # runs backend (3000), frontend (3001), ai-service (8000) concurrently

# Backend only
cd backend && npm run start:dev     # nest start --watch
cd backend && npm test              # jest, all specs
cd backend && npx jest path/to/file.spec.ts              # single file
cd backend && npx jest -t "test name substring"           # single test by name
cd backend && npm run test:e2e
cd backend && npx tsc --noEmit      # typecheck

# Frontend only
cd frontend && npm run dev

# AI service only
cd ai-service && uvicorn app.main:app --reload --port 8000
# or: make dev-ai

# Lint / typecheck across workspaces
npm run lint            # contracts, backend, frontend in sequence
make typecheck          # tsc --noEmit across contracts, backend, frontend

# Database
make prisma-studio
make migrate-reset      # prisma migrate reset --force && seed

# Other
make openapi             # build backend, generate typed frontend client from /api-json
```

There is no root-level `npm test` that runs everything — `npm test` at the root only runs the backend suite (`npm run test -w backend`). Frontend and ai-service have their own test setups if/when added.

## Architecture

### Repo layout
Five top-level pieces beside `backend/` and `frontend/`: `ai-service/` (separate Python runtime — different toolchain, can't share lockfiles/lint with Node), `packages/contracts/` (Zod schemas shared by backend and frontend so validation is written once), `infra/` (docker-compose, SQL policies), and root `Makefile`/`README.md`/`ARCHITECTURE.md`.

### Backend: modular monolith, four-layer modules
One deployable NestJS API, twenty domain modules under `backend/src/modules/`, each intended to follow the exact same shape as the reference implementation in `modules/cases/`:

```
modules/<name>/
├── <name>.module.ts
├── api/<name>.controller.ts       # HTTP only, no business logic
├── application/<name>.service.ts  # orchestration: transactions, state machine, event emission
├── domain/                         # pure TypeScript — no Prisma, no Nest decorators, no I/O
│   ├── <name>.entity.ts / <name>.state-machine.ts / <name>.events.ts / errors.ts
├── infrastructure/<name>.repository.ts  # only place Prisma is touched for this module
└── __tests__/
```

Dependency direction is one-way: `api → application → domain`, `infrastructure → domain`. This is enforced by `eslint-plugin-boundaries` in `backend/eslint.config.js` (CI-blocking, not just documentation). `domain/` additionally has `no-restricted-imports` banning `@prisma/client` and anything under `infrastructure/`.

**Module coupling rule:** `audit`, `identity`, `rules`, `notifications` are infrastructure-like and any module may inject them directly; `cases` (the aggregate root) may be injected by anyone. Every other cross-module interaction goes through events, never direct service injection — e.g. `preauth` must never import `ClaimsService`.

Platform-level singletons live in `backend/src/infrastructure/` (`postgres/` — `PrismaService`, `RlsContext`; `redis/`, `storage/` — S3 + ClamAV + hashing, `queue/` — BullMQ, `http/` — the only sanctioned way to make outbound calls, `telemetry/`). Cross-cutting request pipeline, outermost first: `RequestContextInterceptor → AuthGuard → PermissionGuard → FacilityScopeGuard → ZodValidationPipe → IdempotencyInterceptor → controller/service/repository → ReadAuditInterceptor → DomainExceptionFilter`.

### Tenancy: RLS below the app, not instead of it
Every tenant-scoped table carries `facilityId`. Authorization is two independent layers: RBAC permission check at the API boundary (`PermissionGuard`, `resource:action` strings like `case:create`), and Postgres RLS at the data layer as the backstop against a forgotten `where facilityId` clause. **Repositories never add a manual `facilityId` filter** — that would mask an RLS gap instead of surfacing it. All DB access goes through `RlsContext.run`, which sets `app.facility_ids`/`app.user_id`/`app.role` session variables via parameterized `$executeRaw` inside the transaction. Background jobs have no HTTP request/RequestContext, so they carry `facilityId` in the job payload and build a synthetic context — `BaseProcessor` throws if a job can't name its facility.

Three separate DB roles are the design (not yet all real — see status warnings above): `insurance_os_app` (the API, no `BYPASSRLS`), `insurance_os_migrate`, `insurance_os_drainer` (outbox drainer only, can see every facility's `outbox_event` rows and nothing else).

### The audit/event spine — nothing bypasses it
Three distinct mechanisms, commonly conflated:
- **Audit log** (`audit_log`, hash-chained) — regulatory/forensic. Reads audited automatically by `ReadAuditInterceptor` outside any transaction; writes audited explicitly via `audit.append(tx, …)` inside the same transaction as the change (a rolled-back write must not leave a phantom audit entry).
- **Case event** (`case_event`, hash-chained) — the case's own lifecycle/state-transition history, drives the timeline UI.
- **Outbox event** (`outbox_event`) — reliable async handoff to other modules/queues, drained by a repeatable BullMQ job using `FOR UPDATE SKIP LOCKED`, claim-and-mark in one transaction.

A single mutating action typically writes all three in one transaction. **A write with no event and no audit entry is treated as a bug**, not an oversight to fix later. Hash chains read the previous row's hash and insert atomically via raw SQL (`pg_advisory_xact_lock` scoped per facility) — this and the RLS session-variable set are two of the handful of places the codebase deliberately drops from Prisma to `$queryRaw`; see `ARCHITECTURE.md` §4.1 for the full, closed list. Don't add a sixth without an ADR.

### Data conventions
CUID string primary keys (never sequential ints — claim volume is commercially sensitive). Money is always `Decimal(14,2)` in INR, decimal *string* on the wire — never `number`/`float`/`parseFloat`/`toFixed` for arithmetic. Timestamps stored `timestamptz` UTC, rendered Asia/Kolkata. No hard deletes on domain tables — status transitions only; `AuditLog`, `CaseEvent`, `OutboxEvent` have no delete path at all. JSONB only for payloads whose schema the app doesn't own (FHIR bundles, raw payer responses, extracted fields) — never for anything filtered/summed/joined.

### Frontend
Next.js App Router; each of the 9 portals is a route group under `frontend/src/app/` (e.g. `(desk)`, `(manager)`, `(billing)`) mapping to a distinct role. The browser never holds a bearer token — a Next.js BFF route handler attaches it server-side from an httpOnly cookie. `frontend/src/features/<domain>/` mirrors backend modules (`api/` = TanStack Query hooks, `schemas.ts` re-exports from `@insurance-os/contracts`). `components/ui/` is shadcn primitives copied into the repo (owned, not vendored).

### AI service
Python FastAPI, called only by the backend (never directly by the browser). Model/provider access goes through an internal gateway — application code never names a provider directly.

### API conventions
`/v1/…` path versioning, RFC 9457 `application/problem+json` errors with a stable `code` field frontend logic branches on (never on `detail`), keyset pagination (no `OFFSET` on case/audit lists), `Idempotency-Key` required on POSTs that submit to a payer or move money, `X-Request-Id`/W3C `traceparent` propagated everywhere.

## Key conventions (from README)

1. Every module follows the `cases/` four-layer pattern — see `backend/src/modules/cases/`.
2. Nothing bypasses the case engine or audit spine — writes without an event are bugs.
3. Zod schemas live in `packages/contracts/` — write once, import on both backend and frontend.
4. RLS enforces tenant isolation — never add a `facilityId` filter manually in repositories.
