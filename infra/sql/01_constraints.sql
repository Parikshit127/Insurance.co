-- 01_constraints.sql
-- Invariant CHECK constraints and immutable append-only triggers per §4.3

CREATE OR REPLACE FUNCTION ensure_check(tbl text, name text, expr text) RETURNS void AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = name) THEN
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%s)', tbl, name, expr);
  END IF;
END;
$$ LANGUAGE plpgsql;

-- A role grant is scoped at exactly one level.
SELECT ensure_check('user_role_scope', 'user_role_scope_one_level',
  '(group_id IS NOT NULL)::int + (hospital_id IS NOT NULL)::int + (facility_id IS NOT NULL)::int + (department_id IS NOT NULL)::int = 1');

-- Money is never negative except where explicitly modelled.
SELECT ensure_check('claim',            'claim_amount_nonneg',   'claimed_amount >= 0');
SELECT ensure_check('preauthorization', 'preauth_amount_nonneg', 'requested_amount >= 0');
SELECT ensure_check('bill',             'bill_net_nonneg',       'net_amount >= 0');

-- Internal SLA thresholds must sit strictly inside the external deadline.
SELECT ensure_check('sla_clock', 'sla_thresholds_ordered',
  'started_at < warn_at AND warn_at < escalate_at AND escalate_at < deadline_at');

-- Append-only trigger function
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'append-only table: % may not be %', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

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
