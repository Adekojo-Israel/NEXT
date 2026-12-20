# QA — v14.33.0 (proposal ↔ community-report links)

Environment: static workspace checks executed 2026-12-14. No live Supabase access from the agent; no browser; migration 0023 NOT applied.

## Feature summary

Connects Community Voice proposals to existing community reports via a new many-to-many link table (`next_proposal_report_links`, migration 0023), with a chronological "Progress & outcomes" feed on the proposal detail page. Evidence, verification, status history and public updates remain on the existing report tables/RLS — nothing duplicated.

## Tests actually run (all PASS)

- `node --check` PASS on all 9 frontend files + inline bootstrap.
- `qa/proposal-links-smoke.js` **23/23 PASS** (new; drives the real `cloud.js` with a mock client recording every request): link = RLS-scoped proposal + report lookups then a **plain INSERT** (no upsert/`onConflict`) with payload `{proposal_id, report_id, linked_by: self}`; `23505` → `alreadyLinked` without error; invalid reference rejected before any request; RLS-invisible (private) report → clear error and no insert; unlink = single DELETE scoped to proposal+report; `listProposalReports` fetches reports via `.in('id', …)` (report RLS applies), never selects `owner_id`, and returns only a `canUnlink` boolean (no raw user id); `listProposalProgress` excludes `actor_id`/`author_id`, fetches updates via `.in('report_id', …)`, merges and sorts newest-first with source tags; realtime channel includes the links table.
- `qa/voice-smoke.js` ALL PASS; `qa/auth-flicker-smoke.js` ALL PASS; `qa/vote-follow-smoke.js` 21/21 PASS; `qa/perf-ux-smoke.js` 37/37 PASS (existing suites re-run after the change — no regressions).
- `qa/integration-qa.py` **153/153 PASS** (both copies), including the new v14.33.0 checks: 0023 packaged with one-time-application + never-WELLCOME warning and no `supabase_migrations` reference; table + FKs + `unique (proposal_id, report_id)`; RLS enable+force; exactly 3 policies (select/insert/delete) and **no** update policy; no grant to `anon` and no update grant; report visibility enforced through the RLS subquery; guarded realtime; balanced quotes/parens (code lines); 0022 byte-identical (sha256 `00572cd3…`); no name conflicts; cloud.js uses plain insert + 23505 handling on the links table; exports present; UI panels/form/actions present; community-signal vs verified-progress disclaimer present; no `alert()`/`confirm()` in Community Voice.

## Security review (static)

- Links can only be created/read for proposals AND reports the linking user can already see (RLS subqueries on both tables); private/exact-location reports stay invisible to non-owners/non-admins even when linked.
- No identity exposure: `linked_by` is never returned raw; report selects exclude `owner_id`; progress selects exclude `actor_id`/`author_id`.
- No upsert on the links table (avoids the rev E 403 class); no UPDATE grant exists.
- RLS enabled **and forced**; least-privilege grants; append-only semantics preserved everywhere else; 0001–0022 untouched; backend config untouched; no WELLCOME references.

## QA harness correction (v14.33.1) — honest note

- **Independently observed:** running `qa/integration-qa.py` without the original `uploads/` baseline produced 152/153 with a false FAIL on `0022: no name conflicts with 0001-0021` — the harness compared 0022 against the current migrations directory, i.e. against itself.
- **Corrected harness behaviour (both copies):** genuine-baseline detection (`uploads/`, flat layout); tested migration always excluded from its own comparison set (prefix rule); baseline-dependent checks report **SKIP — NOT VERIFIED** (never a manufactured result) when the baseline is absent; `NEXT_QA_NO_BASELINE=1` self-test flag; SKIP-aware summary and exit code; 0023 conflict checks kept and strengthened (self excluded).
- **Exact results after the fix (re-run 2026-12-14):**
  - With genuine baseline present: `python3 NEXT/qa/integration-qa.py` → **154/154 PASS** (both copies); `NEXT_QA_NO_BASELINE=1` → **141/141 PASS, 13 SKIPPED, 0 FAIL**.
  - `node --check` all frontend files PASS; `qa/voice-smoke.js` ALL PASS; `qa/auth-flicker-smoke.js` ALL PASS; `qa/vote-follow-smoke.js` 21/21 PASS; `qa/perf-ux-smoke.js` 37/37 PASS; `qa/proposal-links-smoke.js` 23/23 PASS.
  - 0022 sha256 unchanged `00572cd3…`; 0023 sha256 `a488b569…`.
- **Not changed:** application code, migrations 0022/0023, Supabase credentials, RLS, permissions, WELLCOME projects. Only `qa/integration-qa.py` (both copies), `CHANGELOG-v14.33.0.md`, this QA report, the README note and the footer version (14.33.1) were touched.

## v14.33.2 — harness baseline independence + README status correction

- **Change 1 (QA harness, both copies):** source and migration baselines are now independent resources with per-resource SKIP gating; lazy detail evaluation removes any `None`/`TypeError` hazard on partial baselines; self-comparison exclusion and `NEXT_QA_NO_BASELINE=1` preserved; added `NEXT_QA_NO_SRC_BASELINE=1` / `NEXT_QA_NO_MIG_BASELINE=1`.
- **Exact four-condition results (re-run 2026-12-14, both copies identical):**
  1. Both baselines available: `INTEGRATION QA: 154/154 PASS` — 0 skipped, 0 fail.
  2. Neither baseline (`NEXT_QA_NO_BASELINE=1`): `141/141 PASS, 13 SKIPPED (baseline unavailable — NOT VERIFIED)` — 0 fail.
  3. Source baseline only (`NEXT_QA_NO_MIG_BASELINE=1`): `153/153 PASS, 1 SKIPPED` — the skip is `0022: no name conflicts with 0001-0021 (migration baseline unavailable — NOT VERIFIED)` — 0 fail.
  4. Migration baseline only (`NEXT_QA_NO_SRC_BASELINE=1`): `142/142 PASS, 12 SKIPPED` — all source-baseline checks, each marked `src baseline unavailable — NOT VERIFIED` — 0 fail.
- **Change 2 (README):** 0022 recorded as applied once and verified in `next-nigeria` (do not rerun); 0023 pending, apply exactly once after read-only checks in the same project. No migration or DB config altered.
- Full suite re-run: `node --check` all frontend files PASS; voice-smoke ALL PASS; auth-flicker ALL PASS; vote-follow 21/21; perf-ux 37/37; proposal-links 23/23; integration QA 154/154 (baseline present). 0022 sha256 `00572cd3…` and 0023 sha256 `a488b569…` unchanged.

## v14.33.3 — cloud report submission on the Community page (implemented + harness-verified)

**Verified by execution in this session (static/module harness, no live Supabase):**
- `node --check` all `src/*.js` and `qa/*.js`: PASS.
- New `qa/report-submit-smoke.js` (drives the real bound `#reportForm` handler in `src/app.js` with a mini-DOM): **26/26 PASS** — (1) cloud submit success calls `NEXTCloud.submitReport` once and the success toast displays the returned server reference (`NX-…`); (2) signed-out with cloud configured performs **no** cloud call and **no** local save, shows the sign-in error and opens the auth dialog; (3) simulated network failure shows a clear error, writes no local fallback record and preserves the draft; (4) cloud unconfigured keeps the original device-only demo behaviour; (5) mode label/notice/evidence help render "Cloud", "Sign in required", or "Local demo" correctly per session state; (6) title validation still runs before any cloud call.
- Existing suites: voice-smoke, auth-flicker-smoke, vote-follow-smoke (21/21), perf-ux-smoke (37/37), proposal-links-smoke (23/23) ALL PASS.
- Integration QA vs the v14.33.2 baseline ZIP: **154/154 PASS** in both `NEXT/qa/` and `qa/`; four baseline conditions re-run: 154/154 (both baselines), 154/154 (no-baseline run), 153/153 + 1 SKIP (`NEXT_QA_NO_MIG_BASELINE=1`), 142/142 + 12 SKIP (`NEXT_QA_NO_SRC_BASELINE=1`) — 0 FAIL. The app.js diff allowlist was extended with exactly the 11 removed lines of the v14.33.3 rewrite (community labels + submit handler); the check verifies no other app.js line was removed.
- Integrity: `src/backend-config.js` byte-identical to the pristine original (sha256 `97989ea5…`); 0022 sha256 `00572cd3…` and 0023 sha256 `a488b569…` unchanged; migrations 0001–0023 untouched; no WELLCOME reference; no service-role key pattern in frontend; `/home/user/uploads` untouched.
- Schema cross-check (read-only, against packaged migrations): every column/bucket `submitReport` writes exists in 0001 with matching constraints; privacy RLS (general public / exact+private owner-or-admin) unchanged, so private-location reports remain invisible to other users through `listReports()`; Track a report resolves `reference_code` from the RLS-filtered list; 0023 `next_proposal_report_links.report_id → community_reports(id)` makes any cloud-submitted report link-eligible under existing policies.

**NOT RUN (require a live browser + the dedicated Supabase project — do not claim otherwise):**
- Live cloud submit: sign in, submit the form with evidence images, confirm the toast/reference, confirm the row in `community_reports` + objects in `next-report-evidence` + `report_evidence` rows, and cleanup-on-failure behaviour.
- Live Track a report lookup by the generated NX- reference, and Follow (0006 `report_follows`) sync.
- Live evidence retrieval: signed-URL access for the owner vs denied for other users (storage policies).
- Live privacy: another signed-in account must NOT see an `exact`/`private` report in `listReports()` or via the 0023 link SELECT policy; anon sees only `general` reports.
- Live 0023 linking of a newly submitted cloud report to a proposal, duplicate-link rejection, unlink permission matrix.
- Live unauthenticated + offline/online-failure behaviour in a real browser (draft kept, no local record, clear error).
- All previously listed standing live-verification items (0023 application + inspection, two-account RLS tests, realtime, PASSWORD_RECOVERY, etc.).

## v14.34.0 — AI Community Response Network (harness-verified parts)

**Verified by execution in this session (static/module harness; no live Supabase/browser):**
- `node --check` all `src/*.js` + `qa/*.js`: PASS (including new `ai-intelligence.js` and the inline bootstrap).
- New `qa/ai-intelligence-smoke.js`: **38/38 PASS** — related-report detection (scores, ordering, reasons, self/unrelated exclusion), clustering (3 related drainage reports → 1 cluster), transparent priority (reasons listed; safety wording raises score; deterministic), monitoring (stale/overdue/no-evidence/worsened flagged; resolved excluded), missing-information checklist, three-bucket recommendations with never-merge + not-verification language, **privacy: private report's landmark never appears in the AI prompt**, `aiSafePayload` never includes coordinates, JSON parsing of AI replies, `analyseReport` success via stubbed `next-ai` invoke (memory/personalisation off) + failure/unparseable/no-client fallbacks to the deterministic assessment, `NEXTFetchAI.status()` = not configured/connected, module performs no report mutations.
- Regression suites: report-submit 26/26, vote-follow 21/21, perf-ux 37/37, proposal-links 23/23, voice-smoke + auth-flicker ALL PASS.
- Integration QA vs v14.33.3 ZIP: **170/170 PASS** in both `NEXT/qa/` and `qa/` (16 new v14.34.0 checks incl. module load order, exports, suggestion labelling, privacy guard, Fetch.ai honesty, UI hooks, prefill handoff). Four baseline conditions: 170/170, 170/170 (no flags), 169/169+1 SKIP (`NEXT_QA_NO_MIG_BASELINE=1`), 158/158+12 SKIP (`NEXT_QA_NO_SRC_BASELINE=1`) — **0 FAIL**.
- Integrity: `backend-config.js` byte-identical (`97989ea5…`); migrations 0001–0023 unchanged (0022 `00572cd3…`, 0023 `a488b569…`); no WELLCOME reference; no service-role pattern; `/home/user/uploads` untouched. README updated: 0023 now recorded as applied-once-and-verified (never rerun).

**NOT RUN (require live browser / live backend — do not claim otherwise):**
- Live "Analyse with NEXT AI" against the real `next-ai` edge function (auth, rate limits, actual model output quality, JSON adherence), incl. signed-out and offline behaviour in a real browser.
- Live end-to-end: cloud report → intelligence panel numbers, cluster → prefilled proposal → submit → 0023 link → progress timeline, in two real accounts (privacy of exact/private reports through the AI path and link policies).
- Any Fetch.ai agent deployment/registration (would need Agentverse hosting + API key + mainnet FET); currently **not connected** by design.
- All standing live-verification items from earlier QA reports.

## v14.35.0 — evidence gallery + lightbox (harness-verified parts)

**Verified by execution in this session (mini-DOM driving the REAL `src/app.js`; no live browser/Supabase):**
- `node --check` all `src/*.js` + `qa/*.js`: PASS.
- New `qa/evidence-gallery-smoke.js`: **29/29 PASS** — 1 image renders in single-large layout; 3 images in grid; captions rendered and a hostile `<script>` caption is escaped (raw markup absent); missing caption → neutral fallback; no-evidence report → clean empty state with no `<img>`; an `/object/public/` evidence URL is filtered out and never rendered (only the escaped blocklist regex mentions that path); viewer opens with backdrop/close/counter "2 of 3", scroll locked; next/prev/wrap navigation with correct image and counter; Escape closes and restores scrolling; backdrop/close button closes; single-image viewer hides nav; image `error` event → error state + loading hidden + img hidden; `load` event hides placeholder; retry click calls `NEXTCloud.listReports()` and re-renders the detail with the FRESH signed URL; register shows compact thumbnails; no uncaught errors.
- Regression suites: ai-intelligence 38/38, report-submit 26/26, vote-follow 21/21, perf-ux 37/37, proposal-links 23/23, voice-smoke + auth-flicker ALL PASS.
- Integration QA vs v14.34.0 ZIP: **182/182 PASS** in both `NEXT/qa/` and `qa/` (11 new v14.35.0 checks: gallery functions, escaped src, public-URL blocklist, lightbox controls, error/retry wiring, register thumb, `evidenceCaptions` mapping, CSS, packaged smoke). Four baseline conditions: 182/182, 182/182, 181/181+1 SKIP, 170/170+12 SKIP — **0 FAIL**.
- Integrity: `backend-config.js` byte-identical (`97989ea5…`); migrations 0001–0023 unchanged (0022 `00572cd3…`, 0023 `a488b569…`); no WELLCOME reference; no service-role pattern; no public storage URL constructed in frontend; `/home/user/uploads` untouched. **No migration required for v14.35.0.**

**NOT RUN (require live browser / live Supabase — do not claim otherwise):**
- Live rendering of a real uploaded photo in the gallery/lightbox from `next-report-evidence` signed URLs (incl. expiry after 300 s and the retry path against the real bucket), thumbnail rendering in the register for a cloud report, on desktop and mobile viewports.
- Two-account live check: owner/admin can render evidence; other users get no signed URL (storage policy) and see the error/empty state — never a public URL.
- Live end-to-end: submit report with 3 photos → register thumbnail → detail gallery → lightbox navigation → Track a report.
- All standing live-verification items from earlier QA reports.

## NOT RUN (require live Supabase / real browser — do not claim otherwise)

- Applying migration 0023 in the dedicated `next-nigeria` project and verifying: table exists, RLS+force on, 3 policies, grants, realtime publication entry.
- Two-account live tests: user A links a public report (works); user B cannot see/link user A's private-location report (RLS); duplicate link returns "already linked"; unlink permissions (linker/owner/admin vs other user → denied).
- Live link/unlink/list/progress flows in a real browser, including realtime refresh of the links panel.
- Evidence contribution on a linked report via the existing owner-scoped upload workflow.
- Admin-recorded proposal status changes and published report updates appearing in the Progress & outcomes timeline.
- All standing live-verification items from earlier QA reports (realtime delivery, PASSWORD_RECOVERY, other cloud.js consumers, perceived load times).

## Known observations (not regressions)

- `isNextAdminCached` performs one `profiles.role` read per `listProposalReports` call (UX gate only; RLS is the real gate). Could be folded into the rev F profile cache later.
- The "Open report" button navigates via `location.hash = 'tracking'` plus a 0 ms `setTimeout` to pre-fill `#trackingRef` after the route render — the same pattern app.js already uses; it is navigation coordination, not an artificial delay (the integration QA timer check was updated accordingly).

## v14.36.0 — social community feed (harness-verified vs live-only pending)

### Harness-verified (this workspace, real code loaded by the test harness)
- `node --check` clean on all `src/*.js`; inline bootstrap OK.
- New `qa/community-feed-smoke.js`: **69/69 PASS** against the real `src/app.js` feed block — relTime; display-name rules (Anonymous / own full_name / "NEXT member"); group + visibility labels; deterministic avatar colour; card markup (avatar, name, timestamp, visibility, type, area, See more for long text, inline media with loading/error states, like/comment counts, Like/Comment/Share/Delete controls, comments section); HTML escaping of post and comment bodies; honest **disabled + explained** Like/Comment when migration 0024 is pending (extras `null`) while Share stays enabled; demo-mode like/comment persisted to `localStorage next-feed-extras-v1`; cloud-mode like/comment routed to `NEXTCloud.togglePostReaction`/`addPostComment`; share = native `navigator.share` when present else clipboard `#community?post=<id>` deep link; `focusPostFromHash` highlights the deep-linked post; composer dialog contains message/photo-input (≤3, images only, disabled+noted when 0024 pending)/type/area/audience/anonymous/background-style controls.
- All previous suites re-run green: ai-intelligence, auth-flicker, evidence-gallery (v14.35.0 gallery preserved), perf-ux, proposal-links, report-submit, voice, vote-follow — ALL PASS; community-feed 69/69.
- Integration QA **205/205 PASS** in `NEXT/qa/`; mirror `qa/` 192/192 PASS + 13 SKIP (baseline-unavailable, not counted as pass). Four baseline conditions: 205/205, 192/192+13 SKIP, 193/193+12 SKIP, 204/204+1 SKIP — **0 FAIL**.
- Integrity: `backend-config.js` byte-identical to baseline; migrations 0001–0023 byte-identical (0022 `00572cd3…`, 0023 `a488b569…`); **0024 added as a new file only** and marked PENDING USER APPLICATION; no WELLCOME reference; no service_role; no public storage URL constructed; `next-report-evidence` not reused for community media; `/home/user/uploads` untouched; no Facebook URLs/assets/`fb-*` classes in shipped code; footer `Version 14.36.0`.

### Live-only / NOT performed here (never claimed as done)
- Applying migration 0024 in the live `next-nigeria` project and running its verification queries (user action; SQL provided in-repo).
- Real Supabase rendering of the new feed cards, signed media URLs from `next-community-media`, live like/comment persistence, realtime updates of the new tables.
- Two-account RLS/visibility checks on post media, reactions and comments (public vs group vs private posts).
- Live visual parity check against `uploads/screenshots.pdf` page 2 in a browser (VS Code Live Server manual check).
- Native-share behaviour on a real mobile browser.

### v14.36.0 security fix — migration 0024 storage access (harness-verified vs live-only pending)

**Harness-verified (static/policy-model only, in this workspace):**
- `qa/feed-media-security-smoke.js`: **51/51 PASS** — structural assertions on `0024_next_community_feed.sql` (storage SELECT tied to `next_post_media.storage_path = storage.objects.name` + parent post with the exact 0009 predicate: active profile, `moderation_status='visible'`, `published_at IS NOT NULL`, public/author/group-member branches; private bucket; owner-scoped INSERT with owned-post-in-path; owner/admin DELETE; path-under-owner CHECK; authenticated-only grants; RLS enabled+forced ×3; no statement against `next-report-evidence`; no invented visibility/moderation literals vs 0008/0009 CHECKs) and a behavioural policy model over the required matrix: S1 public read ALLOW · S2 group member ALLOW · S3 non-member DENY · S4 unrelated user denied private post · S5 unpublished DENY · S6 hidden/removed DENY · S7 owner retains access · S8/S9 unrelated or path-mismatched objects DENY · S10 suspended profile DENY · S11 anon DENY · S12 wrong bucket DENY · S13 hidden post denied even to author (0009-consistent) · S14 different-group member DENY. Plus client checks: signed URLs only from RLS-protected `next_post_media` rows, 300 s TTL, owner/post-scoped upload paths, no public storage URLs.
- Full regression: 10/10 smoke suites PASS (incl. community-feed 69/69, feed-media-security 51/51); integration QA **219/219 PASS** in `NEXT/qa/`, 206/206+13 SKIP in the `qa/` mirror; baseline conditions 219/219, 206+13 SKIP, 207+12 SKIP, 218+1 SKIP — **0 FAIL**. `backend-config.js` and migrations 0001–0023 remain byte-identical; only 0024 changed (still PENDING USER APPLICATION).

**Live-only / NOT performed (never claimed):** migration 0024 has **not been applied** to `next-nigeria`; the 9-point behavioural matrix (403/200 outcomes with two test accounts, signed-URL creation and retrieval under the stricter policy) must be run manually by the project owner — the agent never executes SQL against the live database.

### v14.36.0 security fix #2 — foldername() semantics (harness-verified; live still pending)

- `storage.foldername(name)` semantics verified against Supabase documentation: it returns folder segments only (filename excluded), so `<uid>/<postId>/<file>` = 2 folders / 3 total segments. The INSERT policy now requires `array_length(storage.foldername(name),1) = 2`, a non-empty `storage.filename(name)`, `foldername[1] = auth.uid()::text`, the post id as `foldername[2]` with `post.author_id = auth.uid()`, an active profile and the correct bucket. The DELETE policy has no path-count assumption and is unchanged, as is the stricter SELECT privacy policy.
- `qa/feed-media-security-smoke.js`: **69/69 PASS** — now including the foldername model (2 folders vs 3 total segments), upload-path regressions R1–R15 (real path accepted; malformed/foreign paths rejected) and the DELETE policy model.
- Full regression re-run: 10/10 smoke suites PASS; integration QA **220/220 PASS** (`NEXT/qa/`) and mirror `qa/` (206/206+13 SKIP baseline-unavailable); baseline conditions 220/220, 207+13 SKIP, 208+12 SKIP, 219+1 SKIP — **0 FAIL**. `backend-config.js` and migrations 0001–0023 byte-identical; **migration 0024 has NOT been applied** and no SQL was run against the live database — live upload/download behaviour under the corrected policy remains pending your manual verification.

### v14.36.0 — 0024 application tooling (read-only scripts; migration still NOT applied)

Packaged for the project owner (the agent never executes SQL and never connects to the live database):
- `supabase/verification/0024_pre_application_inspection.sql` — **read-only** (SELECTs only, asserted by integration QA): WELLCOME guard, NEXT-project fingerprint (0001–0023 objects incl. 0022/0023 tables, `next-report-evidence` bucket, `is_next_admin()`), 0008/0009/0010 dependency columns, and zero-row checks for every object 0024 introduces (3 tables, 4 indexes, 10 policies, bucket — incl. the `public=true` conflict note, 3 storage policies, grants, realtime entries, triggers, functions), plus pre-application data counts and the existing report-evidence policies.
- `supabase/verification/0024_post_application_verification.sql` — **read-only**: tables+columns+CHECK constraints, 4 indexes, RLS enabled **and forced** on all 3 tables, the exact 10 policies with the 0009 predicate, grants with **0 anon**, private `next-community-media` bucket (`public=false`, 5 MB, image mimes), the 3 storage policies incl. the corrected `array_length(storage.foldername(name),1) = 2` INSERT check, 3 realtime publication entries, `next-report-evidence` bucket/policies/object counts unchanged, data counts equal to pre-application, 0 WELLCOME objects.
- `docs/0024-APPLY-INSTRUCTIONS.md` — exact manual steps for the Supabase SQL Editor of project `uvzreyitzqmncfqdkzwy` only (pre-inspect → apply once → verify), a 20-row two-account live test matrix (upload, signed URL, public/group/private visibility, 403 denials, unpublished/hidden, delete, max-3, foreign-folder upload, mime/size, anon, realtime, TTL expiry, likes, comments), a clearly-marked rollback, and the explicit rule that 0024 may only be marked "applied + verified" after all rows PASS.
- Status: **migration 0024 remains PENDING USER APPLICATION — NOT applied, NOT executed, no live verification claimed.** Integration QA **226/226 PASS**; all 10 smoke suites PASS; baseline conditions 226/226, 213+13 SKIP, 214+12 SKIP, 225+1 SKIP — 0 FAIL.

### v14.36.0 correction #3 — migration 0025 column-level comment UPDATE (static vs live)

**Static/harness-verified:** 0025 exists, is marked PENDING USER APPLICATION, is forward-only (does not edit/rerun 0024), revokes table-level UPDATE and grants `UPDATE (body, updated_at)` only, changes no policies, never disables RLS, does not broaden grants; 0024's original grant line is byte-preserved (0025 narrows it forward-only). Verification script is SELECT-only (asserted) and covers all six columns via `has_column_privilege`, table_privileges (no UPDATE), anon=0, RLS enabled+forced, the 15-minute author-only UPDATE policy, and a WELLCOME guard. App side: `editPostComment` writes only `body` + `updated_at` and is exported. feed-media-security smoke **79/79 PASS**; integration QA **234/234 PASS** (`NEXT/qa/`), mirror `qa/` 221/213-style runs with only baseline-unavailable SKIPs; baseline conditions 234/234, 221+13 SKIP, 222+12 SKIP, 233+1 SKIP — **0 FAIL**. Comment creation/edit/delete, reaction and media workflows re-run green in the harness (community-feed 69/69 covers comment submit/persist paths).

**Live-only / NOT performed (never claimed):** migration 0025 has **not been applied** to `next-nigeria`; the 42501 denial tests on `id`/`post_id`/`author_id`/`created_at`, the successful `body`/`updated_at` update, the >15-minute RLS denial and the anon checks must be run by the owner per `docs/0025-APPLY-INSTRUCTIONS.md` inside a rolled-back transaction, then the read-only verification script.
