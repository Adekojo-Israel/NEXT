# CHANGELOG — NEXT v16.2.1 (security corrections to the v16.2.0 workforce-cloud package)

Baseline: v16.2.0 (ZIP `NEXT-v16.2.0-Workforce-Cloud.zip`, sha256
`debdd4023ef08063e3231cf0ff9ca127584d780c0d3cb4e9f387cb9d2dce3858`, preserved at
`/home/user/NEXT-v16.2.0-baseline/` + the ZIP). **No SQL executed. No deployment.**
Migration 0030 remains **PENDING OWNER APPLICATION**; since it was never applied, the
corrections are made in the same pending file (no edit to any applied migration).

## Corrections (each traced to the static review)
1. **Offer lifecycle** (`0030_next_workforce_cloud.sql`, `wf__transition` maps):
   - added owner transitions `shortlisted → offer` and `interview/assessment → offer`
     (previously `wf_make_offer` itself was rejected with 42501);
   - added worker transitions `offer → accepted` and `offer → declined`
     (previously `wf_respond_to_offer` was rejected);
   - owner `offer → rejected/cancelled/expired` retained;
   - `wf_set_application_status` now refuses owner `→ offer` directly
     ("offers must be created with wf_make_offer") so app status and offer rows stay consistent;
   - decision recorded once (after a decision the application leaves `offer` and the offer
     leaves `sent`, so a second RPC gets 42501); acceptance creates exactly one engagement
     (`unique application_id` + `on conflict do nothing`); decline creates none;
     counterparty notifications added on offer creation.
2. **Milestone privacy**: `next_wf_milestones` / `next_wf_milestone_history` SELECT
   policies no longer use `project.status = 'published'`; they allow only the project
   owner, the worker on an authorised engagement for that project, and NEXT admins.
3. **Application mapping**: `next_wf_applications.project_reference` (public 8-char
   snapshot, written by `wf_apply`) added; `mapApplication()` in `src/workforce-cloud.js`
   keeps the internal uuid in `projectUuid`, exposes `project_reference`/`projectRef`,
   resolves titles by reference (not uuid), and embeds offer + history. No internal
   UUID is ever returned as a public reference.
4. **Project closure**: `wf_set_project_status` closed/cancelled branch now cancels only
   `submitted/received/under review/shortlisted/interview-assessment/offer` applications
   and withdraws live offers; `accepted/onboarding/in progress/completed` are preserved
   (explicit owner cancellation via the normal transition map remains available).
5. **Concurrency**: `wf_apply` takes `pg_advisory_xact_lock(hashtext('wf_apply:'||project_id))`
   so concurrent applications cannot race the duplicate check or the openings count.

## Verification / docs
- `supabase/verification/0030_workforce_cloud_verification.sql`: added read-only catalog
  sections 17–20 and manual savepoint regression script sections 21–25 with expected
  SQLSTATEs (offer create/accept/decline, unrelated user 42501, engagement exactly once,
  milestone privacy per role, worker list resolves project_reference, closure preserves
  accepted work, closed project rejects applications 42501, duplicate 23505).
- `docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md` updated with a v16.2.1 delta section.
- Version bumps to 16.2.1 (index.html footer, learn.js, eyebrows); QA harnesses re-pinned.

## Unchanged (protected)
`backend-config.js`, `auth.js`, `cloud.js`, next-ai edge function, migrations 0001–0029
(all byte-identical to the v16.2.0 baseline), existing schema/RLS/auth/rate limits.

## Honest status
All corrections are **static + parse-checked only** (pglast; plpgsql bodies hand-reviewed).
Behavioural SQLSTATE expectations are documented but **not executed** — no credentials,
no scratch database available to the agent. Cross-account LIVE testing remains **BLOCKED**.
