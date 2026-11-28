BEGIN;
SELECT set_config('app.facility_id','fac-1',true);
SELECT pg_sleep(0.3);
SELECT count(*) AS a_sees FROM insurance_case;
COMMIT;
