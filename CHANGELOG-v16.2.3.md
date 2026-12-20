# CHANGELOG — NEXT v16.2.3 (migration 0030 APPLIED-sync + pgcrypto schema fix)

Baseline: v16.2.2.1 (ZIP `NEXT-v16.2.2.1-Verification-SQL-Fix.zip`, sha256
`f53dafaf44242e3d6f4534d4ca1553b32952c260104e3041a7b2b1f6e54845e0`, extracted to
`/home/user/NEXT-v16.2.2.1-baseline/`; the ZIP is preserved unchanged).
**Note on v16.2.2.2:** no `NEXT-v16.2.2.2-*` artifacts exist in this workspace (no ZIP,
no baseline, no source mention) — the latest packaged release found on disk is
v16.2.2.1. The pgcrypto schema correction described as "v16.2.2.2" is therefore applied
here, directly in the v16.2.3 tree. **The agent executed no SQL and deployed nothing.**

## 1. Workspace/baseline reconciliation (inspected, not invented)
- Latest ZIPs on disk: v16.2.2.1 (`f53dafaf…`), v16.2.2 (`4b6acb59…`), v16.2.1, v16.2.0,
  v16.1.0 — **no v16.2.2.2 package exists**; `supabase/migrations/0030_next_workforce_cloud.sql`
  in the tree still had `public.gen_random_bytes(8)` (the pre-fix reference).

## 2. Migration 0030 — APPLIED record + pgcrypto synchronisation (no rewrite)
- The owner applied 0030 once in the Supabase SQL Editor of `uvzreyitzqmncfqdkzwy` on
  **2026-12-20**; reported result "Success. No rows returned." Post-application object check
  (owner-run): 10 `next_wf_*` tables, 2 views, 20 `wf_*` functions, 1 pgcrypto generator.
- **Single-line change in v16.2.3:** `public.gen_random_bytes(8)` →
  `extensions.gen_random_bytes(8)` in `wf_gen_ref`, so the packaged file matches the
  applied version (pgcrypto 1.3 on this project is installed in schema `extensions`;
  `public.gen_random_bytes` does not exist — owner-verified: it returned NULL).
  Verified: after this one-line substitution the file is byte-identical to the v16.2.2.1
  packaged 0030 otherwise; **no DDL, function body, policy or grant was altered**;
  the old `public.`-schema reference is not reintroduced anywhere.
- Migrations **0001–0029 byte-identical** to the v16.2.2.1 baseline (cmp-verified).
  0030 remains apply-once; DO NOT RERUN. Protected files (`src/backend-config.js`,
  `src/auth.js`, `src/cloud.js`, `supabase/functions/next-ai/index.ts`) byte-identical.
- No migration 0031 was created — no genuine new database change was required.

## 3. 20-function reconciliation (vs the earlier expectation of 19)
Migration 0030 creates **exactly 20 `wf_*` functions with 20 distinct names and zero
overloads**:
- **14 public RPCs** (granted to `authenticated`): `wf_create_project(19 args)`,
  `wf_update_project(19 args)`, `wf_set_project_status(text,text)`, `wf_apply(text,text)`,
  `wf_set_application_status(text,text,text default null)`, `wf_make_offer(text,text,text default null,text default null,text default null)`,
  `wf_respond_to_offer(text,text)`, `wf_add_milestone(text,text,date default null)`,
  `wf_set_milestone_status(uuid,text,text default null)`, `wf_submit_report(text,text,text,text default null)`,
  `wf_set_report_status(text,text)`, `wf_save_profile(14 args)`, `wf_request_verification()`,
  `wf_mark_notification_read(uuid)`.
- **6 internal helpers** (revoked from every role): `wf__transition(uuid,text,text,text)`,
  `wf_append_history(uuid,text,text,text)`, `wf_notify(uuid,text,text,text,text,text)`,
  `wf_assert_active_user()`, `wf_gen_ref()`, `wf_set_updated_at()` (trigger).
- **17 SECURITY DEFINER + 3 invokers** (`wf_set_updated_at`, `wf_gen_ref`,
  `wf_assert_active_user`); all 20 have the fixed empty `search_path`.
- Conclusion: a live `pg_proc` count of **20** for `proname LIKE 'wf_%'` is **exactly
  expected** — the earlier expectation of 19 was a miscount (one function missed in the
  tally). Not a failure, not an extra object; all 20 signatures are enumerated in
  verification §33 for row-by-row comparison against the live database.

## 4. Verification SQL (v16.2.3)
- Header records the APPLIED event (owner-executed, **2026-12-20**, "Success. No rows
  returned.", object counts) — clearly labelled owner-reported; the agent never
  executes SQL.
- §8 expectation corrected: 20 rows (not 12); 17 `prosecdef=t`, 3 invokers; all with
  fixed empty `search_path`.
- **New §32 — pgcrypto schema check:** `gen_random_bytes` exists exactly once in schema
  `extensions` with signature `(integer)` and zero rows in `public`; read-only runtime
  probe `octet_length(extensions.gen_random_bytes(8)) = 8`; `wf_gen_ref` source calls
  `extensions.gen_random_bytes(8)` and contains no `public.gen_random_bytes`.
- **New §33 — APPLIED inventory + 20-function reconciliation:** live counts
  (expect 10 tables / 2 views / 20 functions) and a full 20-signature listing
  (`proname`, identity args, `prosecdef`, `auth_can_execute`) to compare row-by-row with
  the owner's database output.
- Whole file re-validated with the genuine PostgreSQL parser (pglast/libpg_query):
  **32 statements, all parse**; each statement also parsed individually (32/32).

## 5. Documentation
- `docs/0030-APPLY-INSTRUCTIONS.md`: STATUS → **APPLIED** (owner, **2026-12-20**) with
  do-not-rerun; pre-application inspection annotated with the owner's before/after
  results; pgcrypto note.
- `NEXT-SQL-DEPLOYMENT-INVENTORY.md`: 0030 migration row added as **APPLIED** (owner,
  with reported result and post-apply counts) + 0030 verification row.
- `README.md` v16.2.3 entry; `docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md` v16.2.3 delta;
  `QA-REPORT-v16.2.3.md` with the five evidence classes.
- Version metadata bumped to **16.2.3** (`index.html` footer, `src/learn.js`,
  `src/economy.js`, `src/service-centre.js`, `src/workforce.js`, QA harnesses).

## 6. Tests
- New targeted suite `v1623_qa.py` (pglast parses 147/32; pgcrypto fix + §32/§33 +
  20-function count + APPLIED docs + protected-file byte-identity vs the v16.2.2.1
  baseline; browser checks at 16.2.3). Full regression re-run — results in
  `QA-REPORT-v16.2.3.md`. No test weakened or deleted.

## 7. Explicitly NOT done / NOT verified
- The agent executed **no SQL** and deployed nothing. All Supabase evidence in this
  release is **owner-reported** (object counts, "Success. No rows returned.",
  pgcrypto schema facts). RLS correctness, cross-account behaviour, SQLSTATE
  behaviour and concurrency safety remain **NOT VERIFIED** — no test accounts / scratch
  DB in this environment; verification §14–16/§21–25/§30–31 remain owner-run manual
  scripts.

## 8. Corrections applied in this packaging round (owner review of the v16.2.3 ZIP)
1. **0030 application date corrected to 2026-12-20** in all current application
   records: QA-REPORT-v16.2.3.md, this changelog, `docs/0030-APPLY-INSTRUCTIONS.md`,
   `NEXT-SQL-DEPLOYMENT-INVENTORY.md`, the verification-SQL APPLIED RECORD (§ header
   and §33), the README v16.2.3 entry and migration-status line, and the
   security-review delta. Unrelated historical dates untouched.
2. **Verification §8 fixed** — the query now asserts, in one aggregate: exactly 20
   `wf_*` functions, exactly 17 `prosecdef=t` (SECURITY DEFINER), exactly 3 invokers
   named `wf_assert_active_user, wf_gen_ref, wf_set_updated_at` (expected, with
   `unexpected_invokers = 0`), and `bad_search_path = 0` (all 20 have the fixed
   empty `search_path`). The incorrect "every row prosecdef = t" expectation was
   removed. No security check weakened (§9/§33 unchanged); statement count still 32.
3. **Historical instructions cleaned** — apply-instructions carry an operational
   status block ("0030 = APPLIED. DO NOT RERUN.") with all pre-application sections
   labelled [HISTORICAL — pre-application context]; README + inventory state
   0030 = APPLIED (2026-12-20). Migration 0030 NOT changed in this round;
   0001–0029 unchanged; no 0031; no SQL executed; nothing deployed.

## 9. Correction round 2 — §8 search_path representation fix (owner review of the corrected ZIP)
- **Defect:** §8 compared the `proconfig` setting to raw `'search_path='`, but PostgreSQL
  stores `set search_path = ''` as the element `search_path=""` (quoted empty
  literal), so correctly configured functions were miscounted as `bad_search_path`.
- **Fix:** §8 now requires `split_part(setting,'=',1) = 'search_path'` AND
  `split_part(setting,'=',2) = '""'` (exactly the quoted empty literal); it separately
  reports `search_path_unset` (expect 0 — unset is a FAILURE) and `bad_search_path`
  (expect 0 — any present-but-non-empty value is a FAILURE), covering all 20
  functions. The 20/17/3 (definer/invoker) assertions are preserved; no security
  check weakened. §33 listing now exposes `proconfig`; §32 (pgcrypto) inspected —
  no related issue, unchanged.
- **Regression tests:** automated predicate-logic tests for `search_path=""` (pass),
  unset (fail), `search_path=public` (fail), malformed `search_path=` (fail), and
  `search_path=""` + unrelated setting (pass), in the targeted suite and integration
  QA. Labelled logic-level: no local PostgreSQL server exists in this environment
  (client only), so no DB execution; nothing ran against Supabase. pglast: 32/32
  statements parse (whole-file and per-statement).
- Application date remains **2026-12-20**; 0030 remains APPLIED and unmodified this
  round; 0001–0029 unchanged; no 0031; no SQL executed; nothing deployed.
