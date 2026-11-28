-- 00_roles.sql
-- Database roles per §4.3 of ARCHITECTURE.md.
-- Run by infra/sql/apply.js's "roles" phase, as the Postgres bootstrap
-- superuser, BEFORE `prisma migrate dev` — insurance_os_migrate must exist
-- before migrate can connect as it. Only role creation and schema-level
-- grants belong here; per-table grants move to 00b_grants.sql, which runs
-- AFTER migrate creates the tables (see that file for why).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'insurance_os_migrate') THEN
    -- CREATEDB: `prisma migrate dev` needs it to create/drop its transient
    -- shadow database for drift detection. Not needed by `migrate deploy`.
    CREATE ROLE insurance_os_migrate LOGIN BYPASSRLS CREATEDB PASSWORD 'changeme';   -- migrations only
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'insurance_os_app') THEN
    CREATE ROLE insurance_os_app LOGIN PASSWORD 'changeme';                -- the application. No BYPASSRLS.
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'insurance_os_drainer') THEN
    CREATE ROLE insurance_os_drainer LOGIN PASSWORD 'changeme';           -- outbox drainer only
  END IF;
END $$;

-- Handing `public` to insurance_os_migrate below requires being able to SET
-- ROLE to it. A true superuser always can; a managed-Postgres admin (CREATEROLE
-- but not superuser, e.g. Supabase's `postgres`) only gets ADMIN on the roles
-- it creates on PG16+, so membership has to be granted explicitly.
GRANT insurance_os_migrate TO CURRENT_USER;

-- `prisma migrate reset` drops and recreates the `public` schema itself, which
-- needs database-level CREATE — the same permission tier as CREATEDB, but for
-- schemas inside an existing database rather than whole new databases.
GRANT CREATE ON DATABASE insurance_os TO insurance_os_migrate;
CREATE SCHEMA IF NOT EXISTS public AUTHORIZATION insurance_os_migrate;

-- schema.prisma's `extensions = [...]` makes `prisma migrate dev` emit
-- `CREATE EXTENSION IF NOT EXISTS` for each — but creating an extension needs
-- database-level CREATE privilege, which insurance_os_migrate (schema owner,
-- not database owner) doesn't have. Created here, as superuser, once; the
-- migration's own CREATE EXTENSION IF NOT EXISTS then no-ops.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS btree_gin;

GRANT USAGE ON SCHEMA public TO insurance_os_app, insurance_os_drainer;

-- Idempotent in case `public` already existed under different ownership
-- (e.g. a cluster where it wasn't just created above).
ALTER SCHEMA public OWNER TO insurance_os_migrate;
