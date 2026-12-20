# NEXT v16.2.3 — QA Report (migration 0030 APPLIED-sync + pgcrypto schema fix)

**Release:** v16.2.3. **Date:** 2026-12-14 (Africa/Lagos). Project: `next-nigeria`,
Supabase ref `uvzreyitzqmncfqdkzwy`.
**Baseline preserved:** v16.2.2.1 ZIP `NEXT-v16.2.2.1-Verification-SQL-Fix.zip` (sha256
`f53dafaf44242e3d6f4534d4ca1553b32952c260104e3041a7b2b1f6e54845e0`, re-verified
unchanged) + extracted tree `/home/user/NEXT-v16.2.2.1-baseline/`; v16.2.2 / v16.2.1 /
v16.2.0 / v16.1.0 ZIPs + baselines also unchanged.
**Workspace reconciliation (inspected, not invented):** no `NEXT-v16.2.2.2-*` artifact
exists anywhere on disk (no ZIP, no baseline, no source mention); the latest packaged
release was **v16.2.2.1**, and its migration 0030 still contained the pre-fix
`public.gen_random_bytes(8)` reference. The pgcrypto schema correction described as
"v16.2.2.2" is therefore applied here, directly in the v16.2.3 tree.
**The agent executed no SQL and deployed nothing.**

## 1. Migration 0030 — status and the single synchronising change
- **APPLIED (owner-executed):** the owner ran `0030_next_workforce_cloud.sql` once in the
  Supabase SQL Editor of `uvzreyitzqmncfqdkzwy` on **2026-12-20**; reported result
  **"Success. No rows returned."** Post-application object check (owner-run):
  **10 `next_wf_*` tables, 2 views, 20 `wf_*` functions, 1 pgcrypto generator**
  (`extensions.gen_random_bytes`). This is **owner-reported evidence**, recorded in
  `docs/0030-APPLY-INSTRUCTIONS.md`, `NEXT-SQL-DEPLOYMENT-INVENTORY.md`, the verification
  header (APPLIED RECORD) and the README. DO NOT RERUN.
- **v16.2.3 change to 0030 (exactly one line):** `public.gen_random_bytes(8)` →
  `extensions.gen_random_bytes(8)` in `wf_gen_ref`, because on this project pgcrypto
  1.3 is installed in schema `extensions` and `public.gen_random_bytes` does not exist
  (owner-verified: returned NULL; `extensions.gen_random_bytes(integer)` exists, owner
  postgres, EXECUTE granted, 8-byte execution test OK). After this substitution the
  file is **byte-identical to the v16.2.2.1 packaged 0030 otherwise** (asserted by an
  automated check: replace `extensions.`→`public.` and compare bytes). No DDL, function
  body, policy, grant or trigger changed after application; the old `public.`-schema
  reference is not reintroduced anywhere in the package.
- Migrations **0001–0029 byte-identical** to the v16.2.2.1 baseline (cmp-verified).
  Protected files (`src/backend-config.js`, `src/auth.js`, `src/cloud.js`,
  `supabase/functions/next-ai/index.ts`) byte-identical. **No migration 0031 created** —
  no genuine new database change was required.

## 2. The 20-function investigation (reconciled against migration 0030)
Migration 0030 creates **exactly 20 `wf_*` functions — 20 distinct `proname`s, ZERO
overloads** (each name created exactly once, verified by parsing every
`create or replace function public.wf…` block and extracting name/args/returns):
- **14 public RPCs** (granted to `authenticated`): `wf_create_project`, `wf_update_project`,
  `wf_set_project_status(text,text)`, `wf_apply(text,text)`,
  `wf_set_application_status(text,text,text default null)`,
  `wf_make_offer(text,text,text,text,text)`, `wf_respond_to_offer(text,text)`,
  `wf_add_milestone(text,text,date default null)`,
  `wf_set_milestone_status(uuid,text,text default null)`,
  `wf_submit_report(text,text,text,text default null)`,
  `wf_set_report_status(text,text)`, `wf_save_profile(14 args)`,
  `wf_request_verification()`, `wf_mark_notification_read(uuid)`.
- **6 internal helpers** (revoked from every role): `wf__transition(uuid,text,text,text)`,
  `wf_append_history(uuid,text,text,text)`, `wf_notify(uuid,text,text,text,text,text)`,
  `wf_assert_active_user()`, `wf_gen_ref()`, `wf_set_updated_at()` (trigger).
- **17 SECURITY DEFINER + 3 invokers** (`wf_set_updated_at`, `wf_gen_ref`,
  `wf_assert_active_user`); all 20 have the fixed empty `search_path`.
- **Conclusion:** the live count of **20 is exactly what the migration creates** — the
  earlier expectation of 19 was a **miscount** (one function missed in the tally), not an
  extra/overloaded object and not a failure. Verification §33 lists all 20 signatures
  (`proname`, identity args, `prosecdef`, `auth_can_execute`) for row-by-row comparison
  with the owner's database output.

## 3. Verification SQL (v16.2.3) — full-file validation
- Header now records the APPLIED event (owner-reported). §8 expectation corrected to
  **20 rows / 17 `prosecdef=t`** (the §8 query itself is unchanged). New **§32**
  (pgcrypto: `gen_random_bytes` exactly once in schema `extensions` with signature
  `(integer)`, zero rows in `public`, read-only probe
  `octet_length(extensions.gen_random_bytes(8)) = 8`, `wf_gen_ref` source uses
  `extensions.gen_random_bytes(8)` and no `public.gen_random_bytes`) and **§33**
  (live APPLIED inventory: expect 10 tables / 2 views / 20 functions + full
  20-signature listing).
- **Genuine PostgreSQL parser (pglast / libpg_query), whole file: 32 statements, all
  parse OK.** Each of the 32 statements was also sliced out and parsed individually:
  **32/32 OK, exactly one statement each.** Expression walk: 0 `A_Expr` without a
  left-hand operand, 0 `::like`-style bogus casts. Catalog references re-checked
  against real PostgreSQL definitions (pg_policies `qual` etc.) — all valid.
- Migration 0030 re-parsed after the one-line fix: **147 statements OK**.

## 4. Evidence classes (required split)
| Class | Items |
|---|---|
| **Verified directly in Supabase (owner-run; reported by the owner, not executed by the agent)** | 0030 application "Success. No rows returned."; pre-apply inspection (no `next_wf_*`/`wf_*` objects; `profiles` + `is_next_admin()` present); post-apply counts 10 tables / 2 views / 20 functions / 1 pgcrypto generator; pgcrypto 1.3 in schema `extensions`, `public.gen_random_bytes` NULL, EXECUTE granted, 8-byte execution test |
| **Verified by static inspection** | 0030 one-line pgcrypto diff (byte-compare vs v16.2.2.1 package after substitution); 20-function enumeration vs migration source (0 overloads); migrations 0001–0029 and protected files byte-identical (cmp); verification SQL 32-statement parse + per-statement parse + expression walk + catalog column check; pglast 147 on 0030; `node --check` on all touched JS |
| **Verified by automated tests (local, executed this session)** | v16.2.3 targeted suite **60/60 PASS**; `qa/integration-qa.py` **407/407 PASS**; `qa/v15-integration-crosscheck.js` **ALL PASS**; v16.2.0/v16.1.0/v16.0.0/v15.8.0 browser suites **50/50, 58/58, 49/49, 54/54 PASS** (re-pinned to 16.2.3; no test weakened or deleted — one historical harness marker phrase was restored in a §8 comment while the query stayed identical) |
| **NOT VERIFIED** | Complete RLS correctness at runtime; actual cross-account behaviour (owner↔worker flows); concurrency safety (2-session races); all behavioural SQLSTATE expectations in verification §14–16/§21–25/§30–31; live execution of verification §32/§33 by the agent (the owner may now run them live since 0030 is APPLIED) |
| **Blocked pending additional testing** | Two-account (A/B/C) behavioural tests — need authorised test credentials; true parallel-session concurrency tests; live `supabase_migrations.schema_migrations` confirmation by the owner |

The Supabase evidence above confirms **object counts and the pgcrypto schema**, not
complete RLS correctness, cross-account behaviour or concurrency safety. No such test
is claimed as passed.

## 5. Changed files vs v16.2.2.1 baseline (from real `diff -rq`)
Modified: `supabase/migrations/0030_next_workforce_cloud.sql` (one line),
`supabase/verification/0030_workforce_cloud_verification.sql`, `index.html`, `src/learn.js`,
`src/economy.js`, `src/service-centre.js`, `src/workforce.js`, `qa/integration-qa.py`,
`qa/v15-integration-crosscheck.js`, `README.md`, `docs/0030-APPLY-INSTRUCTIONS.md`,
`NEXT-SQL-DEPLOYMENT-INVENTORY.md`, `docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md`.
Added: `CHANGELOG-v16.2.3.md`, `QA-REPORT-v16.2.3.md` (this file).
Exact list produced by `diff -rq /home/user/NEXT-v16.2.2.1-baseline /home/user/NEXT`.

## 6. Release packaging
- ZIP: `/home/user/NEXT-v16.2.3-Workforce-Cloud-APPLIED-Sync.zip` with
  `SHA256SUMS-v16.2.3.txt` (tree) and `SHA256SUMS-v16.2.3-ZIP.txt` (ZIP sha256).
  Integrity verified by extract → `diff -r` (byte-identical) → `sha256sum -c` (all OK).
- All prior ZIPs re-hashed unchanged (v16.2.2.1 `f53dafaf…`, v16.2.2 `4b6acb59…`,
  v16.2.1 `53edf8a3…`, v16.2.0 `debdd402…3858`, v16.1.0 `f98a4901…39cf`).

---

## 7. Corrections applied in this packaging round (owner review of the v16.2.3 ZIP)
1. **Application date corrected to 2026-12-20** in every current 0030 application record:
   this report (§1), `CHANGELOG-v16.2.3.md`, `docs/0030-APPLY-INSTRUCTIONS.md`,
   `NEXT-SQL-DEPLOYMENT-INVENTORY.md`, the verification-SQL header (APPLIED RECORD)
   and §33, the README v16.2.3 entry, and the security-review delta. Unrelated
   historical dates (release dates, the 0022/0023/0025 records) were NOT altered.
2. **Verification §8 fixed:** the query now returns an aggregate that distinguishes
   exactly **20** `wf_*` functions = **17 SECURITY DEFINER** + **3 SECURITY INVOKER**
   (`wf_set_updated_at()`, `wf_gen_ref()`, `wf_assert_active_user()` — expected
   invokers, not security failures; `unexpected_invokers` must be 0) and asserts
   **all 20** have the fixed empty `search_path` (`bad_search_path = 0`). The old
   "every row prosecdef = t" expectation is gone; no security check was weakened —
   §9 (execute grants) and §33 (per-function listing) are unchanged. Statement count
   remains 32; whole-file + per-statement pglast parse re-run (32/32 OK).
3. **Historical pre-application wording cleaned:** `docs/0030-APPLY-INSTRUCTIONS.md`
   now carries an operational status block ("0030 = APPLIED. DO NOT RERUN.") and its
   numbering / pre-application-inspection / apply sections are labelled
   **[HISTORICAL — pre-application context]**; the README migration-status section and
   the inventory status summary now state 0030 = APPLIED (owner, 2026-12-20). Migration
   0030 itself was NOT modified in this round (still byte-identical to the applied
   version apart from the previously documented single pgcrypto qualifier line);
   migrations 0001–0029 remain byte-identical; no 0031 created; no SQL executed; no
   deployment.

---

## 8. Correction round 2 — §8 search_path representation fix (owner review of the corrected ZIP)
**Defect found:** the §8 predicate compared the extracted `pg_proc.proconfig` setting
against the raw string `'search_path='`. PostgreSQL actually stores
`set search_path = ''` in `proconfig` as the array element **`search_path=""`**
(the empty string serialised as a quoted empty literal — observed on this project as
`{"search_path="""}`), so correctly configured functions were miscounted as
`bad_search_path`.
**Fix:** §8 now parses each proconfig element with
`split_part(setting, '=', 1) = 'search_path'` and requires the value to be exactly
`'""'` (the quoted empty literal). It reports **three** search_path outcomes so all
20 functions are checked explicitly: `search_path_unset` (no proconfig element →
**FAILURE**, expect 0), `bad_search_path` (present but not exactly `""` →
**FAILURE**, expect 0), and implicitly valid (`search_path=""`). The
20-function / 17-SECURITY-DEFINER / 3-named-invoker (`wf_set_updated_at`,
`wf_gen_ref`, `wf_assert_active_user`) checks are preserved unchanged; no security
assertion was weakened. §33's per-function listing now also exposes `proconfig`
(`p.proconfig as function_config`) so each function's raw config is visible row by
row. §32 (pgcrypto schema) was inspected and has no related issue — unchanged.
**Automated regression tests for the three representations** (added to the targeted
suite and integration QA): `search_path=""` → pass; unset (`proconfig` NULL/empty) →
flagged `search_path_unset`; `search_path=public` → flagged `bad_search_path`; plus
`search_path=` (malformed raw empty) → flagged, and `search_path=""` alongside an
unrelated setting → pass. **Evidence class: predicate-logic tests + pglast parse —
NOT database execution** (only the PostgreSQL *client* is installed here, no server,
so no local scratch DB was possible; nothing ran against Supabase).
Verification SQL re-validated: **32 statements, whole-file and per-statement pglast
parse 32/32 OK**, 0 expression defects. Application date remains **2026-12-20**;
migration 0030 remains APPLIED and was **not modified** in this round (still
byte-identical to the applied version apart from the previously documented single
`extensions.gen_random_bytes(8)` line); 0001–0029 byte-identical; no 0031; no SQL
executed; no deployment.
