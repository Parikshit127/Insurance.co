-- 00b_grants.sql
-- Per-table grants, run by infra/sql/apply.js's "policies" phase — AFTER
-- `prisma migrate dev` (so the tables exist) and AS insurance_os_migrate
-- (so it can grant on tables it owns; it does not need superuser for this).
-- Split out of 00_roles.sql because `GRANT ... ON ALL TABLES` and naming
-- outbox_event explicitly both fail on a fresh, table-less database.

-- `prisma migrate reset` drops and recreates the `public` schema itself while
-- connected as insurance_os_migrate — which wipes any GRANT USAGE issued back
-- in 00_roles.sql against the schema instance that existed before the reset.
-- Reissued here, against whatever `public` looks like now, since this phase
-- runs after migrate/reset has already settled.
GRANT USAGE ON SCHEMA public TO insurance_os_app, insurance_os_drainer;

GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO insurance_os_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO insurance_os_app;

-- current_role here is insurance_os_migrate, so this covers tables IT creates
-- on every future `prisma migrate dev` without rerunning this file.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO insurance_os_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO insurance_os_app;

-- The drainer sees exactly one table and nothing else.
GRANT SELECT, UPDATE ON outbox_event TO insurance_os_drainer;
