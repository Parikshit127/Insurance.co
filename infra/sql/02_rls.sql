-- 02_rls.sql
-- Row-Level Security policies enforcing tenant isolation per §4.3

-- ── Shape 1: Standard tenant-scoped tables ──
DO $$
DECLARE
  tbl text;
  -- 'facility' is deliberately excluded: it IS the tenant, not a tenant-scoped
  -- child row, and has no facility_id column. Scoping which facilities a user
  -- may see happens at the application layer (UserRoleScope), not here.
  tables text[] := ARRAY[
    'department', 'patient', 'admission', 'encounter',
    'diagnosis', 'procedure', 'practitioner', 'clinical_document',
    'investigation', 'policy', 'policy_rule', 'member', 'coverage',
    'payer_contract', 'tariff', 'package', 'non_payable_item',
    'insurance_case', 'case_event', 'case_assignment', 'case_note',
    'eligibility_check', 'preauthorization', 'preauth_item', 'preauth_document',
    'preauth_response', 'enhancement', 'enhancement_response',
    'discharge_request', 'final_authorization', 'claim', 'claim_item',
    'claim_document', 'claim_submission', 'claim_response', 'payer_query',
    'query_response', 'denial', 'denial_reason', 'appeal', 'appeal_outcome',
    'bill', 'bill_item', 'patient_liability', 'payment', 'payment_advice',
    'payment_transaction', 'utr_record', 'reconciliation', 'short_payment',
    'recovery_task', 'write_off', 'document', 'document_version', 'task',
    'sla_clock', 'escalation', 'notification', 'notification_delivery',
    'audit_log', 'consent_record', 'ai_invocation', 'integration_channel',
    'integration_error', 'number_sequence', 'preauth_form'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I;', tbl);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I ' ||
      'USING (facility_id = ANY (string_to_array(current_setting(''app.facility_ids'', true), '',''))) ' ||
      'WITH CHECK (facility_id = ANY (string_to_array(current_setting(''app.facility_ids'', true), '','')));', tbl);
  END LOOP;
END $$;

-- ── Shape 2: Nullable facility_id (platform defaults) ──
ALTER TABLE rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE rule FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_nullable ON rule;
CREATE POLICY tenant_isolation_nullable ON rule
  USING (facility_id IS NULL OR facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ',')))
  WITH CHECK (facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ',')));

ALTER TABLE rule_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE rule_version FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_nullable ON rule_version;
CREATE POLICY tenant_isolation_nullable ON rule_version
  USING (facility_id IS NULL OR facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ',')))
  WITH CHECK (facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ',')));

ALTER TABLE user_role_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_role_scope FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_nullable ON user_role_scope;
-- A user may always read their own scope rows, regardless of facility context —
-- this is the bootstrap read that discovers which facilities a user is scoped to
-- in the first place (auth.guard.ts / IdentityService), before that context exists.
-- Granting/revoking a scope (WITH CHECK) still requires acting inside a facility.
CREATE POLICY tenant_isolation_nullable ON user_role_scope
  USING (
    facility_id IS NULL
    OR facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ','))
    OR user_id = current_setting('app.user_id', true)
  )
  WITH CHECK (facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ',')));

-- ── Shape 3: Transactional Outbox ──
ALTER TABLE outbox_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_event FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS outbox_tenant ON outbox_event;
DROP POLICY IF EXISTS outbox_drainer ON outbox_event;
CREATE POLICY outbox_tenant ON outbox_event TO insurance_os_app
  USING (facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ',')))
  WITH CHECK (facility_id = ANY (string_to_array(current_setting('app.facility_ids', true), ',')));
CREATE POLICY outbox_drainer ON outbox_event TO insurance_os_drainer
  USING (true) WITH CHECK (true);
