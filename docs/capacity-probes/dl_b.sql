SELECT pg_sleep(0.5);
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('fac-1'));
INSERT INTO case_event (id, facility_id, case_id, sequence, type, hash) VALUES ('b1','fac-1','case-X',1,'T','h');
COMMIT;
