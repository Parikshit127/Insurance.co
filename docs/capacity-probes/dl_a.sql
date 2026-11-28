BEGIN;
INSERT INTO case_event (id, facility_id, case_id, sequence, type, hash) VALUES ('a1','fac-1','case-X',1,'T','h');
SELECT pg_sleep(2);
SELECT pg_advisory_xact_lock(hashtext('fac-1'));
COMMIT;
