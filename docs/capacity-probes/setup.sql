-- Probe schema mirroring the real tables' shape and indexes
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE ROLE app_role LOGIN PASSWORD 'pw';  -- no BYPASSRLS, mirrors insurance_os_app

-- ── insurance_case (mirrors schema.prisma indexes) ──────────────────
CREATE TABLE insurance_case (
  id          text PRIMARY KEY,
  facility_id text NOT NULL,
  case_number text NOT NULL,
  state       text NOT NULL,
  payer_id    text NOT NULL,
  opened_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ic_fac_caseno ON insurance_case(facility_id, case_number);
CREATE INDEX ic_fac_state  ON insurance_case(facility_id, state);
CREATE INDEX ic_fac_payer_state ON insurance_case(facility_id, payer_id, state);
CREATE INDEX ic_fac_opened ON insurance_case(facility_id, opened_at);

-- 6 facilities, skewed: fac-1 has ~150k (the design-target hospital, 2.5 yrs of cases),
-- five small ones share 50k. 200k rows total.
INSERT INTO insurance_case (id, facility_id, case_number, state, payer_id, opened_at)
SELECT
  'c' || g,
  CASE WHEN g <= 150000 THEN 'fac-1' ELSE 'fac-' || (2 + (g % 5)) END,
  'INS-2026-' || lpad(g::text, 6, '0'),
  (ARRAY['REGISTERED','PREAUTH_SUBMITTED','TREATMENT_ONGOING','CLAIM_SUBMITTED','PAID','CLOSED','DISCHARGED','PREAUTH_APPROVED'])[1 + (g % 8)],
  'payer-' || (g % 12),
  now() - (g || ' minutes')::interval
FROM generate_series(1, 200000) g;

ALTER TABLE insurance_case ENABLE ROW LEVEL SECURITY;
ALTER TABLE insurance_case FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON insurance_case
  USING      (facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ',')))
  WITH CHECK (facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ',')));

-- ── audit_log (hash-chain bench target) ─────────────────────────────
CREATE TABLE audit_log (
  id          text PRIMARY KEY,
  facility_id text NOT NULL,
  sequence    bigint NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  action      text,
  prev_hash   text,
  hash        text NOT NULL,
  UNIQUE (facility_id, sequence)
);

-- ── case_event (sequence + unique for deadlock probe) ───────────────
CREATE TABLE case_event (
  id          text PRIMARY KEY,
  facility_id text NOT NULL,
  case_id     text NOT NULL,
  sequence    int NOT NULL,
  type        text NOT NULL,
  hash        text NOT NULL,
  UNIQUE (case_id, sequence)
);

-- ── outbox_event, 1M published + 5k pending (claim-query probe) ─────
CREATE TABLE outbox_event (
  id           text PRIMARY KEY,
  facility_id  text NOT NULL,
  type         text NOT NULL,
  payload      jsonb NOT NULL DEFAULT '{}',
  created_at   timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  attempts     int NOT NULL DEFAULT 0
);
CREATE INDEX ob_pub_created ON outbox_event(published_at, created_at);  -- as schema.prisma has it
INSERT INTO outbox_event (id, facility_id, type, created_at, published_at)
SELECT 'o' || g, 'fac-1', 'case.registered',
       now() - (g || ' seconds')::interval,
       CASE WHEN g > 5000 THEN now() - (g || ' seconds')::interval END
FROM generate_series(1, 1005000) g;

-- ── task (work-queue probe, mirrors @@index([facilityId, assigneeId, state, dueAt])) ──
CREATE TABLE task (
  id            text PRIMARY KEY,
  facility_id   text NOT NULL,
  case_id       text,
  state         text NOT NULL,
  priority      text NOT NULL,
  amount_at_stake numeric(14,2),
  assignee_id   text,
  due_at        timestamptz
);
CREATE INDEX task_fac_assignee ON task(facility_id, assignee_id, state, due_at);
CREATE INDEX task_fac_state ON task(facility_id, state, priority, due_at);
-- ~3 open tasks per active case; 60k cases/yr, ~2k concurrently active → 6k open + 200k done
INSERT INTO task (id, facility_id, case_id, state, priority, amount_at_stake, assignee_id, due_at)
SELECT 't' || g, 'fac-1', 'c' || (g % 150000),
       CASE WHEN g <= 6000 THEN 'OPEN' ELSE 'DONE' END,
       (ARRAY['CRITICAL','HIGH','NORMAL','LOW'])[1 + (g % 4)],
       (random() * 500000)::numeric(14,2),
       'user-' || (g % 40),
       now() + ((g % 96) - 48 || ' hours')::interval
FROM generate_series(1, 206000) g;

ALTER TABLE task ENABLE ROW LEVEL SECURITY;
ALTER TABLE task FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task
  USING (facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ',')));

GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO app_role;

VACUUM ANALYZE;
