BEGIN;
SELECT set_config('app.facility_id','fac-2',true);
SELECT pg_sleep(0.3);
SELECT count(*) AS b_sees FROM insurance_case;
COMMIT;
