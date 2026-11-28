# Hosted deploy (demo)

Frontend on Vercel, everything else on Railway. Both deploy from the GitHub repo, so changes must be pushed first.

| Piece | Where | Config in repo |
|---|---|---|
| `frontend/` | Vercel | `frontend/vercel.json` |
| `backend/` (API + BullMQ workers) | Railway service | `backend/Dockerfile`, `backend/railway.json` |
| Postgres, Redis | Railway plugins | — |
| Document storage | AWS S3 `ap-south-1` (or Cloudflare R2) | — |
| `ai-service/` | not deployed yet — the API does not call it | `ai-service/Dockerfile` for when it does |

## 1. Storage bucket

Create a private bucket and an access key limited to it. Add a CORS rule allowing `PUT` and `GET` from the Vercel domain — browsers upload straight to the bucket through presigned URLs.

## 2. Railway

1. New project → add **PostgreSQL** and **Redis**.
2. Add a service from the GitHub repo. In its settings:
   - Root directory: leave as `/` (the Docker build needs the whole workspace).
   - Config-as-code path: `/backend/railway.json`.
3. Pick three long random passwords (letters and digits only, so they need no URL escaping) and set the service variables:

```
DATABASE_SUPERUSER_URL=postgresql://postgres:${{Postgres.PGPASSWORD}}@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/insurance_os
DATABASE_MIGRATE_URL=postgresql://insurance_os_migrate:<pw1>@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/insurance_os
DATABASE_URL=postgresql://insurance_os_app:<pw2>@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/insurance_os
DATABASE_DRAINER_URL=postgresql://insurance_os_drainer:<pw3>@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/insurance_os
REDIS_URL=${{Redis.REDIS_URL}}
JWT_SECRET=<32+ random characters>
FRONTEND_URL=https://<project>.vercel.app
S3_ENDPOINT=https://s3.ap-south-1.amazonaws.com
S3_REGION=ap-south-1
S3_BUCKET_DOCS=<bucket>
S3_ACCESS_KEY_ID=<key>
S3_SECRET_ACCESS_KEY=<secret>
RUN_SEED=1
```

4. Deploy. Before the new version goes live, `infra/deploy/release.js` creates the `insurance_os` database and the three roles, sets their passwords from the URLs above, runs `prisma migrate deploy`, applies grants/constraints/RLS, and (because of `RUN_SEED=1`) seeds.
5. After the first successful deploy, **delete `RUN_SEED`**.
6. Settings → Networking → generate a public domain. That URL is `BACKEND_URL` for Vercel.

The database name must be `insurance_os` — `infra/sql/00_roles.sql` names it.

If the API cannot reach Redis or Postgres over the private network (`ENOTFOUND` on a `.railway.internal` host), append `?family=0` to `REDIS_URL`.

## 3. Vercel

1. New project → import the repo → **Root Directory: `frontend`**. Install and build commands come from `frontend/vercel.json`.
2. Environment variable: `BACKEND_URL=https://<railway-domain>`.
3. Deploy, then put the final Vercel domain into Railway's `FRONTEND_URL` (CORS) and the bucket's CORS rule.

## Known limits of this setup

- **Do not set `NODE_ENV=production` on the API.** It refuses to boot in production because the only document scanner is the no-op one. Running without it means uploads are not virus-scanned, so this deploy is for demo data only.
- **The seed creates demo users with the password `Passw0rd!`**, which is in the repo. Anyone who finds the URL can log in. Change those passwords, or keep the URL private, before putting anything real in.
- Railway has no India region; Singapore is the closest. Real patient documents need India-hosted database and storage.
