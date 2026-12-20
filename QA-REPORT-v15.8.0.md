# NEXT — QA REPORT v15.8.0 (Integrated NEXT AI Workspace & Intelligent Learning Experience)

**Date:** 2026-12-18 (Africa/Lagos) · **Baseline verified before editing:** active workspace was confirmed to be exactly v15.7.0 — `sha256(NEXT-v15.7.0-RYZE-Final-Submission.zip) = e6301d3a21ca390554dd0611d51ef5f22f71960ceb68f42cbe66a16301065955` (matches `SHA256SUMS-v15.7.0.txt`), footer `Version 15.7.0`, `NEXT_LEARN.version = '15.7.0'`, and all protected-file hashes matched their pins. No rollback was needed.

**Scope built in v15.8.0 (implementation, not audit):** (A) NEXT AI expand/restore workspace mode on the same panel instance; (B) original articulated "NEXT Buddy" teaching character with speechSynthesis controls; (C) interactive character-led teaching sessions for Primary / JSS / SSS / University / Adult-lifelong learners with level adaptation, questions throughout, non-shaming corrections, adaptive remediation, practice + mastery check and genuine progress recording; (D) in-AI verified video learning from a verified YouTube catalogue with exact `start`/`end` segments and labelled deterministic fallback; (E) one integrated journey (character → mid-lesson question → adaptive feedback → video segment → return → mastery recorded). Static vanilla-JS SPA, no new dependencies, no provider keys, no deployment.

## 1. Protected files — UNCHANGED (re-verified after all edits)

| File | sha256 (matches pin) |
|---|---|
| `src/backend-config.js` | `97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1` |
| `src/auth.js` | `61f464dd450c643d29fbddffb2d7b1b482b01a457aaa7cd1b809f2c5027878fc` |
| `src/cloud.js` | `8f3a4b2278d776fd5990ad1320cccccfbf0238be91131bae7a617e909497968c` |
| `supabase/functions/next-ai/index.ts` | `53ccd61e549071a451a956cbf4712dd0e590bc8affa08b53d5584b770acbf124` |

Migrations / RLS / auth boundaries untouched (no SQL run, no schema change). Community / Community Voice / Health / reporting / provider modules untouched.

## 2. Changed files in v15.8.0

| File | Change |
|---|---|
| `index.html` | footer `Version 15.8.0`; dynamic loader list gains `./src/learn-video.js`, `./src/next-buddy.js` (after `learn.js`) |
| `src/next-ai.js` | additive only: Expand/Restore button in header (`#nextAiExpand`, aria-expanded, Esc handler, body class), `setExpanded()` toggling one class on the SAME panel; learning & video side panel (`#nextAiSide`) with "Start a live teaching session" (dispatches `next-learn:open-session`), verified-video recommendation + segment player mount; `window.NEXT_AI` API. No existing handler, storage, history, settings or edge-function code was modified |
| `src/learn.js` | `version: '15.8.0'`; profile `LEVELS` extended with `University`, `Adult / lifelong learner`; new session engine (`SESSION_LEVELS`, `LEVEL_EXAMPLES`, `buildSessionPlan`, `aiRemediation` via existing authenticated `next-ai` with strict JSON validation and labelled fallback), session views (`session-setup`, `session`), buddy mount/voice controls, session video overlay, handlers (`session-pick/next/retry/video/close-video/voice`), `finishSession` recording genuine progress through the existing `recordDiagnosticResult` → `learning_records` local/cloud path, `postRender` buddy lifecycle |
| `src/learn-video.js` | NEW — verified 4-entry YouTube catalogue (`3TklZi6MeJ4`, `Be-dJqMXUUk`, `kHgZb_IKwlM`, `sQK3Yr4Sc_k`), `matchVideo`, `aiPickSegment` (existing `next-ai` edge + strict validation + labelled deterministic fallback), `mountPlayer` (youtube-nocookie iframe with `start`/`end`, YT IFrame API segment-end detection when available, open-on-YouTube / back controls) |
| `src/next-buddy.js` | NEW — original articulated SVG character (hips/knees/feet, shoulders/elbows/hands, head/eyes/brows/mouth), rAF pose engine with 7 states, speechSynthesis speak/pause/resume/stop/mute with mouth sync, unsupported + reduced-motion handling, no external assets |
| `src/styles.css` | additive styles for expanded workspace (grid areas on the same panel), side panel, video player, buddy/session UI, overlays, responsive + reduced-motion rules |
| `README.md` | v15.8.0 changelog entry |
| `qa/integration-qa.py`, `qa/v15-integration-crosscheck.js` | version pins updated 15.7.0 → 15.8.0; loader-list allowance extended with the two new modules |
| `demo/screenshots/11…18-*.png` | 8 new real captured screenshots |
| `QA-REPORT-v15.8.0.md` | this report |

## 3. Test results

### PASSED (executed in this environment)
- `node --check` on every `src/*.js` and `qa/*.js` — all OK.
- **New targeted real-browser QA (`v180_qa.py`, Chromium, served over `http://127.0.0.1:8099`): 54/54 PASS**, including: footer/version 15.8.0; `NEXT_VIDEO` catalogue = 4 verified entries; `matchVideo('Mathematics','fractions')` → verified Fractions video `3TklZi6MeJ4`; AI panel opens; **expand applies class, aria-expanded, SAME `#nextAiMessages` node and SAME draft input text preserved across expand → Esc → re-expand; exactly one panel/messages instance in the DOM**; side panel visible with video recommendations; expanded + mobile have no horizontal overflow; side-panel and session video mount `youtube-nocookie.com/embed/…&start=…&end=…` iframes with the segment source labelled; session setup shows all 5 levels incl. University + Adult; buddy SVG has 11 articulated groups / 23 shapes and animates over time; `setState('celebrate')`, mute/stop callable, `speechSupported` reported honestly; session walks to completion, shows score X of Y, honest mastery text, and **records exactly one `teaching-session` entry in the learning history (local `next-prototype-v10`)**; video overlay opens/closes with session state kept; wrong answer shows a **labelled built-in remediation ("NOT AI-generated")** when signed out; zero unexpected console/page errors on desktop and mobile (390px).
- **Regression (all re-run after the changes, all green):** `qa/*.js` smokes all PASS (incl. v15-health-learning 13/13, community 46/46, feed-media-security 79/79, perf-ux 37/37); `qa/integration-qa.py` **375/375**; `qa/v15-integration-crosscheck.js` **ALL PASS**; browser harnesses: learn_smoke **52/52**, learn_nav **8/8**, learn_matrix **64/64**, ai_quiz **26/26**, practice **23/23**, explain **26/26**, journey **30/30**, journey_e2e **29/29**, learn_cloud **28/28**, visual **86/86**.
- **LIVE read-only probes (`live_verify.py`): 8/8 PASS** — Supabase client initialised from `backend-config.js`; signed-out `getSession` → no session; anon `learning_records` SELECT denied by RLS (42501); `next-ai` without user JWT → 401; signed-out dashboard renders; signed-out AI quiz uses the labelled built-in fallback; auth token endpoint reachable, bad credentials → `invalid_credentials` (no account created).
- **Video verification (network, 2026-12-18):** all four catalogue IDs returned YouTube **oEmbed HTTP 200** (exists + embedding permitted) with Public watch pages; segment timestamps come from **creator-provided chapter lists in the video descriptions** (Parts of Speech: 00:19/00:31/01:28…; Photosynthesis TOC: 1:16/1:32/1:43/1:57/2:42/7:55) or the full verified length where the creator gave no chapters. Three guessed IDs that returned oEmbed 404 were rejected and are not used.
- Screenshots `demo/screenshots/11…18-*.png` captured from the real running app (floating AI panel, expanded workspace with side panel, animated character in a live session, mid-lesson question, adaptive feedback, verified video segment overlay with labelled fallback, mobile 390px expanded AI, mobile live session) — no mockups.

### FAILED
- None. (One real defect was found and fixed during v15.8.0 testing: advancing to a question step did not set `phase='question'`, which blanked the session view; fixed and re-verified 54/54.)

### BLOCKED (with exact blocker + next requirement)
- **Authenticated (signed-in) flows are not verifiable here:** real `next-ai` replies, AI-generated remediation/segment selection, and authenticated `learning_records` save/cloud retrieval/cross-user ownership. Blocker: no authorised test-account credentials exist in this environment and none may be invented. Next requirement: an owner-provided test account (email/password) or a signed-in session cookie, after which the same harnesses can exercise the authenticated paths. Until then the app is verified to fall back safely and label the fallback.

### MOCKED
- None of the reported results are mocked. The pre-existing mock harnesses (which override `functions.invoke` and record `window.__aiCalls`/`__invokeMode`) were used only by the older QA scripts for AI-quiz unit-style flows, exactly as in v15.7.0; no mocked result is presented as live in this report.

### NOT EXECUTED / UNVERIFIED
- Deployment to any host (no public URL exists; nothing was deployed; deployment steps remain owner-approval-only documentation).
- Real YouTube playback inside the embedded player (headless Chromium cannot confirm actual video frames; the embed URL, `start`/`end` parameters, oEmbed-200 embeddability and public watch pages were verified, and the iframe loaded the real player chrome in screenshots).
- speechSynthesis audible output in this environment (Chromium headless reports `speechSupported: true`; controls were exercised programmatically; actual audio output was not verified).
- Cross-device cloud sync of the new `teaching-session` records (requires authenticated session — see BLOCKED).

## 4. Honesty / labelling guarantees implemented
- AI vs deterministic fallback is always labelled in the UI ("✦ Explanation from NEXT AI" vs "Built-in explanation … NOT AI-generated"; video segment "chosen by NEXT AI" vs "Deterministic verified recommendation … NOT AI-chosen").
- Mastery is never claimed from mere completion: the session completion view states the 80%-of-check-questions bar and records practice vs mastery accordingly; progress entries are only written from actually answered questions.
- No AI curriculum-verification or exam-guarantee claims anywhere; lesson/question banks are described as built-in practice material.
- No invented video IDs or timestamps; no scraped/restricted transcripts; embeds use `youtube-nocookie` with documented `start`/`end`.

## 5. Remaining limitations
- The verified video catalogue is intentionally small (4 videos) — only entries with oEmbed-200 + public page + creator chapters (or full length) are included; expanding it requires the same verification per video.
- AI segment selection and AI remediation require a signed-in user; signed-out learners always get the labelled deterministic path (verified working).
- The expanded workspace side panel becomes an overlay drawer below 820 px (by design, to avoid horizontal overflow).
- `speechSynthesis` voice quality/availability is browser-dependent; when unsupported the lesson remains fully readable and the character still animates, with an explicit note.

## 6. Required approvals / external dependencies / costs
- **Approvals required (not granted, not performed):** any deployment to a hosting account; any paid voice/AI service; any change to Supabase schema/RLS/auth; providing test-account credentials.
- **External dependencies (existing, unchanged):** Supabase project `https://uvzreyitzqmncfqdkzwy.supabase.co` (publishable anon key only in the browser; service_role never exposed), the existing `next-ai` Edge Function, YouTube IFrame embeds (youtube-nocookie) for the verified catalogue, browser `speechSynthesis` (optional).
- **Costs:** none incurred — no new dependencies, no paid services, no API keys, no deployment. YouTube embeds and speechSynthesis are free/browser-local.

## 7. Packaging
- `NEXT-v15.8.0-Integrated-AI-Learning-Experience.zip` — byte-identical copy of the workspace `NEXT/` tree; sha256 recorded in `SHA256SUMS-v15.8.0.txt`; verified to extract cleanly, diff-identical to the workspace, and pass a fresh-extract browser smoke.

---

# Verification addendum — targeted verification & bug-fix pass (2026-12-18, after packaging)

Re-verified the shipped v15.8.0 exactly as released (workspace confirmed **byte-identical** to the ZIP `f6a24af2…607e57`; `unzip -t` clean; checksum matches `SHA256SUMS-v15.8.0.txt`). **No source defects were reproduced, so no source changes were made and the original ZIP stands** (per the rule: refresh the ZIP only when source changes are necessary).

## Build/check commands
- The project is a static vanilla-JS SPA with **no `package.json`**, so `npm run check` / `npm run build` **do not exist** (NOT APPLICABLE — not invented). The equivalent gates were run instead: `node --check` on all 30+ `src/*.js` and `qa/*.js` — all OK; `qa/integration-qa.py` **375/375 PASS**; `qa/v15-integration-crosscheck.js` **ALL PASS**; all 18 `qa/*.js` browser smokes **ALL PASS**.

## 1. Authenticated NEXT AI
- **Signed-out fallback (real, LIVE):** wrong answer in a live session → remediation badge "Built-in explanation (NEXT AI unavailable) — NOT AI-generated"; video segment pick signed out → `source: "deterministic"`, reason "signed out — using the deterministic verified recommendation"; signed-out chat send handled without crash (error path, 2 bubbles). PASS.
- **Strict response validation (MOCKED invoke, real validation code path):** garbage text, out-of-range index (99), non-integer index (1.5), negative index, missing `why`, and edge error → all rejected → labelled deterministic fallback ("AI response failed validation" / "NEXT AI could not be reached"); one well-formed valid reply → accepted as `source: "ai"` with a catalogue segment only. 7/7 behave correctly. Labelled MOCKED (no credentials exist to drive the real edge as a user).
- **Network failure simulation (routes aborted):** `aiPickSegment` → deterministic fallback, no crash. PASS.
- **Unauthorized requests remain rejected (LIVE):** anon `learning_records` SELECT → body code **42501**; anon INSERT → **42501**; `next-ai` without user JWT → HTTP **401**. No service_role/service-key material in any browser-served JS (grep of all served files). PASS.
- **BLOCKED:** the real *signed-in* AI explanation/remediation workflow and authenticated `next-ai` calls — exact blocker: **no owner-provided test account/credentials exist in this environment and none may be invented**. Next required action: owner supplies a test account (or a signed-in session), then the same harnesses exercise the authenticated path. Authentication was not weakened anywhere.

## 2. Cloud learning progress
- **Local persistence (real browser):** teaching-session result saved to `next-prototype-v10`; after a **full reload/reopen** the record is still there (before=1, after=1) and the dashboard shows recorded activity — no silent loss. PASS.
- **Local/cloud non-overwrite:** `learn_cloud.py` **28/28 PASS** (merge logic, device/cloud marks, ownership) re-run. PASS.
- **Authorization failure (LIVE):** anon read/write on `learning_records` → 42501 (above). PASS. RLS/policies untouched (`supabase/` diff-identical to the frozen v15.7.0 release; 30 migrations unchanged).
- **Network failure:** cloud/AI calls abort → labelled local fallback + toast path (above). PASS.
- **BLOCKED:** saving/retrieving learning progress for an *authorized* user across refresh (authenticated `learning_records` insert/select and cross-user ownership) — same credential blocker as §1.

## 3. Video learning (all catalogue entries, real browser)
- All **4 entries** (`3TklZi6MeJ4`, `Be-dJqMXUUk`, `kHgZb_IKwlM`, `sQK3Yr4Sc_k`) mounted via `mountPlayer` in Chromium; each `iframe` **load event fired** with `https://www.youtube-nocookie.com/embed/{id}?…&start=…&end=…` (e.g. parts-of-speech noun segment `start=31&end=65`; photosynthesis light reactions `start=162&end=475`). PASS.
- Segment selection per subject/topic bounds-checked (`0 ≤ start < end ≤ durationSec`); signed-out picks deterministic and labelled. PASS.
- Session video overlay opens with a loaded embed; **lesson state (progress bar, answered count, current step) identical before/after open+close** — return-to-lesson preserves state. PASS.
- **Distinction kept:** iframe `load` = embed document loaded (verified); **actual video frame playback is NOT VERIFIED in headless Chromium** (no decoder proof) — reported honestly.

## 4. NEXT Buddy and speech
- **All 7 states** (idle, speaking, pointing, thinking, encouraging, celebrate, correct) produce **7/7 distinct articulated pose signatures** (11 limb groups). PASS.
- Speech controls: `speak/pause/resume/mute/stop` all callable with no exceptions; `speechSupported` reported honestly; **mouth-sync rAF code path verified** (12 distinct mouth shapes over 1.4 s while the speaking flag is set). Headless Chromium has **0 speech voices**, so `utterance.onstart` never fires there — **audible playback is NOT VERIFIED** in this environment (would need a real device/browser with voices); on a normal browser the sync path proven here runs on `onstart`.
- **Reduced motion:** `motionScale` = 0.25 under `prefers-reduced-motion: reduce` vs 1 normal (live `matchMedia` listener also wired). PASS.
- **Unsupported speech environment** (speechSynthesis deleted pre-load): API + instance report `supported:false`, `speak()` returns `{supported:false}` gracefully, and the session voice control shows "🔇 Voice off" with an explicit "not supported in this browser" note, no crash. PASS.

## 5. Responsive experience
- Desktop 1440×900 and mobile 390×844: **complete teaching journey runs to completion at both widths**; buddy rendered (150px/110px); all *visible* session controls inside the viewport (hidden-overlay controls excluded); **no horizontal overflow** anywhere. PASS.
- **5× expand/restore at both widths:** same `#nextAiMessages` node (single panel/messages instance in the DOM), draft input text, **scroll position (120px), settings-drawer open state, and conversation bubble count** all preserved across every switch; Escape restores; expand button within viewport. PASS.
- No clipped/hidden controls found; zero unexpected console/page errors in every scenario. PASS.

## 6. Regression and protection
- Full suite re-run, all green: `node --check` all files; `qa/*.js` 18/18 ALL PASS; integration-qa **375/375**; crosscheck ALL PASS; browser harnesses v180_qa **54/54**, learn_smoke 52/52, learn_nav 8/8, learn_matrix 64/64, ai_quiz 26/26, practice 23/23, explain 26/26, journey 30/30, journey_e2e 29/29, learn_cloud 28/28, visual 86/86, live_verify **8/8 LIVE**.
- Protection: `src/backend-config.js`, `src/auth.js`, `src/cloud.js`, `supabase/functions/next-ai/index.ts` hashes match pins **and** are diff-identical to the frozen v15.7.0 ZIP; `supabase/` (30 migrations, RLS, functions) diff-identical to v15.7.0; changed source files are only `index.html`, `src/learn.js`, `src/next-ai.js`, `src/styles.css` + new `src/learn-video.js`, `src/next-buddy.js`. No SQL run, no schema/RLS/auth change, no deployment.

## 7. Release package
- `NEXT-v15.8.0-Integrated-AI-Learning-Experience.zip` — sha256 **`f6a24af2127b60c69d271909738f0262d01876c10de7e3142c8662546e607e57`** (matches `SHA256SUMS-v15.8.0.txt`), 154 files, `unzip -t` clean, extracts byte-identical to the workspace, fresh-extract browser smoke ALL PASS. **No refreshed ZIP was created because no source changes were necessary** (this addendum is a documentation update in the workspace; the shipped ZIP's embedded copy of this report predates the addendum — app source inside the ZIP is identical to the workspace). Nothing deployed; no public URL claimed.

## Result summary
- **PASS:** everything executable in this environment (see above; 0 reproduced defects, 0 fixes required).
- **FAIL:** none.
- **BLOCKED:** all authenticated-user flows (real signed-in AI explanations/remediation/segment picks, authenticated `learning_records` save/retrieve/cross-user ownership) — requires an owner-provided test account; no credentials were invented and auth was not weakened.
- **MOCKED:** only the AI-reply validation cases (mocked `functions.invoke` + fake user object to reach the real validation code); always labelled MOCKED, never presented as live.
- **NOT VERIFIED:** audible speech output (headless has 0 voices), actual decoded video playback frames, authenticated cloud sync, any deployment.
- **Next required action:** owner provides a test account (email/password or session) → re-run the same harnesses signed-in to verify the authenticated AI + cloud paths; optionally a real device/browser with voices and video decoding to verify audible narration and playback.
