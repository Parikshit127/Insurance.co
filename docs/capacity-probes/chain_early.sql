BEGIN;
SELECT pg_advisory_xact_lock(hashtext('fac-1'));
SELECT pg_sleep(0.005);
WITH prev AS (SELECT sequence, hash FROM audit_log WHERE facility_id = 'fac-1' ORDER BY sequence DESC LIMIT 1)
INSERT INTO audit_log (id, facility_id, sequence, action, prev_hash, hash)
SELECT gen_random_uuid()::text, 'fac-1', COALESCE((SELECT sequence FROM prev), 0) + 1, 'UPDATE',
       (SELECT hash FROM prev),
       encode(digest(COALESCE((SELECT hash FROM prev), '') || 'payload', 'sha256'), 'hex');
END;
