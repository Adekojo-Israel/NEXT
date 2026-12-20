# CHANGELOG — NEXT v16.2.2 (concurrency hardening of migration 0030 + verification-SQL catalog fixes)

Baseline: v16.2.1 (ZIP `NEXT-v16.2.1-Workforce-Cloud-Security-Corrections.zip`, sha256
`53edf8a332a7b56712569e4abe1f1a5eb26ecd22a8a8530ecf0de7e7531907c2`, preserved at
`/home/user/NEXT-v16.2.1-baseline/` + the ZIP). **No SQL executed. No deployment.**
Migration 0030 remains **PENDING OWNER APPLICATION**; since it was never applied, the
corrections are made in the same pending file (migrations 0001–0029 and all protected
files verified byte-identical to the v16.2.1 baseline).

## 1. Verification SQL catalog fixes (`supabase/verification/0030_workforce_cloud_verification.sql`)
- `pg_policies.using_expression` (a column that does not exist) replaced with the real
  PostgreSQL catalog column **`qual`** in all four §18 policy queries. New §28 self-check
  asserts `pg_policies` HAS `qual` and does NOT have `using_expression`.
- The brittle `p.proname like 'wf\\_%' escape '\\'` pattern (ambiguous under
  `standard_conforming_strings`) replaced with `left(p.proname, 3) = 'wf_'` in §8/§9.
- The nine-character sample reference `KQ2M9RT7Z` fixed to the exactly-eight-character
  `KQ2M9RT7`; every example reference in the file is now 8 chars (asserted via
  `wf_gen_ref` → `length(s) = 8` in §28).
- Every verification query was re-checked against actual PostgreSQL catalog definitions
  (pg_class, pg_namespace, pg_proc, pg_trigger, pg_policies, pg_publication_tables,
  pg_indexes, pg_constraint, information_schema.role_table_grants / columns — all column
  names valid).

## 2. Row-level locking for offer decisions (`0030_next_workforce_cloud.sql`)
- **One global lock order: PROJECT row → APPLICATION row → OFFER row**, taken with
  `select ... for update` by `wf__transition`, `wf_make_offer`, `wf_respond_to_offer`
  (plus `wf_apply`, `wf_set_project_status`, `wf_update_project` on the project row).
  No lock-order inversion → no deadlocks. `FOR UPDATE` under READ COMMITTED re-reads the
  latest committed row after waiting, so the previous status read under the lock is current.
- `wf_make_offer`: locks project → application → the live offer row; a concurrent live
  offer → 23505 (also backed by the partial unique index).
- `wf_respond_to_offer`: locks project → application → **live offer row**; a second request
  for an already-decided offer finds no `status='sent'` row → 42501 "already been
  decided"; the decision write is conditional (`where id = o.id and status = 'sent'`)
  and recorded **exactly once**; any failure rolls back the offer update and all
  associated changes with the RPC's transaction.
- `wf__transition`: application status update is now **conditional on the expected previous
  status** (`where id = p_app_id and status = v_from`, else 42501); engagement insert
  stays exactly-once (`on conflict do nothing`) under the application row lock; history
  and notification writes are serialised by the same locks → no duplicate history rows
  or notifications. Authorisation rules unchanged (owner/worker checks identical; a new
  `system` actor is allowed ONLY for `offer → expired` and only from inside the revoked
  definer function, so no client can invoke it).

## 3. Closure vs application coordination
- `wf_set_project_status` now takes the **project row lock first**; `wf_apply` uses the
  **same project row lock** (the v16.2.1 advisory lock was removed — one consistent
  strategy). If closure commits first, a concurrent apply re-reads `status='closed'`
  under the lock and is rejected (42501); if apply commits first, closure cancels the new
  pre-acceptance application. A project can never accept an application after closure
  has committed.

## 4. Openings enforced at offer acceptance (important)
- At acceptance, under the project row lock: count engagements with status
  `('onboarding','in progress')` — **an opening is consumed only by an active engagement;
  `completed` and `cancelled` engagements RELEASE their opening** (single definition, also
  used by `wf_apply`, which now counts engagements instead of application statuses).
- If `active >= openings`: acceptance is rejected **consistently** — no engagement is
  created; the offer row AND the application both move to `expired` exactly once (new
  `system` transition `offer → expired`, new `expired` value in the offers CHECK); the
  intended worker is notified in-app that the offer cannot be accepted because the
  position is filled; the RPC returns `false` (it deliberately does not raise, because a
  raise would roll back the required notification).
- Simultaneous acceptance requests serialise on the project row lock, so the openings
  limit can never be exceeded.
- Reducing `openings` via `wf_update_project` **never silently cancels existing
  engagements** — active work runs to completion; the lower limit only blocks new
  applications and new acceptances.

## 5. Verification improvements (three test accounts)
- Sections 26–31 added: static assertions for the lock order, conditional updates,
  openings enforcement and expiry path; a catalog self-check; **three test accounts
  A (owner) / B (applicant) / C (unrelated)** with explicit identity switching via
  `set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-of-A/B/C>"}'` —
  the file states clearly that **`SET ROLE authenticated` alone does NOT change
  `auth.uid()`** (it only changes grants); every behavioural test runs in its own
  SAVEPOINT … ROLLBACK TO SAVEPOINT and the whole script ends with ROLLBACK.
- The manual concurrency script (§30–31) lists expected SQLSTATEs (42501/23505) per
  statement and marks true two-session races `[2-SESSION]` / **NOT VERIFIED** — they
  cannot be proven in a single SQL-editor session and are not claimed as passed.

## 6. Not done (by instruction)
- Migration 0030 NOT executed; nothing deployed; migrations 0001–0029 and protected
  files (`backend-config.js`, `auth.js`, `cloud.js`, `supabase/functions/next-ai/index.ts`)
  byte-identical to the v16.2.1 baseline (verified). All database behaviour tests remain
  **NOT VERIFIED** (no authorised scratch database / credentials in this environment) —
  validation here is pglast parse-only + static assertions + local browser tests.
