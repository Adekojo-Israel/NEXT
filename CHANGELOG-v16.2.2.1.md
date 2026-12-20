# CHANGELOG — NEXT v16.2.2.1 (Verification SQL Fix)

Baseline: v16.2.2 (ZIP `NEXT-v16.2.2-Workforce-Cloud-Concurrency-Hardening.zip`, sha256
`4b6acb59f0d333ff1728eb59195eb241b1ee1a61fb8c8400965b032182b56df8`, **preserved unchanged**;
extracted tree `/home/user/NEXT-v16.2.2-baseline/`). **No SQL executed. No deployment.**
Migration 0030 remains **PENDING OWNER APPLICATION**. This is a **verification-only**
correction: no application source file is touched (version strings intentionally remain
16.2.2), migrations 0001–0029 and all protected files remain byte-identical.

## Correction
- `supabase/verification/0030_workforce_cloud_verification.sql`, §26: the boolean
  assertion `… like '%for update%' and not like '%pg_advisory_xact_lock%'` had no
  left-hand expression for the `NOT LIKE` (PostgreSQL reads it as a cast to a
  non-existent type `like`, which errors at runtime). The `wf_apply` `prosrc` subquery is
  now repeated before the `NOT LIKE`, so the complete SELECT is a valid boolean
  assertion: `(subq) like '%for update%' AND (subq) NOT LIKE '%pg_advisory_xact_lock%'`.

## Validation performed (local, parse-level only)
- Whole file parsed with the genuine PostgreSQL parser (pglast / libpg_query):
  **26 statements, all parse**.
- Each of the 26 statements sliced out and parsed individually: **26/26 OK** (exactly one
  statement each).
- Parse-tree walk over all statements: **0** `A_Expr` nodes missing a left-hand
  expression, **0** `::like` casts (the fixed bug class is absent).
- All **38** catalog column references checked against the real PostgreSQL catalog
  definitions (pg_policies, pg_class, pg_namespace, pg_proc, pg_trigger,
  pg_publication_tables, pg_indexes, pg_constraint, information_schema.columns,
  information_schema.role_table_grants) — all valid; `using_expression` appears only in
  the intentional §28 self-check asserting that column does not exist.
- Migration 0030 unchanged in this release; still parses as **147 statements**.
- Regression suites re-run after the fix (no test weakened or deleted): v16.2.2 targeted
  suite **53/53 PASS**; `qa/integration-qa.py` **401/401 PASS**;
  `qa/v15-integration-crosscheck.js` **ALL PASS**; v16.2.0/v16.1.0/v16.0.0/v15.8.0 browser
  suites **50/50, 58/58, 49/49, 54/54 PASS**.
- QA report changed-file count reconciled against the real `diff -rq`
  (v16.2.1 baseline → v16.2.2): **11 modified + 2 added = 13 changed files of 176 total**.

## Explicitly NOT done / NOT verified
- Migration 0030 **not executed** (still PENDING); nothing deployed; no SQL run.
- No real PostgreSQL runtime, RLS, SQLSTATE, cross-account or concurrency testing was
  performed — no scratch database or credentials exist here. All behavioural
  expectations in the verification file remain **NOT VERIFIED** until the owner runs them.
