# Build context is the repo root, not backend/ — the API depends on the
# packages/contracts workspace:  docker build -f backend/Dockerfile .
FROM node:22-bookworm-slim

# Prisma's query engine needs OpenSSL.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Every workspace manifest must be present for npm to accept the lockfile,
# even though only backend + contracts are installed.
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci -w backend -w packages/contracts --include-workspace-root

COPY packages/contracts packages/contracts
COPY backend backend
COPY infra/sql infra/sql
COPY infra/deploy infra/deploy

RUN npm run build -w packages/contracts \
  && npm run generate -w backend \
  && npm run build -w backend

# Dev dependencies stay in the image on purpose: the release step
# (infra/deploy/release.js) runs the prisma CLI, and seeding runs ts-node.
# NODE_ENV is deliberately not set here — see docs/DEPLOY.md.
EXPOSE 3000
CMD ["node", "backend/dist/backend/src/main"]
