# NEXT v16.2.1 — QA Report (Workforce cloud security corrections)

**Release:** v16.2.1 on the v16.2.0 SPA. **Date:** 2026-12-14 (Africa/Lagos).
**Baseline preserved:** v16.2.0 ZIP `/home/user/NEXT-v16.2.0-Workforce-Cloud.zip` (sha256 `debdd4023ef08063e3231cf0ff9ca127584d780c0d3cb4e9f387cb9d2dce3858`, **re-verified unchanged this session**) + extracted tree `/home/user/NEXT-v16.2.0-baseline/` (172 files). v16.1.0 ZIP `NEXT-v16.1.0-Platform-Expansion.zip` (sha256 `f98a49010b05f044c967af8d314d0d7223bd484e17f9dc57003bf2d3943d39cf`) also preserved.

## 1. Scope — targeted corrections to the v16.2.0 package only
v16.2.1 changes **14 of 174 files** vs the v16.2.0 baseline (13 modified + 2 added). No SQL was executed; migration `0030` is still **PENDING** (never applied), so it was corrected **in place**. Migrations `0001–0029` and the protected files (`src/backend-config.js`, `src/auth.js`, `src/cloud.js`, `supabase/functions/next-ai/index.ts`) are **byte-identical** to the v16.2.0 baseline (verified by `diff -rq` and by an explicit byte-identity check inside the v16.2.1 suite). Nothing was deployed.

## 2. Exact corrections made

### `supabase/migrations/0030_next_workforce_cloud.sql` (pglast: 147 statements, PARSE OK)
1. **Offer lifecycle in the status-transition map** (`wf_set_application_status`):
   - owner: `shortlisted → offer`, `interview/assessment → offer` added; `offer → rejected / cancelled / expired` retained;
   - worker: `offer → accepted`, `offer → declined` added;
   - guard: the owner can **no longer** reach `offer` by calling `wf_set_application_status` directly — the function refuses with "use `wf_make_offer`, not by setting status directly". Only `wf_make_offer` creates offers (owner-only, intended worker only).
2. **Acceptance creates exactly one engagement**: the engagement insert keeps `on conflict (application_id) do nothing` — acceptance (and any re-run) yields exactly one `next_wf_engagements` row; a decline creates none.
3. **Milestone visibility**: `next_wf_milestones` and `next_wf_milestone_history` SELECT policies no longer read a `published`-style status — visible only to the **project owner**, the **engaged worker** (`next_wf_engagements` lookup), and `is_next_admin()` authorised admins.
4. **`wf_set_project_status` closure**: closing a project now cancels only pre-acceptance applications (`submitted / received / under review / shortlisted / interview/assessment / offer`) and **withdraws live offers** (`status='withdrawn'`); accepted / onboarding / in-progress / completed engagements are **preserved** — closing prevents new applications but never terminates accepted work unless an explicit authorised cancellation RPC is used. History appended + counterparty notified.
5. **Concurrency / duplicates**: `wf_apply` takes `pg_advisory_xact_lock(hashtext('wf_apply:'||project_id))` so simultaneous duplicate applications serialise (partial unique index still rejects the second with 23505); opening limits re-checked under the lock.
6. **Public reference integrity**: `next_wf_applications.project_reference text not null` added and snapshotted from `projects.reference_code` at apply time, so a worker's application history always resolves the **public 8-char project ref**, never the internal uuid.
7. **`wf_make_offer` now notifies the worker** (in-app only), so offer/accept/decline counterparty notifications are consistent and both app + offer histories record every transition exactly once.

### `src/workforce-cloud.js` (node --check OK)
- `mapApplication` keeps the internal uuid **only** in `projectUuid` (internal field), exposes `project_reference` / `projectRef` (public 8-char ref), resolves `projectTitle`/`projectStatus` via `next_wf_projects.in('reference_code', refs)` with an honest `Project <ref>` fallback, embeds `next_wf_offers` (status/terms/compensation/decidedAt) and the append-only history. `APP_COLS` includes `project_reference` + offers; embedded applications in `listMyProjects` get the public ref. **No internal uuid is ever exposed as a public reference.**
- Bug found and fixed by the v16.2.1 browser test: the title-resolution pass read `a.project_reference` on the already-mapped object (which carries `projectRef`), so titles fell back to "Project unavailable"; it now reads `a.projectRef || a.project_reference`.

### `supabase/verification/0030_workforce_cloud_verification.sql` (pglast: 22 statements, PARSE OK)
- Extended with **§17–20** (read-only catalog assertions, LIKE-based on `pg_policies`/DDL: transition-map entries, engagement-once, milestone policy restriction, closure semantics, advisory lock, `project_reference` column) and **§21–25** (manual savepoint/ROLLBACK regression script with expected SQLSTATEs **42501 / 23505**): offer create/accept/decline succeed; unrelated user cannot accept (42501); engagement created exactly once; milestone evidence private; worker app history resolves the project by public ref; closure preserves accepted work; closed projects reject new applications. Static checks are labelled **static/parse-only**; DB execution is labelled **requires owner run**.

### Version bumps + docs
- `index.html` footer, `src/learn.js`, `src/economy.js`, `src/service-centre.js`, `src/workforce.js` eyebrows/headers → **16.2.1**; `qa/integration-qa.py` (+7 v16.2.1 checks), `qa/v15-integration-crosscheck.js`, and the `.cache` harnesses re-pinned; `README.md` v16.2.1 entry prepended (v16.2.0 marked previous); `CHANGELOG-v16.2.1.md` added; `docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md` appended with a v16.2.1 delta table.

## 3. Test results (all executed locally this session — actual results)
| Suite | Result |
|---|---|
| New targeted v16.2.1 suite (`/home/user/.cache/v1621_qa.py`) | **38/38 PASS** — pglast parse (147 / 22 stmts) + static assertions on the corrected migration & verification SQL (offer map entries, direct-offer guard, engagement exactly-once, milestone/history policies, closure semantics, advisory lock, `project_reference`, RLS forced on all 10 tables, PENDING marker retained); protected files + migrations 0001–0029 **byte-identical to v16.2.0 baseline**; footer/economy/learn version 16.2.1; LOCAL badge when signed out; **MOCK** stubbed-client browser test of `listMyApplications` against realistic DB-shaped rows (uuid `project_id` + `project_reference`): app ref `KQ2M9RT7`, project ref `PJK7M2Q9` (public ref, not the uuid), title resolved ("School mural"), status `offer`, 3-entry ordered history, embedded offer (sent/terms/comp), `projectUuid` internal-only, no uuid leak, honest fallback for a hidden project; **MOCK** LIVE badge with stubbed available probe; back to LOCAL after reload; zero unexpected console/page errors |
| `qa/integration-qa.py` | **393/393 PASS** |
| `qa/v15-integration-crosscheck.js` | **ALL PASS** |
| v16.2.0 browser suite (re-pinned) | **50/50 PASS** |
| v16.1.0 browser suite (re-pinned) | **58/58 PASS** |
| v16.0.0 browser suite (re-pinned) | **49/49 PASS** |
| v15.8.0 browser suite (re-pinned) | **54/54 PASS** |
| `node --check` `src/workforce-cloud.js` (and all `src/*.js` in prior runs) | **OK** |
| pglast parse | migration 0030: **147 stmts OK**; verification: **22 stmts OK** (parse-only — plpgsql bodies hand-reviewed, not runtime-verified) |
| `diff -rq` vs `/home/user/NEXT-v16.2.0-baseline` | exactly the 14 files listed in §5 below; everything else byte-identical |
| v16.2.0 ZIP sha256 re-check | `debdd4023ef08063e3231cf0ff9ca127584d780c0d3cb4e9f387cb9d2dce3858` — **unchanged, v16.2.0 preserved** |

## 4. Verified vs blocked — honest split
**VERIFIED (local, this session):** everything in §3 — all suites above were actually run and passed; the corrected migration/verification SQL parse and contain the required controls; the mapper behaviour was exercised in a real Chromium page against DB-shaped stub rows (still a **MOCK** client — it proves client-side mapping, not database behaviour); protected files and 0001–0029 untouched; no SQL executed; no deployment.
**BLOCKED / NOT VERIFIED:** applying or executing migration 0030 (still PENDING); the §21–25 behavioural SQLSTATE tests and any RLS enforcement test (no owner credentials, no scratch database, no local postgres — parse-only + hand review); live migration-history inspection; the real two-account cross-account workflow (owner → worker discover/apply/offer/accept/engagement/milestones) — implemented but **not tested against the live database**; owner/worker/unrelated milestone-visibility DB tests. No cross-account, email/SMS/push, payment, or verification-badge behaviour is claimed. WhatsApp/SMS/voice channels are NOT CONNECTED.

## 5. Exact files changed vs v16.2.0 baseline (174 files total in v16.2.1)
Modified (13): `README.md`, `docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md`, `index.html`, `qa/integration-qa.py`, `qa/v15-integration-crosscheck.js`, `src/economy.js`, `src/learn.js`, `src/service-centre.js`, `src/workforce-cloud.js`, `src/workforce.js`, `supabase/migrations/0030_next_workforce_cloud.sql`, `supabase/verification/0030_workforce_cloud_verification.sql`.
Added (2): `CHANGELOG-v16.2.1.md`, `QA-REPORT-v16.2.1.md` (this file).
Untouched: all 0001–0029 migrations, protected files, and every other v16.2.0 file (byte-identical, `diff -rq`).

## 6. Release packaging
- ZIP: `/home/user/NEXT-v16.2.1-Workforce-Cloud-Security-Corrections.zip` (174 files) with `SHA256SUMS-v16.2.1.txt` (tree) and `SHA256SUMS-v16.2.1-ZIP.txt` (ZIP). Verified by extracting to a scratch dir and running `diff -r` + `sha256sum -c` — **byte-identical**.
- v16.2.0 ZIP + `/home/user/NEXT-v16.2.0-baseline/` and v16.1.0 ZIP + baseline remain untouched and separately preserved.
