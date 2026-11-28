INSERT INTO audit_log (id, facility_id, sequence, action, hash)
VALUES (gen_random_uuid()::text, 'fac-' || (random()*100000)::int, 0, 'UPDATE', 'x');
