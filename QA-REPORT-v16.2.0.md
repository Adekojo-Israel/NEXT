# NEXT v16.2.0 — QA Report (Workforce cloud stage)

**Release:** v16.2.0 on the v16.1.0 SPA. **Date:** 2026-12-14 (Africa/Lagos).
**Baseline preserved:** v16.1.0 ZIP `NEXT-v16.1.0-Platform-Expansion.zip` (sha256 `f98a49010b05f044c967af8d314d0d7223bd484e17f9dc57003bf2d3943d39cf`) + extracted tree `/home/user/NEXT-v16.1.0-baseline/`.

## 1. Migration-number discrepancy — resolved
- `supabase/migrations/` contains **30 files**, but prefixes run **0001–0029** (two files prefixed `0010`, two prefixed `0014`, no `0012`). Highest prefix = **0029**; no `0030*` existed → the new forward-only migration is **`0030_next_workforce_cloud.sql`**. Documented in the migration header and `docs/0030-APPLY-INSTRUCTIONS.md`.
- Live migration-history inspection (`supabase_migrations.schema_migrations`): **BLOCKED** — no authorised owner credentials exist in this session. The apply instructions tell the owner to confirm `max(version) <= 0029` before applying. Nothing was guessed.

## 2. What was produced (nothing executed against Supabase)
| Artifact | Status |
|---|---|
| `supabase/migrations/0030_next_workforce_cloud.sql` | complete executable SQL (147 statements), **PENDING OWNER APPLICATION — NOT run** |
| `supabase/verification/0030_workforce_cloud_verification.sql` | read-only, 15 test areas, expected results + SQLSTATEs (42501/23505/P0002) documented |
| `docs/0030-APPLY-INSTRUCTIONS.md` / `docs/0030-ROLLBACK-INSTRUCTIONS.md` | owner-only; rollback destructive-to-new-objects-only, NOT executed |
| `docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md` | static security review (controls table) |
| `src/workforce-cloud.js` (new) + `src/workforce.js` cloud wiring | LIVE mode with LOCAL fallback, honest badges |
| `src/service-centre.js`, `src/notifications.js` | LIVE cloud inbox merge (labelled) |
| `index.html`, `src/learn.js`, `src/economy.js`, `qa/*`, `README.md`, `CHANGELOG-v16.2.0.md` | version + harness pins |

**Entities in migration 0030:** projects, worker profiles, applications, application history (append-only), offers, engagements, milestones, milestone history (append-only), trust reports, notifications (+2 safe views).

**Reapplication design:** no `unique(project_id, worker_id)`; instead a **partial unique index over ACTIVE statuses only** — simultaneous duplicates impossible (23505), reapplication after `rejected/declined/withdrawn/cancelled/expired` inserts a **new row** (history preserved, never overwritten), reapplication after `completed` refused (42501 in `wf_apply`).

**Security highlights:** RLS enabled+forced on all 10 tables; `authenticated` gets **SELECT only** — every write goes through SECURITY DEFINER RPCs with `set search_path = ''`, `auth.uid()` validation, server-side transition maps; histories have no UPDATE/DELETE grant; offers answerable only by the intended worker; milestone ack owner-only; reporter identity never public (no anon access, aggregate view has no identity columns); `verification` CHECK excludes `verified` and no RPC can set it (`wf_request_verification` only unverified→pending); refs generated server-side (pgcrypto + rejection sampling); no service_role anywhere in frontend.

## 3. Test results (all executed locally this session)
| Suite | Result |
|---|---|
| New `v162_qa.py` browser+static suite | **50/50 PASS** (boot; LOCAL regression incl. refs/tiers/XSS/legacy tracking; **MOCK** stubbed-cloud wiring: LIVE badge, cloud rendering, RPC routing for apply/status/offer/withdraw, 23505 duplicate surfacing, LIVE inbox row; pglast parse of both SQL files; RLS/definer/grant invariants; protected-files byte-identical; mobile 390px ×6; zero unexpected console errors) |
| v16.1.0 browser suite (re-pinned) | **58/58 PASS** |
| v16.0.0 browser suite (re-pinned) | **49/49 PASS** |
| v15.8.0 browser suite (re-pinned) | **54/54 PASS** |
| `qa/integration-qa.py` | **386/386 PASS** |
| `qa/v15-integration-crosscheck.js` | **ALL PASS** |
| `node --check` all `src/*.js` | **ALL OK** |
| pglast parse | migration 147 stmts OK; verification OK (parse-only — **plpgsql bodies are hand-reviewed, not runtime-verified**) |
| Protected files vs v16.1.0 baseline (`backend-config.js`, `auth.js`, `cloud.js`, `next-ai/index.ts`, migrations 0001–0029) | **byte-identical** (verified by `diff -rq` + cmp in the suite) |

## 4. Verified vs blocked — honest split
**VERIFIED (local, this session):** all v16.1.0 functionality intact in LOCAL mode; LIVE/LOCAL badge logic; cloud-mode UI routing with a **stubbed** client (explicitly MOCK — it does not prove database behaviour); migration SQL parses and contains the required controls; protected files untouched; no SQL executed.
**BLOCKED / NOT VERIFIED:** applying migration 0030; the 15 behavioural RLS/SQLSTATE checks (need owner execution + two test accounts); the real cross-account workflow (owner publishes → worker on another account discovers → applies → review → offer → accept → onboarding → work → milestones → completion) — **implemented end-to-end in code but NOT tested against the live database** because no test credentials exist (`/home/user/.cache/next-test-account.json` absent, no `NEXT_TEST_*` env). No cross-account interaction is claimed. No emails/SMS/push sent or claimed. No deployment.

## 5. Exact files changed vs v16.1.0 baseline
Changed: `README.md`, `index.html`, `qa/integration-qa.py`, `qa/v15-integration-crosscheck.js`, `src/economy.js`, `src/learn.js`, `src/notifications.js`, `src/service-centre.js`, `src/workforce.js`.
Added: `src/workforce-cloud.js`, `supabase/migrations/0030_next_workforce_cloud.sql`, `supabase/verification/0030_workforce_cloud_verification.sql`, `docs/0030-APPLY-INSTRUCTIONS.md`, `docs/0030-ROLLBACK-INSTRUCTIONS.md`, `docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md`, `CHANGELOG-v16.2.0.md`.
Screenshots: `uploads/v162-shots/` (LOCAL-mode hero badge + service centre).
