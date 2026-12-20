# NEXT — QA REPORT v15.0.3 (NEXT Learn Integration Fix)

**Date:** 2026-12-17 (Africa/Lagos) · **Base:** v15.0.2 (`NEXT-v15.0.2-NEXT-Learn.zip`) · **Scope:** Education/Learning/Tutorials/learning-NEXT-AI only. No Community, Voice, Health, pharmacy/provider, auth, nav or notification changes.

## 1. Storage paths — inspected and confirmed (the actual sources)

| Data | Storage | Cloud |
|---|---|---|
| Diagnostic/practice history | `state.learningHistory` in localStorage key **`next-prototype-v10`** (app `STORAGE_KEY`) | saved per result as `learning_records` type **`diagnostic`**, key `diag:<id>` (migration 0014, owner RLS); restored on sign-in |
| Tutorial progress | `state.tutorialProgress` in `next-prototype-v10` | saved as type **`tutorial_progress`**, key `lesson:<index>`; restored on sign-in |
| Learner profile (NEXT Learn) | localStorage key **`next-learn-profile-v1`** (profile only — never contains history) | saved as type **`learning_plan`**, key **`profile`**; **restored on sign-in since v15.0.3** |
| Learning goals / study schedule / tasks | `state.learningGoals` / `state.studySchedule` / `state.learningTasks` in `next-prototype-v10` | `learning_plan`/`workspace` snapshot (pre-existing v15.0.2 behavior); treated as cloud-restored when read back, device-local otherwise |
| Notes/resources | `next-learn-notes-v1` | **never uploaded, never sent to AI** |
| Legacy teacher learner profiles | `state.learnerProfiles` in `next-prototype-v10` | workspace snapshot only (unchanged) |

## 2. Files changed in v15.0.3

| File | Change |
|---|---|
| `src/learn.js` | added `buildLearningContext()` / `buildTutorialContext()` (single source of truth reading the storage above, per-entry `origin: "cloud"\|"device"`, weak topics, cloud-restored counts, bounded profile fields); added `validateCloudProfile()` + `restoreCloudProfile()` with a deterministic conflict rule; profile view shows restore/sync status |
| `src/next-ai.js` | `getLearningContext()` / `getTutorialContext()` now delegate to the `NEXT_LEARN` builders (honest bounded fallback kept); request contract unchanged |
| `src/app.js` | pre-existing auth-changed learning merge now marks cloud-restored entries `source:"cloud"` (diagnostics + workspace-restored history/tutorial progress) so restored records are never described as device-local or vice-versa |
| `supabase/functions/next-ai/index.ts` | learning-related instructions + `sanitizeLearningContext` / `sanitizeTutorialContext` + CURRENT USER CONTEXT text updated to distinguish `learning_records`-backed diagnostics/profile/tutorial completions from device-local planner schedules and notes; new bounded fields (origin, weakTopics, learnerLevel/Goal/Interests, cloudRestored, signedIn, cloudRestoredLessons) pass through validation. JWT auth, invocation contract, RLS reads, 429/503 rate limits, provider credentials server-side, Gemini/fallback, input validation, memory/personalisation, and ALL Community/Health safety instructions untouched (verified by line diff: only learning lines changed; `tsc` error profile identical to v15.0.2 baseline) |
| `index.html` | footer version 15.0.3 |
| `qa/integration-qa.py`, `qa/v15-integration-crosscheck.js`, `README.md` | version/anchor updates + v15.0.3 changelog entry |

## 3. Cloud profile restoration — deterministic conflict rule (implemented in `restoreCloudProfile`)

1. Cloud retrieval failure → local profile untouched, no error surfaced as sync.
2. Local profile never saved (no `updatedAt`) → adopt cloud (fresh device).
3. Local was synced before (`cloudSavedAt` set) → strictly newer `updated_at` wins; tie keeps local.
4. Local edited but never synced → **local always wins** (never overwrite unsynced local edits).
5. Any present-but-invalid field in the cloud record → whole record rejected, local preserved.

Only records already scoped to the authenticated user are read (`listMyLearningRecords` filters `user_id` server-side under FORCE RLS); no other user's records can enter the browser session.

## 4. Tests executed (all in this session)

**Static / contract:**
- `node --check` all `src/*.js` — OK. `tsc --strict` on `supabase/functions/next-ai/index.ts` — error profile **identical** to the v15.0.2 baseline (only pre-existing Deno-env implicit-any notes).
- `qa/*.js` 18 suites — ALL PASS (incl. v15.0.1 community smoke 46/46, community-feed 69/69, feed-media-security 79/79).
- `qa/integration-qa.py` — **375/375 PASS** (backend-config pin, 30 migrations byte-identical, NEXTCloud export line, no WELLCOME/service-role patterns, next-ai invoke contract intact).
- `qa/v15-integration-crosscheck.js` — ALL PASS.

**Real Chromium (chromium-1247, `--no-sandbox`), desktop 1280×900 + mobile 390×844:**
- `.cache/learn_smoke.py` (full NEXT Learn UI flow, both viewports) — **52/52 PASS**, 0 page/console errors.
- `.cache/learn_matrix.py` (16 pages × 2 viewports, overflow + error-panel + console checks, NEXT AI panel) — **64/64 PASS**.
- `.cache/learn_nav.py` (navigation correctness) — **8/8 PASS**.
- `.cache/learn_cloud.py` (Task-4 data flow) — **28/28 PASS**: signed-out diagnostic/tutorial/profile stay local with nothing written to cloud; learning context built from real storage with `origin:"device"`, `cloudRestored:0`, `signedIn:false`, weak topics + profile fields, no notes content; request-body contract keys unchanged; signed-in saves use exactly `diagnostic`/`diag:*`, `tutorial_progress`/`lesson:*`, `learning_plan`/`profile`; reload ("second device") restores diagnostics/tutorial progress/profile from the user's records with `source:"cloud"`/`restoredFromCloud`; post-restore AI context marks `origin:"cloud"` with counts; cloud list failure preserves local data; conflict rules 11b/11c/11d verified; overview/community/voice/health/settings still render; zero page errors.

## 5. Tests NOT executed — limitations (nothing invented)

- **No live Supabase round-trip**: this environment has no credentials/session for `next-nigeria` (ref `uvzreyitzqmncfqdkzwy`), so signed-in cloud paths were exercised against a **mocked `window.NEXTCloud`** (save/list backed by localStorage, user-scoped) plus captured invoke bodies. These are frontend contract tests, **not live-cloud tests**; RLS/DB behavior was verified read-only by contract inspection only. No SQL was executed; migration 0029 remains PENDING USER APPLICATION.
- Signed-out users cannot invoke NEXT AI at all (pre-existing product behavior, preserved) — path 4 was verified via the exact context object the frontend builder produces and a captured (mocked) request body.
- Cross-device sync is only claimed for records actually retrieved and marked; planner schedules/notes are never claimed as synced.

## 6. Protected-scope confirmation

- `src/backend-config.js` sha256 `97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1` — **byte-identical**.
- Migrations 0001–0029 present, **byte-identical** (0028 `6e41072b…d05a8`, 0029 `6510c84b…e070`); no new migration, no SQL executed, no schema change, RLS untouched.
- Edge Function: only learning instruction/sanitizer lines changed (line-diff vs v15.0.2 listed in §2); JWT/429/503/credentials/fallback/validation/Community/Health instructions unchanged.
- No WELLCOME infrastructure; no provider keys in frontend (grep + integration-qa PASS).

## 7. Deliverable

`/home/user/NEXT-v15.0.3-NEXT-Learn-Integration-Fix.zip` — **sha256 `33f5b29b2644925a63ef6f3334f337ced1162e0a69b5631241371665b60a6191`** (also in `/home/user/SHA256SUMS-v15.0.3.txt`), 116 entries, `unzip -t` clean, extracted tree byte-identical to `/home/user/NEXT` (`diff -r` empty).

## 8. Fresh-package verification (post-zip)

`.cache/fresh153_browser.py` against the fresh extraction (desktop 1280×900 + mobile 390×844): dashboard renders, `NEXT_LEARN.version === '15.0.3'` with both context builders, learning context carries `origin`/`cloudRestored`/`weakTopics`, footer 15.0.3, 16 tutorial cards — **8/8 PASS, 0 errors**.
