# Hospital Insurance Operating System

> **Status:** Foundation build — scaffolded from ARCHITECTURE.md v1.0

## Quick start

```bash
# 1. Copy env vars
cp .env.example .env
# Edit .env with your local values

# 2. Start infrastructure
make infra-up

# 3. Install dependencies
npm install

# 4. Run migrations + seed
make migrate
make seed

# 5. Start all services
make dev
```

## Structure

```
Insurance.co/
├── backend/          ← NestJS 11 API (port 3000)
├── frontend/         ← Next.js 15, 9 portals (port 3001)
├── ai-service/       ← Python FastAPI AI service (port 8000)
├── packages/
│   └── contracts/    ← Shared Zod schemas (imported by backend & frontend)
├── infra/            ← docker-compose, Terraform, SQL policies
└── docs/             ← Architecture doc, Foundation Document, ADRs
```

## Documentation

- [Architecture](./ARCHITECTURE.md) — engineering decisions, module anatomy, data model
- [Foundation Document](./docs/) — product, portals, phases

## Key conventions

1. **Every module follows the `cases/` pattern** — see `backend/src/modules/cases/`
2. **Nothing bypasses the case engine or audit spine** — writes without an event are bugs
3. **Zod schemas live in `packages/contracts/`** — write once, import on both sides
4. **RLS enforces tenant isolation** — never add a `facilityId` filter manually in repositories

## Portals

| Portal | Route group | Role |
|---|---|---|
| P1 Insurance Desk Console | `(desk)` | Insurance Executive |
| P2 Insurance Manager Console | `(manager)` | Insurance Manager |
| P3 Medical Officer Console | `(medical)` | Medical Officer |
| P4 Billing Console | `(billing)` | Billing Staff |
| P5 Finance & Reconciliation | `(finance)` | Finance Officer |
| P6 Executive Control Tower | `(tower)` | Executive |
| P7 Group Administration | `(admin)` | Group Admin |
| P8 Payer Collaboration Portal | `(payer)` | Payer (external) |
| P9 Patient & Attendant View | `(patient)` | Patient (link-scoped) |
