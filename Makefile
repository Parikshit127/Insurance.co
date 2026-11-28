# ─── Infrastructure ───────────────────────────────────────────────────────────
infra-up:
	docker compose -f infra/docker-compose.yml up -d

infra-down:
	docker compose -f infra/docker-compose.yml down

infra-logs:
	docker compose -f infra/docker-compose.yml logs -f

# ─── Database ─────────────────────────────────────────────────────────────────
migrate:
	@echo "Ensuring app/migrate/drainer roles exist..."
	node --env-file=backend/.env infra/sql/apply.js roles
	@echo "Running prisma migrate dev as insurance_os_migrate (owns the tables)..."
	cd backend && DATABASE_URL="$$(node --env-file=.env -e 'console.log(process.env.DATABASE_MIGRATE_URL)')" npx prisma migrate dev
	@echo "Applying constraints + RLS..."
	node --env-file=backend/.env infra/sql/apply.js policies

seed:
	cd backend && DATABASE_URL="$$(node --env-file=.env -e 'console.log(process.env.DATABASE_MIGRATE_URL)')" npx prisma db seed

migrate-reset:
	node --env-file=backend/.env infra/sql/apply.js roles
	cd backend && DATABASE_URL="$$(node --env-file=.env -e 'console.log(process.env.DATABASE_MIGRATE_URL)')" npx prisma migrate reset --force
	node --env-file=backend/.env infra/sql/apply.js policies
	$(MAKE) seed

# ─── Development ──────────────────────────────────────────────────────────────
dev:
	npx concurrently \
	  "cd backend && npm run start:dev" \
	  "cd frontend && npm run dev" \
	  --names "API,WEB" \
	  --prefix-colors "cyan,magenta"

dev-api:
	cd backend && npm run start:dev

dev-web:
	cd frontend && npm run dev

dev-ai:
	cd ai-service && uvicorn app.main:app --reload --port 8000

# ─── Tests ────────────────────────────────────────────────────────────────────
test:
	cd backend && npm run test

test-e2e:
	cd backend && npm run test:e2e

test-watch:
	cd backend && npm run test:watch

# ─── Lint / Type-check ────────────────────────────────────────────────────────
lint:
	npm run lint --workspaces

typecheck:
	cd packages/contracts && npx tsc --noEmit
	cd backend && npx tsc --noEmit
	cd frontend && npx tsc --noEmit

# ─── Code generation ──────────────────────────────────────────────────────────
openapi:
	cd backend && npm run build
	npx @openapitools/openapi-generator-cli generate \
	  -i http://localhost:3000/api-json \
	  -g typescript-fetch \
	  -o frontend/src/lib/generated

# ─── Utilities ────────────────────────────────────────────────────────────────
install:
	npm install

prisma-studio:
	cd backend && npx prisma studio

.PHONY: infra-up infra-down infra-logs migrate seed migrate-reset dev dev-api dev-web dev-ai test test-e2e test-watch lint typecheck openapi install prisma-studio
