# QA REPORT — NEXT v14.37.0 (Public project tracking)

**Scope:** static/offline QA of the v14.37.0 changes only. **No SQL was
executed, no migration was applied, and no live Supabase/browser test was
run.** Migration 0026 is **PENDING USER APPLICATION** by the owner in the
dedicated `next-nigeria` project (`uvzreyitzqmncfqdkzwy`); live verification of
0026 remains outstanding and is not claimed here.

## Results

- `node --check` on all 11 `src/*.js` files: **PASS** (incl. new
  `project-tracking.js`).
- Integration QA (`qa/integration-qa.py`): **266/266 PASS, 0 FAIL**
  (baseline-diff anchors still pass; migration inventory now 0001–0026;
  footer version 14.37.0).
- Smoke suites: **11/11 ALL PASS** — including the new
  `qa/project-tracking-smoke.js` **20/20 PASS**.
- ZIP integrity: rebuilt `NEXT-v14.36.0-Community-Social-Feed.zip` →
  v14.37.0 package, `unzip -t` clean (see chat report for sha256).

## What the tests actually assert (v14.37.0)

- 0026 migration: PENDING USER APPLICATION, forward-only, project-scoped,
  never WELLCOME, never rerun 0001–0025; both tables created; RLS
  enable+force on both; owner UPDATE pins `status` (self-subquery); admin-only
  status via `is_next_admin()`; updates table has no UPDATE policy and no
  UPDATE grant; anon revoked; inserts pinned (`status='announced'`,
  `kind='update'`); guarded realtime; security-definer status-change trigger
  with revoked execute.
- 0026 verification SQL: SELECT-only (code-stripped scan), ≥8 `-- expect`
  assertions, covers both tables, re-asserts 0025 comment hardening, WELLCOME
  guard.
- Wiring: `index.html` nav item + module script + version; `app.js` pageTitles /
  views / three access lists; `cloud.js` exports + safety invariants (status
  rejected in `updateProject`, `status:'announced'` in `createProject`,
  `author_id` never selected on update reads); `project-tracking.js` module
  (NEXT_PROJECTS_PAGE, 42P01 pending-migration path, forms, actions).
- Smoke (real module + mock client): exact PostgREST operations for
  list/get/create/update/status/timeline/delete; PJ- reference; clamped
  progress; client-side validation before any request; 42P01 propagation.

## Honest outstanding items (NOT RUN)

- Owner application of migration 0026 (once) + read-only verification script
  §1–§8 + the savepoint-safe rolled-back live matrix in
  `docs/0026-APPLY-INSTRUCTIONS.md` (owner status change appends a
  `status_change` row; forged `kind='status_change'` client insert denied;
  UPDATE on timeline denied 42501).
- Live two-account RLS behaviour of the new tables.
- All pre-existing outstanding live items from QA-REPORT-v14.33.0 /
  NEXT-SQL-DEPLOYMENT-INVENTORY.md remain as recorded there.
