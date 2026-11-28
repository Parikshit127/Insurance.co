# Backend Scaling and Capacity Plan

**Date** 8 September 2026 · **Basis** measured against the repo at this date, on Postgres 16.10 (Docker, local NVMe) and PgBouncer 1.25.2
**Design target** 1 facility · 60,000 cases/year · 150 concurrent users. Every "20×" figure below means 20 hospitals / ~1M cases/year on one deployment.
**Method** Everything marked *measured* was run against a seeded Postgres 16 container: 200k `insurance_case` rows (150k in one facility), 1.005M `outbox_event` rows, 206k `task` rows, RLS enabled with `FORCE`, queried as a non-superuser role mirroring `insurance_os_app`. Bench numbers are from `pgbench` on a laptop; treat them as ratios and orders of magnitude, not production absolutes. All test SQL is reproducible from the appendix notes.

---

## 1. Executive summary — what actually breaks first

1. **The case list stops using its indexes long before anything else hurts.** The RLS predicate `facility_id = ANY(string_to_array(current_setting(...)))` *is* index-usable for filtered lookups, but it destroys ordered index scans: the default case-list query (`ORDER BY opened_at DESC LIMIT 50`) plans as a **parallel seq scan + sort over every case in the facility** — measured 45 ms at 150k rows, growing linearly. Your busiest screen re-sorts the whole table on every 30-second poll. The fix is a one-line policy change (scalar equality instead of the array) that took the same query to **0.32 ms — a 140× win** — and it must land before the RLS generator (P0-04) writes 80 policies in the slow shape.

2. **The serialisation points are safe individually and deadlock in combination.** I reproduced a real deadlock between the audit advisory lock and the `case_event (case_id, sequence)` unique index in two psql sessions — Postgres kills one transaction, the user sees a 500, and under load it happens continuously. It is prevented by a lock-ordering rule that costs nothing, but the rule has to be written down *now*, before 20 modules copy the cases pattern. Throughput of the audit chain itself is a non-issue at your volumes (measured ~1,300 chained writes/s per facility) — **unless** anyone holds the lock across other work, which collapses it to 1/(lock-hold-time) (measured: 5 ms of work inside the lock window → 115 writes/s).

3. **Three tables grow without bound and nothing owns their retention.** `audit_log` (with read auditing on, ~30–40M rows/year at target — reads dominate writes ~10:1), `case_event`, and `outbox_event` (which additionally churns its index on every publish). No partitioning, no archival task, and the nightly chain verifier is O(total rows) so it eventually can't finish overnight. Decide the retention/partition story in Phase 0 while the tables are empty; native partitioning retrofitted onto a hash-chained append-only table is miserable.

Everything else — pool sizing, ClamAV, the numbering service, the work-queue ranking query — is comfortably inside budget at the design target, with numbers below. Several of your suspected hazards are refuted with arithmetic.

---

## 2. Workload taxonomy

| # | Class | Volume driver | Real latency requirement | Sheddable under load? | Home today |
|---|---|---|---|---|---|
| W1 | Interactive API — reads (lists, workspace, timeline) | 150 users × screens + 30s polls (`PHASE-0-1-BUILD.md` §5.5 WorkQueue) ≈ **5–10 rps steady** | p95 < 2 s per §9 of the build spec; work-queue poll < 500 ms or users notice staleness | Polls yes (serve stale), navigations no | ✅ modules + `RlsContext` |
| W2 | Interactive API — writes (register, transition, submit, note) | ~60k cases/yr × ~30–50 mutating actions ≈ 2–3M/yr ≈ **0.1–0.3 rps mean, ~5 rps peak** (morning discharge rush) | Sub-second; these carry evidentiary timestamps (`PHASE-0-1-BUILD.md` §3.5.4) so they cannot be deferred | **No** | ✅ cases pattern |
| W3 | Queued jobs — event handlers, notifications, indexing | 1 outbox event per W2 action → same 2–3M/yr | Seconds; `outbox_lag_seconds` is the SLO | Partially (indexing yes, SLA-relevant handlers no) | ✅ `queues.ts` (`backend/src/infrastructure/queue/queues.ts:1-12`) |
| W4 | Delayed/timer work — SLA clocks | 3 delayed jobs/clock (`ARCHITECTURE.md` §8.3), ~1–2 live clocks per in-flight case; ~1,600 in-flight cases (60k/yr × ~10-day lifecycle) → **~3k clocks ≈ 10k delayed jobs** in Redis steady-state | Fire within seconds of the scheduled instant — a late breach job is a missed escalation | **No** — this is the product | ✅ `sla` module + queue |
| W5 | Scheduled batch — chain verify, nightly ageing, payer scorecard | Row counts of `audit_log`/`case_event` (chain verify is **O(all rows ever)**) | Complete inside the night window | Yes (skip a night, alert) | ✅ `reports` queue — but see §4.4: verify doesn't scale as written |
| W6 | Bulk import — admissions CSV (P1-07), 4,000-row tariff CSV (P1-34) | Admin-triggered, daily/occasional | P1-34 demands < 30 s; user watches a progress screen | Yes | ⚠️ **No queue.** Both specs imply the import runs inside the HTTP request, holding one pooled connection for the whole parse-validate-commit. Route through a job with progress polling |
| W7 | Document pipeline — scan, hash, promote, (later) extract | ~60k cases × ~15–25 docs ≈ 1–1.5M docs/yr ≈ **4–6k/working-day, ~0.2–0.5 MB/s average ingest** | Minutes; blocks discharge readiness so hours is not fine | Queue, don't drop | ✅ `documents` queue |
| W8 | Inbound webhooks / NHCX callbacks (Phase 3) | Payer-driven, bursty, out-of-order, duplicated (`ARCHITECTURE.md` §12.2) | Ack fast (202), process async | No — but bufferable | ✅ `integrations.inbound` |
| W9 | Reporting/aggregation — ageing, workload, exports | Manager screens + P1-37 audit export + timeline-PDF export (`PHASE-0-1-BUILD.md` §5.5 CaseTimeline) | Interactive for screens; export can be async | Screens no, exports yes | ⚠️ **User-triggered exports have no home** — `reports` queue is nightly-only in §8.1. A 10,000-entry audit export inside a request is a pool hog. Add an `exports` job kind |
| W10 | Read-audit writes | **Every audited GET** ≈ W1 volume ≈ 100–250k rows/day if every poll is audited (see §4.4) | Must not add latency to the read path | The *volume* must be shed by design (exclude polls) | ⚠️ Mechanism exists (`ReadAuditInterceptor`, currently a no-op — `backend/src/common/interceptors/read-audit.interceptor.ts:17-21`), volume never modelled |
| W11 | Retention/purge — `Document.purgeAfter`, audit archival, DPDP erasure | Data classes × regulatory clocks (`schema.prisma` has `purge_after`; nothing consumes it) | Days | Yes | ❌ **No home.** No module, no job, no queue owns purge |
| W12 | Idempotency bookkeeping, JWKS refresh, permission-cache invalidation | Per request / per key rotation | Inline | No | ✅ `redis/`, identity (P0-08) |

**Classes with no home in the twenty-one modules:** W11 (retention/purge — needs an owner, suggest `documents` for object purge and `audit` for archival), W9's user-triggered exports, and W6's imports-as-jobs. W10 has a mechanism but no volume policy, which is a decision, not code (§4.4).

---

## 3. Bottleneck register — ranked by when they bite

| # | Bites at | Mechanism | Symptom on call | Cheap now | Expensive later |
|---|---|---|---|---|---|
| 1 | **~50–100k cases in one facility (year 1–2 at target)** | Array-form RLS predicate blocks ordered index scans → case list = seq scan + top-N sort per page (§4.1, measured) | Case list and every keyset page slow linearly; `pg_stat_statements` shows the list query dominating; CPU climbs with table size while row counts returned stay at 50 | Scalar-equality policy + `app.facility_id` scalar setting in P0-04/`RlsContext` (one day) | Rewriting 80 generated policies + `RlsContext` + the RLS suite after go-live, under load, with `CREATE POLICY` swaps on hot tables |
| 2 | **First concurrent write pair on one case+facility (pilot week 1)** | Advisory-lock vs `case_event` unique-index deadlock, reproduced (§4.5) | Sporadic 500s with `deadlock detected` in Postgres logs; retried by users, doubling submissions where idempotency is still the current stub (`backend/src/common/interceptors/idempotency.interceptor.ts:35-38` proceeds without a key) | Written lock-ordering rule + case-row `FOR UPDATE` before any `case_event` insert (P0-13/P0-15) | Auditing 20 modules' transaction bodies for lock order after the pattern has been copied 20 times |
| 3 | **Current code, first two concurrent registrations** | `CasesService` allocates `case_event.sequence` by `findFirst` max+1 with no lock (`backend/src/modules/cases/application/cases.service.ts:68-72,124-128`) and the case number is `Math.random()` (`:50-52`) | P2002 unique violations on `(case_id, sequence)` under any concurrency; duplicate case numbers eventually (birthday bound ~1.1k cases/year at 6 digits) | Already specced: P1-05 numbering, P0-15 events. Do them before any load test | Reconciling duplicate/forked sequences in an append-only table that forbids UPDATE |
| 4 | **Month 1 of read auditing at scale** | If every audited GET appends a hash-chained `audit_log` row, polling alone writes ~100–250k rows/day and each append takes the same per-facility advisory lock as domain writes (§4.4) | `audit_log` becomes the biggest, hottest table; read p95 acquires write-lock waits; disk growth ~15–25 GB/yr just for audit | Decide now: polls and list-reads are **not** individually audited (audit the session/screen entry, not each refresh); exclude `my-queue` from `ReadAuditInterceptor` | Partition + re-chain a multi-hundred-GB table, or argue with an auditor about deleting rows |
| 5 | **First slow call inside a transaction (Phase 1 integration work)** | Connection held for the whole interactive transaction (`rls-context.ts:19-35`, 15 s timeout). Pool is Prisma default `cpus×2+1` — nothing in `configuration.ts:3-8` or `prisma.service.ts` sets `connection_limit` | Sudden latency cliff: every request waits on the pool; `/health` still green; Postgres shows idle-in-transaction sessions | Set `connection_limit` explicitly (start 30), `statement_timeout`, alert on pool wait; lint/review rule: **no outbound I/O inside `RlsContext.run`** | PgBouncer migration under incident pressure (works — §4.3 — but has Prisma prepared-statement caveats you don't want to discover live) |
| 6 | **~1M `outbox_event` rows (year 1)** | Claim query on `@@index([publishedAt, createdAt])` (`schema.prisma:1677`) scans+sorts all pending each tick — measured 4.4 ms at 5k pending/1M rows, and the full index churns on every publish (every row's `published_at` changes once) | Drain tick time and dead-tuple bloat grow; `outbox_lag_seconds` creeps | Partial index `WHERE published_at IS NULL` — measured **0.19 ms**, and it stays tiny; plus a purge job for published rows > 30 days (also fixes unbounded growth) | Vacuum firefighting and index rebuilds on the busiest table in the system |
| 7 | **~10–20 events/s sustained (≈5×)** | Drainer ceiling = batch(200)/interval(1 s) with a serial publish loop (`ARCHITECTURE.md` §6.3) ≈ 200 ev/s theoretical, less in practice | `outbox_lag_seconds` grows during bursts (a 4k-row tariff import emitting per-row events will visibly lag the spine) | Batch 500 + drain-again-immediately-if-full-batch; design already tolerates N concurrent drainers via `SKIP LOCKED` — parallelism is the 20× answer, partitioning by facility is unnecessary | Nothing structural — this one genuinely is deferrable |
| 8 | **Redis pressure at 5–20×** | ~10k delayed jobs steady at 1× (≈10–30 MB) → ~200k at 20× (≈0.5–1 GB), plus BullMQ **requires `noeviction`**; compose sets no `maxmemory` (`infra/docker-compose.yml`) | With eviction: jobs silently vanish → SLA clocks never fire. Without limits: OOM-kill → all queues stop | Set `maxmemory` + `noeviction` + alert at 70%; add the repeatable `sla.evaluate` sweep as a safety net for lost delayed jobs (it's already in §8.1's job kinds) | Reconstructing which clocks were lost from `sla_clock` vs Redis after an eviction event |
| 9 | **Nightly window vs `audit_log` size (year 2–3)** | Chain verify walks every row of every facility every night (P0-14) — O(total history) | Verify job overruns into the working day, then never finishes | Checkpointed verification: persist `(facility, lastVerifiedSequence, hash)`, verify only new rows nightly, full re-walk monthly | A verifier nobody runs because it takes 14 hours — which is worse than no verifier, because it claims coverage |
| 10 | **Multi-GB backup/restore ops (20×)** | Not query throughput — 1M cases/yr is ~30 writes/s, trivial for one Postgres. The binding constraints are `audit_log`+`case_event` bulk (write amplification: each action writes 3–5 rows) vs backup/restore RTO, and vacuum on the churn tables | Restore drill blows the 4 h RTO in `ARCHITECTURE.md` §19 | Partition `audit_log`, `case_event`, `outbox_event` by month **now** (empty tables, free); archival job to S3 per closed partition | Partitioning a hash-chained table later means rewriting the chain-read query and re-validating the verifier under an auditor's gaze |

---

## 4. Concurrency and serialisation analysis

The design serialises writes in four places: the per-facility audit chain lock, the per-case `sequence`, the per-facility numbering row, and the per-case row lock (`FOR UPDATE` before transitions). Findings on each, then your eight hazards.

### 4.1 Hazard: RLS predicate index-usability — *measured, two-sided answer*

**Filtered lookups: yes, index-usable.** The planner pushes the array predicate straight into the index condition:

```
-- as app_role, FORCE RLS, set_config('app.facility_ids','fac-1',true), 200k rows
EXPLAIN ANALYZE SELECT * FROM insurance_case
WHERE state='PREAUTH_SUBMITTED' ORDER BY opened_at DESC, id DESC LIMIT 50;

 Limit (actual time=50.520..50.528 rows=50)
   -> Sort (top-N heapsort)
      -> Bitmap Heap Scan on insurance_case (actual rows=18750)
         Recheck Cond: ((facility_id = ANY (string_to_array(current_setting('app.facility_ids',true),','))) AND (state='PREAUTH_SUBMITTED'))
         -> Bitmap Index Scan on ic_fac_state
            Index Cond: ((facility_id = ANY (...)) AND (state='PREAUTH_SUBMITTED'))
 Execution Time: 50.581 ms
```

**Ordered scans: no — and this is the finding that matters.** The unfiltered list (the repo's default `list`, `cases.repository` pattern in `ARCHITECTURE.md` §7.5, `@@index([facilityId, openedAt])` at `schema.prisma:780`):

```
EXPLAIN ANALYZE SELECT * FROM insurance_case ORDER BY opened_at DESC, id DESC LIMIT 50;

 Limit (actual time=43.599..45.044 rows=50)
   -> Gather Merge
      -> Sort (top-N heapsort)
         -> Parallel Seq Scan on insurance_case (rows=75000/worker)
            Filter: (facility_id = ANY (string_to_array(current_setting(...),',')))
            Rows Removed by Filter: 25000
 Execution Time: 45.077 ms          -- and O(facility row count) forever
```

On Postgres 16 a multi-value (or planner-opaque) `= ANY(array)` on the leading index column cannot drive an *ordered* index scan, so `(facility_id, opened_at)` is unusable for the sort and the planner reads all 150k facility rows per page. (PG17 improves SAOP ordering; you're locked to 16 per `ARCHITECTURE.md` §1.3, and you shouldn't bet a policy shape on an upgrade.)

**The fix, measured.** A request acts on exactly one facility (`X-Facility-Id`, FacilityScopeGuard). Replace the array policy with scalar equality for the request path:

```sql
CREATE POLICY tenant_isolation ON insurance_case
  USING (facility_id = current_setting('app.facility_id', true));
```

```
 Limit (actual time=0.266..0.275 rows=50)
   -> Incremental Sort (Presorted Key: opened_at)
      -> Index Scan Backward using ic_fac_opened
         Index Cond: (facility_id = current_setting('app.facility_id',true))
 Execution Time: 0.323 ms           -- 140× faster, O(page size) not O(table)
```

The state-filtered query also drops 50 ms → 0.19 ms. Group-scoped reads (a Control Tower user spanning facilities, Phase 2) can keep a second, array-based policy `OR`-ed in, or better, iterate facilities server-side — `pol1 OR pol2` policies recreate the planning problem, so prefer per-facility fan-out in the service for the rare cross-facility read. **This changes P0-04's generator output and `RlsContext.run` (set both `app.facility_id` scalar and the array, or drop the array), and must be decided before 80 policies are generated.** Fail-closed behaviour is preserved: unset ⇒ `NULL` comparison ⇒ zero rows (verified — see §4.3 test 1, 0 rows outside the transaction).

While in `RlsContext.run`: the three `set_config` calls (`rls-context.ts:24-26`) are three round trips per transaction; fold them into one `SELECT set_config(...), set_config(...), set_config(...)`.

### 4.2 Hazard 1: the audit chain lock — *confirm the mechanism, refute the panic, with numbers*

Bench: `pgbench`, one facility, the exact `pg_advisory_xact_lock(hashtext(fid))` + `WITH prev … INSERT` shape from `ARCHITECTURE.md` §6.2, with real `digest(…,'sha256')`.

| Scenario | c=1 | c=8 | c=32 |
|---|---|---|---|
| **Append-late** (lock held for insert+commit only) | 1,299 tps / 0.77 ms | 1,312 tps / 6.1 ms | 1,555 tps / 20.6 ms |
| **Lock held across 5 ms of "domain work"** | 112 tps / 8.9 ms | 115 tps / 69 ms | 116 tps / 275 ms |
| No lock, plain insert (baseline) | — | — | 11,153 tps |

Reading: throughput is flat across concurrency — perfect serialisation — and equals **1/(lock-acquisition-to-commit time)**, exactly as you suspected. The two regimes differ 11×.

**Is it the binding constraint?** No, by ~2.5 orders of magnitude. Peak domain writes ≈ 5/s (taxonomy W2); even with every write audited plus read-audits on the same chain you're under 20 appends/s against a 1,300/s ceiling. It binds only if (a) someone holds the lock across outbound I/O — one 500 ms payer call inside the lock window caps the *entire facility* at 2 writes/s and queues everyone behind it, or (b) read-audit volume is left unshedded (§4.4). At 20× the locks are per-facility and independent — the ceiling doesn't aggregate.

**Alternative without the global lock, for the record:** per-facility sequence via a counter row (`UPDATE audit_seq SET n=n+1 … RETURNING n`) serialises the same way; the actual lock-free option is *deferred chaining* — insert audit rows unchained with a per-facility serial from a Postgres sequence (gaps allowed), and have a single-writer background job seal the hash chain in order. Tamper evidence is preserved (rows are append-only by trigger the moment they land; the chain seals within seconds), and the write path loses the serialisation point entirely. **Not worth it at your volumes** — file it as the 20×+ escape hatch and keep P0-13 as designed, with "append last" enforced in review.

### 4.3 Hazard 5 (pool) and the PgBouncer question — *measured + arithmetic*

**Pool arithmetic.** Little's law: connections needed ≈ arrival rate × transaction wall-time. At 1×: ~10 rps × 30 ms = **0.3 concurrent connections** on average; a 10× burst (poll alignment + discharge rush) needs ~3–5. Prisma's default pool (`cpus×2+1`, nothing overrides it — `configuration.ts:3-8`) is ~17–25 on a typical box: **you exhaust CPU long before the pool, provided transactions stay at milliseconds.** The refutation of hazard 5 is conditional, and the condition is the entire point: one endpoint that awaits ClamAV, the AI service, or a payer inside `RlsContext.run` multiplies W by 100× and the cliff arrives at ~1 rps of that endpoint. The 15 s transaction timeout (`rls-context.ts:31`) means two hung requests/second can drain a 30-connection pool. Rules: `connection_limit=30` set explicitly; separate small pools for drainer and workers (already separate clients by role); `statement_timeout=10s` for the app role; **no network I/O inside a transaction** as a review gate; alert on Prisma pool-wait > 100 ms (§8).

**PgBouncer transaction mode + transaction-scoped `set_config`: works — verified on PgBouncer 1.25.2, `pool_mode=transaction`, `default_pool_size=2`:**

1. `BEGIN; set_config('app.facility_id','fac-1',true); count(*)` → 150,000 rows inside the txn; after `COMMIT`, `current_setting` is empty and the same connection sees **0 rows** — transaction-scoped state does not leak, fail-closed holds through the pooler.
2. Two clients interleaving transactions with different facilities through 2 server connections: A saw exactly 150,000 (fac-1), B exactly 10,000 (fac-2). No cross-talk.
3. **The trap, demonstrated:** one `set_config(..., is_local=false)` (session-scoped) leaked `LEAKED-fac-1` to **four subsequent pooled clients** — in transaction mode PgBouncer does not run `server_reset_query` between clients. One stray session-scoped set anywhere = cross-tenant context bleed. Guard: lint-ban `set_config` outside `RlsContext`, and have `RlsContext` assert it is inside a transaction.

Prisma caveat when you adopt it: use `?pgbouncer=true` (disables prepared-statement caching) or configure `max_prepared_statements` (supported ≥1.21); verify at adoption. **Don't deploy PgBouncer at 1× — you don't need it and it adds the trap above. Adopt at ~5× or when worker+app connection demand approaches Postgres `max_connections`.**

### 4.4 Hazard: read-audit volume (you didn't list this one — adding it)

`ReadAuditInterceptor` (P0-26 invariant §3.5.1) audits reads; the work-queue polls every 30 s per user. If each audited GET appends one chained row: 150 users × 2/min × 480 min/day ≈ **144k rows/day from polling alone**, ~36M/yr, dwarfing domain writes ~10:1 — every one taking the per-facility chain lock (fine for throughput per §4.2, but it makes *reads* wait on *write* locks, coupling the two paths for no forensic value). A poll is not a human viewing a record. Decision to take now (it's policy, not code): audit **record-level views and exports** (`GET /cases/:id`, document URL issuance) and **not** list/poll endpoints; annotate audited routes explicitly (`@AuditedRead()`) rather than auditing every GET by default. This single decision cuts audit_log volume ~10× and removes W10 from every capacity table below.

### 4.5 Hazard 2: case-event `sequence` × audit lock — *confirmed deadlock, reproduced*

Session A: insert `case_event (case-X, seq 1)` → sleep → request advisory lock. Session B: take advisory lock → insert `case_event (case-X, seq 1)`. Result, verbatim:

```
ERROR:  deadlock detected
DETAIL:  Process 355 waits for ExclusiveLock on advisory lock [16384,0,2079715462,1]; blocked by process 354.
         Process 354 waits for ShareLock on transaction 39544; blocked by process 355.
```

Two writers on the same case whose transactions interleave a `case_event` insert and the audit append in different orders will deadlock; Postgres resolves it after `deadlock_timeout` (1 s) by killing one. "Two executives acting on one case at the same moment … happens at every discharge" (`ARCHITECTURE.md` §7.3) — so this fires in production.

**Fix (zero throughput cost):** a written, lint-able transaction ordering rule for every mutating use case:

```
1. case row  SELECT … FOR UPDATE        (per-case serialisation — already the transition pattern)
2. domain writes
3. audit.append          (advisory lock — LAST serialisation point acquired)
4. caseEvents.append     (unique (case_id, sequence) — inserted while holding the case row lock)
5. outbox.emit
```

The load-bearing invariant: **no `case_event` insert without holding that case's row lock.** Then two same-case transactions serialise entirely on step 1 and never race the unique index; different-case transactions share only the advisory lock (single resource, no cycle); creations add the numbering row lock *before* the advisory lock, same total order. The current `CasesService.create` violates this only in that its sequence read (`cases.service.ts:68-72`) isn't lock-protected — creation inserts seq 1 for a brand-new case so it can't collide there, but `transition` + any future second writer path can. Also note the per-case `sequence` itself caps same-case write throughput at 1/(row-lock-hold) ≈ the transaction duration — ~100–200 transitions/s per case — which no case will ever see; correct as designed.

### 4.6 Hazard 3: the numbering service — *refuted as a bottleneck; keep gap-free*

`SELECT … FOR UPDATE` on a per-facility counter row serialises **case creation only**. Volume: 60k/yr ≈ 250/working-day ≈ peak ~1/min; measured serialisation ceiling for a lock held across a full 5–10 ms creation transaction is ~100–200 creations/s/facility (§4.2 mechanics — same regime as the 5 ms-hold bench). Headroom ≈ 4 orders of magnitude; at 20× the counters are per-facility and independent. **Gap-free is fine to keep** — with `FOR UPDATE` inside the transaction a rollback rolls the increment back too, so gap-free costs nothing extra over monotonic; switching to a Postgres `SEQUENCE` (monotonic-with-gaps) buys throughput you will never need and creates "why is INS-2026-000184 missing?" audit questions. The one requirement: `numbering.next()` runs *early* (it does, `ARCHITECTURE.md` §7.3) and stays ordered before the advisory lock per §4.5.

### 4.7 Hazard 4: the outbox drainer — *quantified; the fix is batching then parallelism, not partitioning*

Ceiling as designed = batch 200 / 1 s interval = **200 ev/s**, minus per-batch overhead; the serial publish loop is ~0.3–1 ms per `queue.add` to local Redis so a full batch publishes in 60–200 ms — the *cadence*, not the loop, is the limit. Steady state needs ~0.3 ev/s (W3); a 4,000-row tariff import emitting per-row events is the realistic burst and drains in ~20 s of visible lag. Where the ceiling actually lives, measured at 1M rows / 5k pending:

- Claim query on the schema's `(published_at, created_at)` index: **4.4 ms** (index scan + sort of all pending).
- With partial index `WHERE published_at IS NULL`: **0.19 ms**, no sort, and the index stays at pending-set size instead of 1M entries churning once per row.

Order of fixes: (1) partial index now; (2) batch 500 + immediate re-drain while a full batch returns, lifting the ceiling to ~2–5k ev/s; (3) at 20×, run 2–4 drainers — `FOR UPDATE SKIP LOCKED` claim-and-mark already makes that correct (P0-16 tests it). Facility-partitioned drainers solve a contention problem you don't have and add an operational one (per-partition monitoring); skip. Ordering caveat for parallel drainers: cross-drainer, events publish out of order — consumers must already tolerate this (at-least-once + out-of-order is the stated contract for NHCX callbacks; make it the stated contract for the internal bus too, now, in `ARCHITECTURE.md` §6.3).

### 4.8 Hazard 6: ClamAV — *refuted at target with arithmetic*

W7: ~5k docs/working-day, ~2 MB average ≈ 10 GB/day ≈ **0.35 MB/s average, ~3.5 MB/s at 10× burst**. clamd streams at tens of MB/s on one core; the `documents` queue at concurrency 8 (§8.1) saturates ClamAV at roughly 30–80 docs/s — two orders above need. The real risks are operational, not throughput: (a) signature-reload and cold-start windows (~minutes) during which scans queue — the user sees `scanState: PENDING` and a document that can't be attached to a submission; make the UI say "scanning" rather than looking broken, and alert on scan-queue age > 5 min; (b) clamd needs ~3–4 GB RSS — size the host, and note `infra/docker-compose.yml` gives it no healthcheck (the architecture's compose in §16.1 does; the real file doesn't — fix with P0-02); (c) it's a single point: uploads queue when it's down (correct fail-closed), so run 2 replicas behind the queue at 5×+.

### 4.9 Hazard 7: Decimal money — *mostly confirmable by construction; two real leak paths to gate*

Prisma maps `Decimal(14,2)` to `Prisma.Decimal` (decimal.js) — no float in the ORM read path, and `toString()` serialisation (`cases.service.ts:29-32`) is exact. The two places float *can* leak: (1) **aggregates** — `prisma.aggregate({_sum})` returns `Decimal` (safe), but any `$queryRaw` reporting query (§4.1's sanctioned window-function analytics) returns `numeric` columns as **JS strings via node-postgres — unless someone `parseFloat`s them**, and `AVG()` in raw SQL returns arbitrary-precision `numeric` that must stay a string; (2) **JSONB payloads** — an outbox/event payload built with `amount: someDecimal` serialises via `JSON.stringify` → `Decimal.toJSON()` → string (safe), but `amount: Number(x)` anywhere upstream is invisible in review. Gates, cheap now: ESLint ban on `parseFloat`/`Number(` in `**/application/**` and `**/infrastructure/**` touching money fields (the invariant §3.2 already bans it in prose — put it in the linter like the boundary rules), and one contract test asserting a `99999999999.99` round-trips create→read→list→aggregate→wire unchanged. I did not audit every path — there are 100+ Decimal columns; the lint rule is the scalable proof, not my eyeballs.

### 4.10 Hazard 8: work-queue ranking — *refuted with measurements*

Measured at 6,000 open tasks (≈3 open tasks per active case — generous) among 206k total, as the app role under RLS:

- **My-queue** (per-user, ranked by `due_at`/`amount_at_stake` expression, LIMIT 100): **0.42 ms**, index scan on `(facility_id, assignee_id, state, due_at)` (`schema.prisma:1459`), sort of 150 rows.
- **Facility-wide grouping** (manager SLA-board shape, count/sum/min over all open): **1.2 ms**, bitmap on `(facility_id, state, priority, due_at)` (`schema.prisma:1460`).

Load: 150 users ÷ 30 s = 5 rps × ~1 ms = **0.5% of one core**. At 20× (3,000 users, 120k open tasks): ~100 rps × ~5 ms ≈ half a core — still no materialised view. The ranking *expression* (deadline × amount) isn't indexable, but it only sorts the already-filtered open set, which is small by nature (a facility with 50k open tasks has a workflow problem, not a query problem). Defer the materialised view forever; revisit only if the open-task set per facility exceeds ~50k (trigger in §10). One caveat: the queue must also join `sla_clock` for earliest-deadline-per-group — `(facility_id, state, deadline_at)` (`schema.prisma:1482`) covers it; keep the join to the open-clock set, never all clocks.

---

## 5. Database plan

### 5.1 Indexes vs. actual query patterns (derived from §7 screen specs)

| Screen / query (PHASE-0-1-BUILD §7) | Query shape | Index present in `schema.prisma` | Verdict |
|---|---|---|---|
| P1-38 work queue | open tasks by assignee/dept + rank | `task@@index([facilityId, assigneeId, state, dueAt])` :1459 | ✅ measured 0.42 ms |
| P1-42 SLA board | clocks by state + deadline | `sla_clock@@index([facilityId, state, deadlineAt])` :1482 | ✅ right shape |
| P1-39 case list default | `ORDER BY openedAt DESC` keyset | `([facilityId, openedAt])` :780 | ⚠️ **unusable under the array RLS policy** (§4.1); fine after the scalar-policy fix. Also: keyset cursor must be `(openedAt, id)` row-comparison — Prisma `cursor:{id}` with non-unique `orderBy` re-seeks correctly only if `id` tiebreaks the sort, which the repo does (`orderBy: [{openedAt:'desc'},{id:'desc'}]`) — keep that invariant |
| P1-39 saved views (state, payer filters) | `WHERE state IN … AND payerId …` | `([facilityId, state])` :778, `([facilityId, payerId, state])` | ✅ |
| Case timeline | `WHERE caseId ORDER BY sequence` | `case_event @@unique([caseId, sequence])` :803 | ✅ unique doubles as the scan index |
| P1-37 audit search (case, actor, date) | by caseId / actorUserId / occurredAt | `audit_log` :1582-1586 (`[facilityId, occurredAt]`, `[actorUserId, occurredAt]`, `[caseId]`, `[resourceType, resourceId]`) | ✅ shapes right; volume is the issue (§5.3), and `[caseId]` should become `[caseId, occurredAt]` before the table is big — the audit screen always orders by time |
| Outbox drain | pending oldest-first | `([publishedAt, createdAt])` :1677 | ⚠️ replace with partial index (§4.7, measured 23×) |
| P1-25 query list | open queries by due date | `payer_query @@index([facilityId, state, dueAt])` | ✅ |
| Patient dedupe (P1-06) | by `(facilityId, uhid)` | `@@unique([facilityId, uhid])` | ✅ |
| Universal search (P0-20) | trigram on name/case-no/uhid | **absent** — `pg_trgm` extension is declared, no GIN indexes | ❌ add `GIN (full_name gin_trgm_ops)` on `patient`, and plain btree prefix indexes for `case_number`/`uhid` exact-prefix lookups, in P0-20 |

Missing-write-path index: none found that matters; FK-side indexes exist for the hot joins (`caseId` indexes throughout).

### 5.2 Connection pooling

Covered in §4.3. Concrete settings for 1×: app `connection_limit=30`; drainer client 2; queue workers 10 (they share `RlsContext`); Postgres `max_connections=100`; `idle_in_transaction_session_timeout=20s` (backstop for the 15 s app timeout); `statement_timeout=10s` on the app role, none on migrate. Real concurrency ceiling at these numbers: ~30 simultaneous in-flight transactions ⇒ at 30 ms each ⇒ ~1,000 rps transactional throughput — ~100× target. PgBouncer: deferred with a tested green light (§4.3).

### 5.3 Unbounded tables — retention and partitioning

| Table | Growth at 1× (assumptions stated) | At 20× | Story to adopt now |
|---|---|---|---|
| `audit_log` | ~3–4M/yr *after* the §4.4 read-audit decision (write-path 2–3M + record-views ~1M); ~36M/yr if every GET is audited | 60–80M/yr | **Partition by month (declarative, on `occurred_at`) from the first migration.** Chain reads (`WHERE facility_id ORDER BY sequence DESC LIMIT 1`) stay fast via the `(facility_id, sequence)` unique — note: on a partitioned table that unique must include the partition key, so the chain becomes per-`(facility, month)` with a carried-over head hash at month boundaries; the verifier already walks in order, so a month-boundary link row costs one special case. Archive partitions > 1 yr to S3 (DPDP: access logs ≥ 1 yr hot per build spec §8) |
| `case_event` | ~2M/yr (30–50 events × 60k cases) | ~40M/yr | Same monthly partitioning; timeline queries are caseId-scoped and recent-heavy. **Never delete** (spec) — archive is a copy, not a purge |
| `outbox_event` | = event volume, ~2–3M/yr, **plus one UPDATE per row** (publish) → dead-tuple churn ≈ table size | ~50M/yr | Partial pending index (§4.7) + **purge published rows > 30 days** (a delete path is fine here — the spec's no-delete rule names `AuditLog`/`CaseEvent`/no-delete-on-domain; outbox is plumbing, `ARCHITECTURE.md` §4.1 lists it as no-delete — **this needs an ADR to amend**, or partition-and-drop by week which honours "no DELETE statement" while still bounding it) |
| `notification` / `notification_delivery` | every SLA warn/task/query event × channels ≈ 1–3M/yr | 40M/yr | Retain 90 days hot, archive; owner: `notifications` |
| `ai_invocation` (Phase 2) | per document × per service | large | Retain per DPDP due-diligence window; outputs are JSONB — keep payloads in S3 refs if they exceed ~10 KB |
| `document_version` + S3 | ~1.5M rows/yr; S3 ~2–4 TB/yr (2 MB avg × 1–1.5M) | 40–80 TB/yr | Rows are fine; S3 lifecycle per `retention_class`/`purge_after` — **W11 needs an owner** (§2) |

Everything else is roughly case-proportional (~10–20 rows/case) and untroubling for a decade.

### 5.4 EXPLAIN outputs

The four decisive plans are pasted inline in §4.1 (RLS array vs scalar, 2 plans), §4.7 (outbox claim, 2 plans); my-queue and SLA-board plans summarised in §4.10 (full output reproducible from the appendix). Environment: Postgres 16-alpine in Docker, seeded as described in the header, `VACUUM ANALYZE` run, warm cache except where noted.

---

## 6. Queue and job plan

**Delayed-job volume model** (assumptions in W4): in-flight cases ≈ 60,000/yr ÷ 365 × 10-day mean lifecycle ≈ 1,600; live clocks ≈ 1.5–2/case ≈ 3,000; **delayed jobs = 3 × clocks ≈ 9–10k**, plus repeatables (drain 1/s, sweeps) and a working set of active jobs < 100. Redis footprint ≈ 1–2 KB/job ⇒ **~15–30 MB** at 1×; ~0.3–0.6 GB at 20×. Sizing: 1 GB Redis at 1×, 4 GB at 20×, `maxmemory` set, **`noeviction`** (BullMQ corrupts silently under eviction — jobs vanish, clocks never fire), AOF on (compose already sets `appendonly yes`).

**When Redis memory is exceeded** under `noeviction`: writes fail ⇒ `queue.add` throws ⇒ and here is the subtle failure: SLA clock rows commit in Postgres but their delayed jobs were scheduled *after* commit ⇒ clock exists, never fires, nothing alerts. Two mitigations, both cheap: schedule the delayed jobs via the outbox (clock row + outbox event in the txn; a handler adds the jobs — at-least-once, deterministic jobIds make the retry idempotent), and keep the repeatable `sla.evaluate` sweep (already a job kind in §8.1) scanning `sla_clock WHERE state='RUNNING' AND warn_at < now()` every minute as the belt-and-braces; the `(facility_id, state, deadline_at)` index serves it.

**Ordering:** matters in exactly three places — (1) events for one case must apply in sequence ⇒ consumers key on `caseId` and use the `sequence` column to reject stale (don't rely on queue order — §4.7 says parallel drainers reorder); (2) SLA warn/escalate/breach for one clock — handlers already re-read the clock and no-op, which absorbs reordering; (3) document pipeline stages — chained jobs, not parallel, per document. Everything else is commutative or idempotent by invariant §3.6.2. **Parallel processing would corrupt state** only in consumers that read-modify-write case aggregates without the case row lock — the §4.5 ordering rule applies to processors too (they run inside `RlsContext.run` via `BaseProcessor`, `backend/src/infrastructure/queue/base.processor.ts:14-21`).

**Drainer throughput:** §4.7 — ceiling is cadence (200/s as specced → ~2–5k/s with batch 500 + re-drain → N drainers at 20×); the claim query is 0.19 ms with the partial index; mark-published is the same rows in the same transaction; the publish loop is ~0.5 ms/event to Redis. The ceiling is never the database.

---

## 7. Failure and degradation matrix

| Dependency | Slow | Down | Should it shed / queue / surface? | Fails open today? |
|---|---|---|---|---|
| **Postgres** | Everything slows together; pool waits amplify (§4.3) — alert on txn p95 and pool wait | Total outage; nothing works, correctly | Surface immediately; `/health/ready` red | — |
| **Redis** | BullMQ latency; idempotency lookups slow every `@Idempotent` POST | **Queues stop; SLA clocks stop firing silently** (rows keep committing via outbox) — the worst failure in the system because the API looks healthy | API should *stay up* (reads/writes work; events accumulate in outbox — that's the outbox's whole point). Surface: alert on drain heartbeat + `sla.evaluate` sweep lag. Idempotency store down must **fail closed** (reject the POST) — a submit that can double at a payer is worse than a 503 | ⚠️ Yes, twice: `IdempotencyInterceptor` proceeds without a key and never consults the store (`idempotency.interceptor.ts:35-38` — known stub), and nothing detects "Redis up, delayed jobs lost" without the sweep |
| **S3/MinIO** | Presign slow; uploads crawl (browser-direct, API unaffected — the §9 design earns its keep here) | No new uploads, no document serving; submissions blocked on attachments | Queue uploads client-side (retry), surface on serving; case/claim writes must not depend on S3 in-txn | — |
| **ClamAV** | Scan queue grows; docs stuck `PENDING`; discharge readiness blocked on "document attached" | Same, harder | Queue (correct — never serve unscanned; fail-closed is right here); surface queue age > 5 min to the manager console rather than letting a discharge mystery-stall | ✅ correctly closed by design |
| **Keycloak / JWKS** | Login slow; API unaffected (JWKS cached with rotation, P0-08) | New logins fail; **existing tokens keep validating against cached JWKS until expiry** — degrade gracefully by design; refuse only on cache-miss | Surface on `/health/ready`; never soften token validation | ⚠️ Today the AuthGuard *is* the outage bypass (build spec §2.1) — until P0-08, this row is fiction |
| **AI service** (Phase 2) | Extraction lags; review tasks pile up | `ARCHITECTURE.md` §11.3.6: fallback is manual, always | Queue + shed (drop to manual entry); never block a case on AI | ✅ closed by design |
| **Payer channels** (Phase 3) | Callbacks late — `payer_callback_lag_seconds` catches a payer gone quiet; status-poll reconciliation job is the backstop | Adapter marks channel `DOWN`, registry falls through to `ManualAdapter` (priority 99, always available) | Queue submissions per-payer (the 4-per-payer concurrency in §8.1); surface channel state in P1-36; SLA clocks **keep running** regardless — the obligation is the payer's, and the clock is your evidence | ✅ closed by design |

**Fail-open inventory to close in Phase 0** (beyond the two documented criticals): idempotency-without-key (above); `ReadAuditInterceptor` no-op (reads currently unaudited — fail-open on a compliance control, `read-audit.interceptor.ts:17-21`); the real `infra/docker-compose.yml` lacks the ClamAV healthcheck and Keycloak/Jaeger entirely (P0-02 covers it); `configuration.ts` defaults `DATABASE_URL` to a superuser-in-practice connection string instead of failing loudly (P0-06's job).

---

## 8. Observability for capacity — the ceiling gauges

Metric names extend `ARCHITECTURE.md` §15.2; thresholds are set from the measured ceilings so alerts fire at ~30–50% of the cliff, not at the cliff.

| Ceiling (register #) | Metric | Alert at |
|---|---|---|
| Case-list plan regression (1) | `db_query_p95_ms{query="case_list"}` via `pg_stat_statements`, plus `pg_stat_user_tables.seq_scan{table="insurance_case"}` rate | list p95 > 200 ms; any sustained seq-scan rate on `insurance_case` > 1/s |
| Deadlocks (2) | `pg_stat_database.deadlocks` delta | > 0 per hour — page; this is a code-ordering bug, not load |
| Audit chain contention (2, 4) | `audit_append_wait_ms` histogram (time from `append()` call to lock acquired — instrument in `AuditService`) | p95 > 20 ms (measured c=32 append-late baseline) |
| Transaction discipline (5) | `db_txn_duration_ms` p95/max per use case; `prisma_pool_wait_ms`; Postgres `idle_in_transaction` count | txn p95 > 250 ms; pool wait p95 > 100 ms; any idle-in-txn > 5 s |
| Outbox (6, 7) | `outbox_lag_seconds`, `outbox_unpublished_total` (both already specced §15.2), + `outbox_drain_batch_fill` (avg batch size / max) | lag > 30 s; unpublished > 5,000; batch-fill > 0.8 for 5 min (cadence ceiling approaching) |
| Redis / delayed jobs (8) | `redis_memory_used_bytes / maxmemory`; `bullmq_delayed_jobs{queue="sla"}`; `sla_sweep_recovered_total` (clocks the sweep found past-due with no job) | memory > 70%; **sweep_recovered > 0 — page**: delayed jobs are being lost |
| Chain verify window (9) | `chain_verify_duration_seconds`, `chain_verify_rows_total` | duration > 50% of the night window |
| Table growth (10) | `pg_total_relation_size` per table, dead-tuple ratio on `outbox_event` | audit_log partition > 20 GB; outbox dead ratio > 20% |
| Scan pipeline (ClamAV) | `document_scan_queue_age_seconds` (oldest PENDING) | > 300 s |
| RLS integrity | `rls_context_missing_total` (specced §15.2) **plus new:** `rls_context_scalar_array_mismatch_total` if both settings are kept in the transition period | any non-zero — page |

---

## 9. Capacity model

| | 1× (design target) | 5× | 20× (1M cases/yr) |
|---|---|---|---|
| Domain writes | ~5/s peak | 25/s | 100/s — 8% of the *per-facility* chain ceiling, and facilities are independent |
| API reads | 5–10 rps | 50 rps | 200 rps |
| What must change | Nothing beyond §10's cheap-now list | PgBouncer (tested, §4.3); 2nd ClamAV; drainer batch 500; Redis 4 GB; read replica for §10.3-style reporting queries | 2–4 app replicas (stateless — nothing blocks this; BullMQ repeatables need a leader flag); 2–4 drainers; Postgres 8→16 vCPU + partitioned archival actually exercised; checkpointed chain verify mandatory; consider extracting `documents` (the one module with a genuinely different profile, as §1.6 predicted) |
| Rough infra cost delta | 1 host + managed PG (~$300–500/mo) | ~2× | ~4–6× (still one Postgres primary — §6 below) |

**Multi-tenancy growth path (question §6):** one Postgres instance is *not* the thing that runs out — 1M cases/yr ≈ 30 writes/s average against a measured 11k/s unchained insert baseline. What runs out is operational: backup/restore RTO, vacuum on churn tables, blast radius. The current design makes **read replicas easiest** (stateless app, no session state in PG, reporting reads already fenced to §10.3 analytics) and **database-per-group entirely feasible later** — every table carries `facilityId`, storage keys are facility-first, Redis queues carry `facilityId` in payloads; a group's rows are cleanly extractable. What it **forecloses** is schema-per-group (Prisma single-schema, RLS policies, and the migration story all assume one schema — do not drift toward it). Partitioning by facility is unnecessary below ~50 facilities except for the three append-only giants (§5.3), which partition by *time*, not tenant. Trigger for db-per-group: a contractual data-isolation demand or backup RTO breach — not throughput.

---

## 10. Decisions to take now (cheap today)

| # | Decision | Task mapping |
|---|---|---|
| 1 | **Scalar-equality RLS policy** (`app.facility_id`) for the request path; array/fan-out reserved for group reads. 140× measured on the hottest query | Amend **P0-04** (generator emits scalar shape) + `RlsContext` + **P0-26** (RLS suite asserts the scalar path fails closed — it does, verified) |
| 2 | **Transaction lock-ordering rule** (§4.5): case-row lock before any `case_event` insert; advisory lock acquired last; numbering first. Document in `ARCHITECTURE.md` §7.3 and enforce in review | Amend **P0-13** / **P0-15** / **P1-05**; add a deadlock-under-concurrency integration test alongside P0-13's 50-writer test |
| 3 | **Partial index** `outbox_event (created_at) WHERE published_at IS NULL`, replacing `@@index([publishedAt, createdAt])`; drainer batch 500 + re-drain-if-full | Amend **P0-16** |
| 4 | **Monthly partitioning for `audit_log`, `case_event`, `outbox_event` in the first real migration**, with the month-boundary chain link defined before the verifier is written | Amend **P0-12** / **P0-13** / **P0-14**; new task **P0-29** (partition lifecycle + archival — landed 9 Sep 2026) |
| 5 | **Read-audit policy**: record-views and exports audited; list/poll endpoints not; `@AuditedRead()` opt-in per route instead of blanket GET | Amend the `ReadAuditInterceptor` spec (§3.5.1 invariant wording: "reads *of records and exports*") — propose as part of **P0-13** |
| 6 | **Pool + timeout config**: explicit `connection_limit=30`, `statement_timeout`, `idle_in_transaction_session_timeout`; "no outbound I/O inside `RlsContext.run`" as a stated invariant | Amend **P0-06** (config) and §3 invariants; propose lint rule with **P0-28** |
| 7 | **Redis `noeviction` + `maxmemory` + AOF** in compose and production config; SLA delayed-job scheduling made crash-safe via outbox or the `sla.evaluate` sweep as a formal safety net | Amend **P0-02** (compose) + **P0-18** |
| 8 | **Money lint gates**: ban `parseFloat`/float coercion on money paths in ESLint; one 14,2-boundary round-trip contract test | Amend **P0-28** / **P0-05** |
| 9 | Imports, user-triggered exports, and purge get job-queue homes and owners (W6, W9, W11) | Amend **P1-07** / **P1-34** / **P1-37**; new task **P1-44** (retention & exports, owner `documents` + `audit` — landed 9 Sep 2026) |
| 10 | Fold the three `set_config` round trips into one statement | Trivial edit to `rls-context.ts` with task 1 |

## Deliberately deferred — with triggers

| Deferred | Revisit when |
|---|---|
| PgBouncer (verified working, §4.3) | Connection demand (app + workers + replicas) > ~60% of `max_connections`, or app replicas ≥ 3 |
| Parallel outbox drainers | `outbox_drain_batch_fill` > 0.8 sustained after batch-500 |
| Deferred/async hash chaining (§4.2 escape hatch) | `audit_append_wait_ms` p95 > 50 ms at real load — i.e., probably never |
| Work-queue materialised view | Open tasks per facility > ~50k or my-queue p95 > 100 ms (measured 0.42 ms at 6k) |
| OpenSearch (already deferred by spec §1.3) | pg_trgm search p95 > 300 ms at real volume — but **do** add the trigram GIN indexes in P0-20; without them the fallback doesn't work either |
| ClamAV replica | scan-queue age alerts more than weekly |
| Read replica | Reporting queries > 5% of primary load |
| Splitting `documents` out | Sustained doc throughput interferes with API p95 despite queue isolation — expect this at 10–20× if ever |
| Postgres 17 upgrade (SAOP ordering would soften §4.1) | Not a substitute for decision #1 — take the policy fix regardless |

## 11. Open questions — what the repo cannot answer

1. **Real per-case document count and sizes.** W7 assumes 15–25 docs × 2 MB from the Foundation Document's document types; a payer requiring full imaging changes S3 and scan sizing 10×. *Settled by:* one week of pilot uploads.
2. **Is read auditing of *every* view a regulatory requirement or a design choice?** §10.5's exclusion of polls assumes choice. DPDP Rule 6 wants access logs; whether a work-queue poll is "access" needs a compliance read. *Settled by:* the P0-00 compliance owner, in writing.
3. **How many users hold multi-facility (group) scopes**, and how often they run cross-facility reads — decides how much engineering the array-policy path deserves (§4.1). *Settled by:* pilot role inventory.
4. **Peak-hour shape.** All burst estimates use 10× mean; Indian hospital discharge clustering (11:00–14:00) could make it 30× for W2. *Settled by:* one month of pilot metrics — the k6 load profile (§17) should be written from that, not from these guesses.
5. **The Foundation Document's Phase-2/3 event fan-out** (denials, reconciliation, leakage) multiplies outbox volume by an unknown factor — my 1-event-per-action model is a floor. *Settled by:* counting `emit` calls as modules land; the §8 metrics catch drift regardless.
6. **Laptop-bench absolutes.** All numbers here are one machine, local NVMe, no network RTT. Ratios (140×, 23×, 11×) transfer; absolutes (1,300 tps) need one re-run on the real instance class before they go in an SLO. *Settled by:* re-running the appendix scripts against staging — they are all < 20 lines of SQL.

---

*Appendix — reproduction: probe schema/seed (`setup.sql`), pgbench scripts (`chain_late.sql`, `chain_early.sql`, `nolock.sql`), deadlock pair (`dl_a.sql`/`dl_b.sql`), and PgBouncer tests were run in this session's scratchpad against `postgres:16-alpine` and `edoburu/pgbouncer:1.25.2`; ask and they can be committed under `docs/capacity-probes/` for CI re-measurement.*
