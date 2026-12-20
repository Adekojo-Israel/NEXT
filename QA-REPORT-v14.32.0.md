# QA — v14.32.0 (Community Voice)

Environment: static workspace checks executed 2026-12-14. No live Supabase access; no browser; migration NOT applied.

## Tests actually run (all PASS)

- JavaScript syntax: `node --check` PASS on all 9 frontend files (`app.js`, `auth.js`, `backend-config.js`, `cloud.js`, `community-voice.js`, `next-ai.js`, `notifications.js`, `provider-inbox.js`, `provider-response-review.js`) plus the inline bootstrap extracted from `index.html`.
- Render/action smoke test (`qa/voice-smoke.js`, real module executed against a DOM stub): 28/28 PASS — module load, list render (header, stats, filters, cards, vote bar/counts, create dialog), anonymous badge, no owner-id leak in markup, community-signal disclaimer, detail render via the real click handler (vote buttons, remove-vote, follow, comments, comment form, status-history timeline, admin panel hidden for non-admin), vote action, back action, signed-out panel, cloud-off diagnostic panel, error + retry state.
- Integration checks (`qa/integration-qa.py`): 83/83 PASS (includes rev B view-scoping checks and rev C documentation checks) — routing registration (`pageTitles`/`views`/nav/script tag), module load order after `cloud.js`, footer version, role-nav lists, `app.js` and `index.html` edits additive-only, `backend-config.js` byte-identical (next-nigeria preserved), no WELLCOME references, no service-role patterns, original `NEXTCloud` export unchanged, 15 new methods defined and exported, voice queries never select `owner_id`/`author_id`/`actor_id`, untouched modules byte-identical, `styles.css` append-only, no hardcoded demo vote/proposal data, no second backend in `community-voice.js`.
- Migration 0022 static checks: 30/30 PASS — balanced quotes/parens, 5 tables, RLS enable+force ×5, every policy has `drop ... if exists`, composite one-vote PK (votes) and follow PK, status history SELECT-only with no write grant, no GRANT to anon, no destructive statements, guarded realtime for all 5 tables, no name conflicts with 0001–0021, WELLCOME warning, column-level update grants, trigger functions pin `search_path` (definer for the history trigger).
- ZIP integrity: checked after packaging (see packaging note below).

## Pre-deployment security correction (rev B) — vote-totals view scoping

- **Issue found in review:** `next_proposal_vote_totals` executed with view-owner privileges and only a role-level grant, so authenticated-but-inactive users could read totals for proposals they cannot see (including drafts).
- **Correction:** view WHERE clause now evaluated per requesting user — `exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role_status = 'active')` AND (`p.status <> 'draft'` OR `p.owner_id = auth.uid()` OR `public.is_next_admin()`), mirroring the proposals SELECT policy. `security_barrier = true` retained; output columns unchanged (aggregates only); `anon` still has no grant; base `next_proposal_votes` table grants unchanged (own/admin read only).
- **Static security checks re-run on the corrected file (all PASS):** view selects only `proposal_id` + aggregate counts (no `user_id`/voter columns); view contains the active-profile check, draft rule, owner rule and `is_next_admin()`; `security_barrier = true` present; no `security_invoker`; no GRANT to anon on the view; base votes table still own/admin-only; 5 tables / 18 policies / 2 triggers / guarded realtime block unchanged; balanced quotes/parens; no destructive statements; no name conflicts with 0001–0021; full integration QA re-run PASS (see counts above, re-executed after the correction).
- **Still NOT RUN:** live Supabase verification of the view's per-user filtering (requires applying the migration and two test accounts). Do not deploy before that.

## Documentation correction (rev C)

- Removed the invalid pre-run instruction to query `supabase_migrations` from the migration header and README. Accurate note now states: the dedicated NEXT database has **no public application migration-history table**; prerequisite checks were performed **directly against the existing schema** (`information_schema.tables`, `pg_policies`, grants); the five Community Voice tables were **confirmed absent** before deployment; and no claim is made that migration history confirms 0001–0021.
- Replaced the "idempotent by construction" wording with an explicit **one-time application** warning: do not rerun blindly, especially after partial execution — inspect the schema first.
- Rev C touched comments/documentation only; SQL logic, policies, grants, view, triggers and the Realtime block are unchanged (static re-checks PASS, counts above).

## Auth-loading fix (rev D — v14.32.1)

- **Reported symptom:** authenticated users briefly saw "Sign in to participate" on Community Voice load/refresh.
- **Root cause:** `NEXT_AUTH_READY` was set synchronously while session restoration was still async; `currentUser()`'s `getUser()` could return `null` pre-restoration and Community Voice rendered the signed-out panel for any falsy user.
- **Fix:** one-shot `window.NEXT_AUTH_SESSION_READY` promise in `auth.js` (resolved in `refreshSession()`'s `finally`), awaited by `cloud.js currentUser()` before `getUser()`; tri-state `signedIn` + "Checking your NEXT session…" branch in `community-voice.js`; in-flight dedupe of `loadList()`/`loadDetail()`. No timers/artificial delays; no features removed; backend config, migrations, RLS untouched.
- **Tests actually run after rev D (all PASS):** `node --check` on all frontend files + inline bootstrap; `qa/auth-flicker-smoke.js` **13/13 PASS** (drives the real `community-voice.js` with a controllable session-ready promise: pending state renders "checking", never the sign-in panel; zero data requests before resolution; dashboard after session restore; list loaded exactly once; event-burst dedupe; signed-out panel only after definitive resolution); `qa/voice-smoke.js` **28/28 PASS** (incl. error state renders message + retry — smoke harness await pattern fixed for the deduped `loadList`); `qa/integration-qa.py` **103/103 PASS** (stale byte-identical check for `auth.js` replaced with rev D additive anchor checks; `cloud.js` diff limited to `currentUser`; all other modules still byte-identical).
- **Still NOT RUN (live browser required):** an actual refresh with a persisted session in a real browser (the flicker fix is verified at module level, not in a live browser); realtime-driven reload dedupe under live events; PASSWORD_RECOVERY modal flow; other `cloud.js currentUser()` consumers on their pages.

## Vote/follow 403 fix (rev E — v14.32.2)

- **Live report (user-run first live test):** proposal creation worked; follow and all vote actions returned `403` on `POST /rest/v1/next_proposal_follows?on_conflict=…` and `POST /rest/v1/next_proposal_votes?on_conflict=…`.
- **Root cause:** merge-upsert (`.upsert` with `onConflict`) expands server-side to `ON CONFLICT … DO UPDATE SET <all payload columns>`, requiring UPDATE privilege on every payload column. 0022 grants only column-level `update (support)` on votes and no UPDATE on follows → SQLSTATE 42501 → HTTP 403. RLS policies were **not** the cause (post-migration permission probes passed); the grants are correct for plain INSERT/UPDATE/DELETE.
- **Fix (frontend-only, `src/cloud.js`):** `voteProposal` = plain INSERT, with a 23505 (unique violation) fallback to `UPDATE {support}` scoped to own row; `followProposal` = upsert with `ignoreDuplicates: true` (ON CONFLICT DO NOTHING, needs only INSERT + SELECT). No migration created; 0022 untouched (byte-identical, sha256 00572cd3…). Granting table-level UPDATE was rejected as it would weaken the 0021 column-level hardening.
- **Tests actually run after rev E (all PASS):** `node --check` all frontend files; `qa/vote-follow-smoke.js` **21/21 PASS** (real `cloud.js`, mock client records every request — exact operations for follow/support/oppose/remove-vote/unfollow, no merge-upsert on CV tables, UPDATE payload restricted to `support`, totals from the aggregate view only); `qa/voice-smoke.js` ALL PASS; `qa/auth-flicker-smoke.js` ALL PASS; `qa/integration-qa.py` **112/112 PASS** (rev E checks incl. 0022 hash, no new migration, grants unchanged).
- **Still NOT RUN by the agent:** live re-test of follow/support/oppose/remove-vote/unfollow against the deployed Supabase project in a real browser (the fix is verified at module level with recorded requests, not against the live DB). Edge Tracking Prevention warnings on the Supabase CDN are browser-side and unrelated to the 403s.

## Performance & responsiveness rework (rev F — v14.32.3)

- **Reported (live v14.32.2 test):** ~7 s "Checking your NEXT session…" screen; slow vote/follow; slow discussion. (The attached 10-page PDF walkthrough was not present in the agent workspace; the written report was used.)
- **Causes found:** (1) whole page gated on auth resolution with sequential currentUser → refreshProfile → listProposals; (2) repeated auth round trips (network getUser per currentUser call; duplicate refreshSession at boot incl. INITIAL_SESSION; per-action profiles query; ready-signal delayed by optional profile decoration); (3) sequential detail loads; (4) blocking actions with full list/detail reloads and no optimistic UI; (5) single neutral toast.
- **Fixes:** shell-first renderList with inline loading; parallel profile+proposals; ready-signal right after getSession; refreshSession in-flight dedupe + INITIAL_SESSION skip; currentUser session cache; per-session active-profile cache (RLS unaffected); async cached comments with inline spinner + composer rendered immediately; optimistic vote/follow/remove-vote with pending-dedupe, server-totals-on-success, rollback+error-toast-on-failure; stacked typed auto-dismissing deduped toasts; no alert(). No timers/hacks; v14.32.2 security fix and all DB objects untouched.
- **Tests actually run after rev F (all PASS):** `node --check` all frontend files; `qa/perf-ux-smoke.js` **37/37 PASS**; `qa/voice-smoke.js` ALL PASS; `qa/auth-flicker-smoke.js` ALL PASS; `qa/vote-follow-smoke.js` 21/21 PASS; `qa/integration-qa.py` **132/132** both copies.
- **Still NOT RUN (live browser/DB required):** actual perceived latency on the deployed app with a persisted session (fix verified at module level with simulated gates, not measured in a real browser); realtime-driven refresh under live events; PASSWORD_RECOVERY flow; other pages using the changed cloud.js/auth.js paths (they benefit automatically but are untested live); Edge Tracking Prevention CDN warnings are browser-side and unrelated.

## NOT RUN (require live Supabase / real browser)

- Applying migration 0022; live schema/RLS verification (via direct schema inspection — no migration-history table exists).
- Real sign-up/sign-in, email confirmation, session persistence.
- Two-account RLS tests (duplicate vote rejected, non-admin cannot change status, voter identity not exposed, draft visibility).
- Live realtime delivery of votes/comments/status changes.
- Evidence upload, provider workflow, learning/health regressions in a live browser.
- Physical mobile device testing (responsive CSS checked statically only).
- Real user adoption (none claimed).

## Known observations (not regressions)

- `cloud.js requireEcosystemAdmin()` compares `profile.role !== 'Administrator'` (capital A) while migration 0001 stores lowercase `'administrator'` — a pre-existing latent mismatch; Community Voice does not rely on it (its admin check is lowercase + RLS is the real gate). Flag for a later fix.
- Pre-existing quirk: `providerInbox`/`providerResponses` nav pages are not in `pageTitles`; Community Voice deliberately registers properly instead.
