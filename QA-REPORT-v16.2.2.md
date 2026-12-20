# NEXT v16.2.2 — QA Report (migration-0030 concurrency hardening + verification-SQL catalog fixes)

**Release:** v16.2.2 on the v16.2.1 SPA. **Date:** 2026-12-14 (Africa/Lagos).
**Baseline preserved:** v16.2.1 ZIP `/home/user/NEXT-v16.2.1-Workforce-Cloud-Security-Corrections.zip` (sha256 `53edf8a332a7b56712569e4abe1f1a5eb26ecd22a8a8530ecf0de7e7531907c2`, **re-verified unchanged**) + extracted tree `/home/user/NEXT-v16.2.1-baseline/` (174 files). v16.2.0 ZIP (`debdd402…3858`) and v16.1.0 ZIP (`f98a4901…39cf`) also preserved untouched.
**Nothing was executed against Supabase; nothing was deployed. Migration 0030 remains PENDING** (never applied → corrected in place). Migrations 0001–0029 and protected files (`src/backend-config.js`, `src/auth.js`, `src/cloud.js`, `supabase/functions/next-ai/index.ts`) are **byte-identical** to the v16.2.1 baseline (checked by `diff -rq`/`cmp` and inside the v16.2.2 suite).

## 1. Exact changes (vs v16.2.1 baseline)
### `supabase/migrations/0030_next_workforce_cloud.sql` (pglast: 147 statements, PARSE OK)
1. **Global lock order PROJECT → APPLICATION → OFFER** (`select … for update`) in `wf__transition`, `wf_make_offer`, `wf_respond_to_offer`, and the project row in `wf_apply`, `wf_set_project_status`, `wf_update_project`. No lock-order inversion → no deadlocks; `FOR UPDATE` under READ COMMITTED re-reads the latest committed row after waiting.
2. **Offer decisions race-safe:** `wf_make_offer` locks project → app → live offer row (concurrent live offer → 23505, backed by the partial unique index). `wf_respond_to_offer` locks project → app → **live offer row**; a second request for an already-decided offer finds no `sent` row → 42501; the decision write is conditional (`where id = o.id and status = 'sent'`) and recorded **exactly once**; any failed transition rolls back the offer update and all associated changes with the RPC transaction.
3. **Conditional status update** in `wf__transition`: `where id = p_app_id and status = v_from` (else 42501) — application status changes are conditional on the expected previous status. Engagement insert remains exactly-once (`on conflict (application_id) do nothing`) under the app row lock; history/notification writes serialise on the same locks → no duplicate history rows or notifications. Authorisation rules unchanged; new `system` actor allowed only for `offer → expired` and only inside the revoked definer function (no client can invoke it).
4. **Closure vs apply coordination:** `wf_set_project_status` locks the project row first; `wf_apply` uses the **same project row lock** (v16.2.1 advisory lock removed — one consistent strategy). If closure commits first, a concurrent apply re-reads `closed` under the lock → 42501; if apply commits first, closure cancels the new pre-acceptance application. A project can never accept an application after closure has committed.
5. **Openings enforced at acceptance:** under the project row lock, count engagements with status `('onboarding','in progress')` — **an opening is consumed only by an active engagement; `completed`/`cancelled` release it** (same definition in `wf_apply`, which now counts engagements). If `active >= openings`, acceptance is rejected consistently: no engagement, offer AND application both → `expired` (new system transition `offer→expired`; `expired` added to the offers CHECK), worker notified in-app ("Offer cannot be accepted … position(s) filled"), RPC returns `false` (no raise, so the required notification persists). Simultaneous acceptances serialise on the project lock → openings can never be exceeded. Reducing `openings` in `wf_update_project` never silently cancels existing engagements (documented in code).

### `supabase/verification/0030_workforce_cloud_verification.sql` (pglast: 26 statements, PARSE OK)
- `pg_policies.using_expression` → **`qual`** (the real catalog column) in all §18 queries; new **§28** self-check asserts `pg_policies` has `qual` and has **no** `using_expression` column; every other catalog reference re-validated against actual PostgreSQL definitions.
- Brittle `like 'wf\_%' escape '\'` → `left(p.proname, 3) = 'wf_'` (§8/§9).
- Nine-char sample ref `KQ2M9RT7Z` → 8-char `KQ2M9RT7`; §28 asserts `wf_gen_ref` returns exactly 8 chars.
- New **§26–§31**: static assertions for lock order / conditional updates / openings+expiry path; **three test accounts A/B/C** with explicit `set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-of-A/B/C>"}'` switching — the file states `SET ROLE authenticated` alone does **NOT** change `auth.uid()`; every behavioural test in its own SAVEPOINT…ROLLBACK TO SAVEPOINT, whole script ends with ROLLBACK; manual concurrency script (§30–31) with expected SQLSTATEs 42501/23505 and two-session races labelled `[2-SESSION]` / **NOT VERIFIED**.

### Version bumps + docs
- 16.2.1 → **16.2.2** in `index.html` footer, `src/learn.js`, `src/economy.js`, `src/service-centre.js`, `src/workforce.js`; `qa/integration-qa.py` (+8 v16.2.2 checks), `qa/v15-integration-crosscheck.js`, `.cache` harnesses re-pinned; `README.md` v16.2.2 entry; `CHANGELOG-v16.2.2.md`; v16.2.2 delta table appended to `docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md`.

## 2. Test results — actual, executed locally this session
| Suite | Result |
|---|---|
| New targeted v16.2.2 suite (`/home/user/.cache/v1622_qa.py`): pglast parses (147 / 26 stmts); static assertions for lock order, conditional updates, openings rule, expiry path, `qual` column, 8-char refs, 3-account JWT docs, NOT VERIFIED labels; protected files + 0001–0029 byte-identical to v16.2.1 baseline; in-browser `listMyApplications` against DB-shaped rows (refs/title/status/history/offer, no uuid leak); footer/learn 16.2.2; LOCAL badge; MOCK LIVE badge; zero unexpected console errors | **53/53 PASS** |
| `qa/integration-qa.py` | **401/401 PASS** |
| `qa/v15-integration-crosscheck.js` | **ALL PASS** |
| v16.2.0 / v16.1.0 / v16.0.0 / v15.8.0 browser suites (re-pinned to 16.2.2) | **50/50, 58/58, 49/49, 54/54 PASS** |
| `node --check` `src/*.js` | **OK** |
| `diff -rq` vs `/home/user/NEXT-v16.2.1-baseline` | only the intended files differ (see §3); protected files + 0001–0029 identical |
| v16.2.1 / v16.2.0 / v16.1.0 ZIP sha256 re-check | unchanged (`53edf8a3…`, `debdd402…3858`, `f98a4901…39cf`) |

## 3. Files changed vs v16.2.1 baseline
**Reconciled count (verified by `diff -rq NEXT-v16.2.1-baseline NEXT`): 13 changed files of 176 total = 11 modified + 2 added.**
Modified (11): `supabase/migrations/0030_next_workforce_cloud.sql`, `supabase/verification/0030_workforce_cloud_verification.sql`, `index.html`, `src/learn.js`, `src/economy.js`, `src/service-centre.js`, `src/workforce.js`, `qa/integration-qa.py`, `qa/v15-integration-crosscheck.js`, `README.md`, `docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md`.
Added (2): `CHANGELOG-v16.2.2.md`, `QA-REPORT-v16.2.2.md` (this file).
No application rebuild; `src/workforce-cloud.js` unchanged in this release.

## 4. Validation classes — honest split
- **Static validation (VERIFIED locally):** pglast parse of both SQL files; static catalog/source assertions (incl. the v16.2.2 suite and integration-qa checks above); protected-file byte-identity; `diff -rq`.
- **Mocked browser tests (VERIFIED locally, MOCK-labelled):** LOCAL-mode boot/regression and the stubbed-client `listMyApplications` mapping + LIVE/LOCAL badge checks in real Chromium. These prove client-side behaviour only, not database behaviour.
- **Real PostgreSQL tests: NOT VERIFIED.** No authorised scratch database, no test credentials and no local postgres exist in this environment, so **no SQL was executed**: migration 0030 was not applied; the §21–31 behavioural scripts (expected SQLSTATEs 42501/23505, the openings-at-acceptance rejection, the closure-vs-apply race, duplicate-decision 42501, two-session concurrency cases marked `[2-SESSION]`) are **NOT VERIFIED** and are not claimed as passed. plpgsql bodies are hand-reviewed only. No deployment; no emails/SMS/push; verification badge still server-only.

## 5. Release packaging
- ZIP: `/home/user/NEXT-v16.2.2-Workforce-Cloud-Concurrency-Hardening.zip` (176 files) with `SHA256SUMS-v16.2.2.txt` (tree) and `SHA256SUMS-v16.2.2-ZIP.txt` (ZIP). Verified by extracting to a scratch dir and running `diff -r` + `sha256sum -c` — byte-identical.
- v16.2.1 ZIP + `/home/user/NEXT-v16.2.1-baseline/`, v16.2.0 ZIP + baseline, v16.1.0 ZIP + baseline all remain untouched and separately preserved.

---

# v16.2.2.1 addendum — Verification SQL Fix (verification-only correction; no source changes)

**Date:** 2026-12-14 (Africa/Lagos). The v16.2.2 ZIP is preserved **unchanged** (sha256
`4b6acb59f0d333ff1728eb59195eb241b1ee1a61fb8c8400965b032182b56df8`); the correction is
released separately as `NEXT-v16.2.2.1-Verification-SQL-Fix.zip` with the v16.2.2 tree
extracted to `/home/user/NEXT-v16.2.2-baseline/` for diffing. Application version strings
intentionally remain 16.2.2 — this release changes **no application source**.

1. **§26 fix** in `supabase/verification/0030_workforce_cloud_verification.sql`: the
   expression `like '%for update%' and not like '%pg_advisory_xact_lock%'` had no left-hand
   expression for the second `NOT LIKE` (PostgreSQL's parser reads it as
   `NOT ('%pg_advisory_xact_lock%')::like` — a cast to a non-existent type `like`, which
   fails at runtime). The `wf_apply` prosrc subquery is now **repeated before the NOT
   LIKE**, making the assertion a proper boolean: `(subq) like '%for update%' and (subq) not like '%pg_advisory_xact_lock%'`.
2. **Whole-file validation** (genuine PostgreSQL parser, pglast/libpg_query): the complete
   verification file parses as **26 statements**; each of the 26 statements was also sliced
   out and parsed individually (26/26 OK, exactly one statement each); a parse-tree walk
   found **0** `A_Expr` nodes without a left-hand expression and **0** `::like` casts;
   all **38** catalog column references were checked against the real PostgreSQL catalog
   definitions (pg_policies `qual`/`cmd`/…, pg_class, pg_proc, pg_trigger,
   pg_publication_tables, pg_indexes, pg_constraint, information_schema) — all valid;
   `using_expression` appears only inside the intentional §28 self-check that asserts the
   column does NOT exist. Migration 0030 still parses as 147 statements.
3. **Changed-file count reconciled** (see §3 above): 11 modified + 2 added = 13 of 176.
4. **Regression suites re-run after the fix (newly executed, same expected results as
   v16.2.2):** v16.2.2 targeted suite 53/53 PASS; `qa/integration-qa.py` 401/401 PASS;
   `qa/v15-integration-crosscheck.js` ALL PASS; v16.2.0/v16.1.0/v16.0.0/v15.8.0 browser
   suites 50/50, 58/58, 49/49, 54/54 PASS. No test was weakened or deleted.
5. **Migration 0030 remains PENDING — no SQL was executed, nothing was deployed.** All
   database behaviour (RLS, SQLSTATE, cross-account, concurrency) remains **NOT VERIFIED**
   exactly as in the v16.2.2 report; this correction is parse-level only.
