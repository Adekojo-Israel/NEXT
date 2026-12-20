# Security review — v16.2.0 Workforce cloud (migration 0030)

**Scope:** `supabase/migrations/0030_next_workforce_cloud.sql`,
`supabase/verification/0030_workforce_cloud_verification.sql`, and the frontend
cloud layer `src/workforce-cloud.js`. **Nothing has been executed against
Supabase** — this is a static review; live behavioural verification is BLOCKED
until the owner applies 0030 and runs the verification file with two test
accounts.

## Threat model addressed
Cross-account recruitment: any authenticated user may be a worker, an owner,
or both; owners must not reach each other's records; workers must not forge
recruitment decisions; histories must be tamper-evident; reporter identity must
stay private; no client may self-verify.

## Controls and where they live
| Requirement | Control | Where |
|---|---|---|
| RLS on every new table | `enable` + `force row level security` on all 10 tables | migration §3; verified by verification §1 |
| Owner manages only own projects | owner checks in `wf_update_project` / `wf_set_project_status` (`owner_id <> auth.uid()` → 42501) + SELECT policy | §4, §7.2/7.3 |
| Worker sees only own applications | SELECT policy `worker_id = auth.uid()` OR project owner | §4 |
| Owner sees applications only for own projects | SELECT policy joins projects with `owner_id = auth.uid()` | §4 |
| Published discoverable, drafts private | SELECT policy: `status='published'` OR owner | §4 |
| Workers cannot manipulate recruitment decisions | owner/worker transition maps inside `wf__transition`; worker map contains only withdrawn / start-work / complete | §6.5, §7.5 |
| Server-side transition validation | `wf__transition` rejects any (actor, from, to) not in the map with 42501; project map likewise | §6.5, §7.3 |
| Append-only histories | no UPDATE/DELETE policy AND no UPDATE/DELETE grant on both history tables; rows written only by definer helpers | §4, §8; verification §2/§3 |
| Duplicate application prevention | partial unique index on `(project_id, worker_id)` over ACTIVE statuses only | §1.3 |
| Reapplication safe | terminal rows don't block; `wf_apply` inserts a NEW row (history preserved), allows only from rejected/declined/withdrawn/cancelled/expired, refuses after `completed` | §7.4 |
| Offers only by intended worker | `wf_respond_to_offer` requires `worker_id = auth.uid()`, status `offer`, live `sent` offer; one-live-offer partial unique index | §7.7 |
| Milestone ack owner-only | `p_new='acknowledged'` requires `is_owner`; sequential order enforced | §7.8 |
| Reporter identity never public | no anon access; SELECT only own or `is_next_admin()`; aggregate view has no identity columns | §4, §9 |
| No client self-verification | CHECK excludes `verified`; `wf_save_profile` never updates `verification`; only `wf_request_verification()` unverified→pending | §1.1, §7.11/7.12 |
| SECURITY DEFINER hygiene | every function `security definer set search_path = ''`, fully qualified, `auth.uid()` validated, `revoke all ... from public`, execute granted only to authenticated on public RPCs | §6–§7 |
| No privilege escalation | no function grants roles or bypasses `wf_assert_active_user` (active-profile check) | §6.2 |
| No internal UUIDs as public refs | 8-char `reference_code` generated server-side with crypto randomness (pgcrypto, rejection-sampled uniform); uuid `id` never used as a lookup by clients | §6.1, §7 |
| Refs never authorisation | every RPC re-derives authority from `auth.uid()` + ownership columns, never from knowing a ref | §7 |
| No service_role in frontend | frontend uses only the existing anon-key client (`window.NEXT_SUPABASE_CLIENT`); RPCs only | `src/workforce-cloud.js` |
| Compensation text-only | `comp_*` text columns; no payment tables | §1.2 |
| Realtime is read-through-RLS | publication added but all events still pass RLS | §10 |
| Existing objects untouched | additive only; verification §11 asserts sampled pre-0030 tables unchanged; no WELLCOME* names (verification §11) | §11 of verification |

## Frontend-layer notes (`src/workforce-cloud.js`)
- Uses only `window.NEXT_SUPABASE_CLIENT` (anon key) and RPCs; no SQL strings, no
  service_role, no secrets. All mutations go through the audited RPC
  functions; reads are plain RLS-filtered selects.
- LOCAL fallback preserved: if the client is missing, the user is signed out,
  or migration 0030 is not applied (probe gets 42P01), the module reports
  `available:false` and the UI stays in labelled LOCAL mode — it never pretends
  local data synced.
- Duplicate-submission guard: submit buttons disable while a request is in
  flight; server-side 23505 is surfaced as "already applied".

## Residual risks / not verified (honest list)
- **Not executed:** all SQL above is reviewed statically + parse-checked
  (pglast, 147 statements) only. Behavioural SQLSTATE expectations
  (42501/23505/P0002) are documented but unverified until owner runs
  `verification/0030_...sql` §14–16 with two accounts — **BLOCKED** (no creds).
- pglast validates outer SQL syntax; plpgsql bodies are opaque to it — reviewed
  by hand, but runtime errors are possible until applied on a scratch project.
- Rate limiting on RPCs is not configured (same posture as existing
  next_* tables); abuse monitoring remains an owner dashboard task.
- `next_wf_public_profiles.user_id` exposes the auth user id as a directory
  handle — this matches the existing platform pattern (profiles.id is the same
  id) and reveals no contact data.
- Realtime events are RLS-filtered but add server load; can be removed in a
  later forward-only migration if unwanted.


---

# v16.2.1 delta — corrections after static review of the v16.2.0 ZIP

**Nothing was executed against Supabase; 0030 was never applied, so corrections were
made in the same pending migration file (0001–0029 untouched, verified byte-identical).**

| Review finding | Correction | Where |
|---|---|---|
| `wf__transition` owner map lacked `shortlisted→offer`, `interview/assessment→offer`; worker map lacked `offer→accepted/declined` → `wf_make_offer` / `wf_respond_to_offer` would 42501 | both map entries added; owner cannot set `offer` directly (42501, use `wf_make_offer`) | 0030 §6.5/§7.5/§7.6 |
| Decision could in principle be replayed | enforced once: app leaves `offer`, offer leaves `sent` → second RPC 42501; acceptance inserts engagement with `on conflict do nothing` (exactly one); decline creates none | 0030 §6.5/§7.7 |
| Milestone SELECT policies keyed on `project.status='published'` → any authenticated user could read milestone evidence on published projects | policies now allow only project owner, engaged worker (`next_wf_engagements`), or `is_next_admin()` — for both milestone tables | 0030 §4; verification §18 |
| `mapApplication` read non-existent `a.project_ref`; uuid could leak as public ref | `project_reference` snapshot column on applications (written by `wf_apply`); mapper exposes `projectUuid` internally only; titles resolved by reference; offers + history embedded | 0030 §1.3/§7.4; `src/workforce-cloud.js` |
| Closure cancelled `accepted`/`onboarding` applications, killing accepted work | closure cancels only pre-acceptance statuses and withdraws live offers; accepted/onboarding/in-progress/completed preserved; explicit owner cancellation still available | 0030 §7.3 |
| Concurrent applies could race openings/duplicate checks | per-project `pg_advisory_xact_lock` in `wf_apply` | 0030 §7.4 |
| Regression coverage for every transition | verification SQL sections 17–25 (catalog assertions + savepoint script, expected SQLSTATEs) | `supabase/verification/0030_...sql` |

**Still NOT verified (BLOCKED):** actual database execution of 0030 and the behavioural
SQLSTATE tests — no owner credentials / scratch DB in this session. pglast parse-only
validation + hand review of plpgsql bodies is what stands behind this review.

---

# v16.2.2 delta — concurrency hardening of the (still PENDING) migration 0030 + verification-SQL catalog fixes

**Nothing was executed against Supabase; 0030 was never applied, so corrections were
made in the same pending file (0001–0029 and protected files verified byte-identical to
the v16.2.1 baseline). No deployment.**

| Review finding | Correction | Where |
|---|---|---|
| `pg_policies.using_expression` does not exist in PostgreSQL — §18 policy queries would error at runtime | replaced with the real catalog column `qual`; new §28 self-check asserts `pg_policies` HAS `qual` and NOT `using_expression`; all other catalog references re-validated against the actual definitions (pg_class/pg_proc/pg_trigger/pg_publication_tables/pg_indexes/pg_constraint/information_schema) | verification §18, §28 |
| brittle `like 'wf\\_%' escape '\\'` (ambiguous under `standard_conforming_strings`) | `left(p.proname, 3) = 'wf_'` | verification §8/§9 |
| nine-character sample reference `KQ2M9RT7Z` | fixed to exactly 8 chars (`KQ2M9RT7`); §28 asserts `wf_gen_ref` returns `length(s) = 8` | verification §14–16, §28 |
| offer decisions had no row-level locking: concurrent `wf_make_offer` / `wf_respond_to_offer` could double-decide, double-insert history/notifications, or leave app+offer inconsistent | one global lock order **PROJECT row → APPLICATION row → OFFER row** (`for update`) in `wf__transition`, `wf_make_offer`, `wf_respond_to_offer`; live offer row locked before the decision; decision write conditional on `status='sent'` and recorded exactly once (second request → 42501); app status update conditional on `status = v_from`; engagement insert exactly-once under the app lock; any failure rolls back the offer update + all associated changes with the RPC transaction. Authorisation rules unchanged; new `system` actor allowed ONLY for `offer→expired` and only inside the revoked definer function | 0030 §6.5/§7.6/§7.7 |
| closure (`wf_set_project_status`) and application submission (`wf_apply`) could race: an application could commit after closure | both now take the SAME project row lock (`for update`); the v16.2.1 advisory lock in `wf_apply` was removed in favour of this one strategy — no lock-order inversion, so no deadlocks; if closure commits first, apply re-reads `closed` under the lock and gets 42501 | 0030 §7.3/§7.4 |
| openings were only checked at apply time, not at acceptance — concurrent acceptances could exceed `openings` | at acceptance, under the project row lock, active engagements (`onboarding` + `in progress`) must be `< openings`; otherwise the acceptance is rejected consistently (no engagement; offer AND application → `expired` once; worker notified "position filled"; RPC returns false). `completed`/`cancelled` engagements RELEASE their opening (single definition, also used by `wf_apply`). Simultaneous acceptances serialise on the project lock → openings can never be exceeded. Reducing openings never silently cancels engagements | 0030 §7.7/§7.4/§7.2 |
| verification could only be run as one identity; `SET ROLE authenticated` was implicitly relied on | three test accounts A/B/C with explicit `set local request.jwt.claims = '{"role":"authenticated","sub":"<uuid>"}'`; documentation states `SET ROLE authenticated` alone does NOT change `auth.uid()`; every test in its own savepoint, whole script ends with ROLLBACK | verification §14–16, §21–25, §29 |
| true concurrency cases cannot be proven in one SQL-editor session | marked `[2-SESSION]` / **NOT VERIFIED**; no DB test is claimed as passed | verification §30–31 |

**Still NOT verified (BLOCKED):** actual database execution of 0030, all behavioural
SQLSTATE tests and the two-session concurrency races — no authorised scratch database or
credentials exist in this session. What stands behind this review: pglast parse-only
validation (147 statements), static catalog assertions, hand review of the plpgsql
bodies, and local browser tests of the unchanged frontend.

---

# v16.2.3 delta — 0030 APPLIED (owner-executed) + pgcrypto schema synchronisation

**The agent executed no SQL and deployed nothing.** The APPLIED status and all Supabase
facts below are **owner-reported** (owner ran 0030 once in the SQL Editor of
`uvzreyitzqmncfqdkzwy` on **2026-12-20**: "Success. No rows returned."; post-apply counts:
10 tables / 2 views / 20 functions / 1 pgcrypto generator). The workspace
contained no v16.2.2.2 package (latest on disk was v16.2.2.1), so the pgcrypto fix is
applied here directly.

| Item | v16.2.3 handling | Where |
|---|---|---|
| pgcrypto schema discrepancy: DB has `extensions.gen_random_bytes(integer)`, NOT `public.gen_random_bytes` | migration 0030's single line changed to `extensions.gen_random_bytes(8)` so the packaged file matches the applied version; verified byte-identical to the v16.2.2.1 package after substituting the qualifier back — no DDL/function body/policy/grant changed; old `public.` reference not reintroduced | 0030 §6.1 (`wf_gen_ref`); verification §32 |
| APPLIED status | recorded in apply instructions (STATUS: APPLIED, do-not-rerun), deployment inventory (0030 row APPLIED + verification row), verification header (APPLIED RECORD), README, changelog; migration file itself left otherwise untouched | docs/0030-APPLY-INSTRUCTIONS.md, NEXT-SQL-DEPLOYMENT-INVENTORY.md, verification header |
| 20 vs 19 function count | 0030 creates exactly 20 distinct `wf_*` functions, ZERO overloads (14 public RPCs + 6 revoked helpers; 17 SECURITY DEFINER + 3 invokers) → live count 20 is exactly expected; earlier 19 was a miscount; all 20 signatures enumerated for row-by-row comparison | verification §8 comment + §33; QA-REPORT-v16.2.3.md §2 |
| Verification §8 expected row count | corrected comment to 20 rows / 17 `prosecdef=t` (query unchanged) | verification §8 |
| New verification sections | §32 pgcrypto schema check (function in `extensions` only, 8-byte read-only probe, migration source check) + §33 live APPLIED inventory (10/2/20) and 20-signature listing; whole file re-parsed with libpg_query: 32/32 statements OK, each also parsed individually | verification §32–33 |
| Still NOT verified | runtime RLS correctness, cross-account behaviour, concurrency (2-session), all behavioural SQLSTATE scripts — no test credentials/scratch DB; owner may now run verification §32/§33 live since 0030 is APPLIED | QA-REPORT-v16.2.3.md §4 |

Migrations 0001–0029 and all protected files remain byte-identical (cmp-verified vs the
v16.2.2.1 baseline). No migration 0031 was created — no new database change was
required.
