# NEXT — QA REPORT v15.0.2 (NEXT Learn)

**Date:** 2026-12-14 (Africa/Lagos) · **Base:** v15.0.1 tree (`/home/user/NEXT`) · **Scope:** Education / Learning / Tutorials / NEXT-AI learning only, per the master implementation prompt. Community, Community Voice, posts, reports, Health access, pharmacy, provider workflows, authentication, unrelated navigation and notifications are functionally unchanged (verified below).

## 1. What changed

| File | Change |
|---|---|
| `index.html` | additive: `./src/learn.js` added to the module load list; Learning nav item relabelled "🎓 NEXT Learn"; footer version 15.0.2 |
| `src/app.js` | `learning()` / `tutorialsPage()` now delegate to `window.NEXT_LEARN_PAGE` / `window.NEXT_LEARN_TUTORIALS_PAGE` (legacy pages kept verbatim as `legacyLearning()` / `legacyTutorialsPage()` fallbacks); page titles renamed |
| `src/learn.js` | **new** NEXT Learn module: dashboard, learner profile, smart diagnostic + practice, tutorial library + 10-part lesson player, study planner, notes/resources, AI tutor deep-links, cloud save/merge via existing `learning_records` |
| `src/next-ai.js` | learning context extended (bounded profile fields, honest source note); `next-ai:open-with` deep-link event (prefill + optional send). The authenticated `next-ai` Edge Function invoke contract is unchanged |
| `src/styles.css` | appended NEXT Learn design system (cards, bars, subject tones, responsive breakpoints, mobile-first) |
| `qa/v15-integration-crosscheck.js`, `qa/integration-qa.py`, `README.md` | version/anchor expectations updated to v15.0.2 |

**Not changed (verified):** `src/backend-config.js` sha256 `97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1`; `supabase/migrations/0028` `6e41072b…d05a8`, `0029` `6510c84b…e070`; all 30 migrations present and byte-identical (integration-qa baseline check PASS); `supabase/functions/next-ai/index.ts` untouched; no new migration, no SQL executed, no RLS change, no new tables; no service-role/provider keys in any frontend file (grep + integration-qa PASS).

## 2. Storage / data model (no schema change)

- All cloud writes reuse `learning_records` (migration 0014, owner-scoped RLS, FORCE RLS) through the existing `NEXTCloud.saveMyLearningRecord` / `listMyLearningRecords`:
  - diagnostics/practice → record_type `diagnostic`, key `diag:<id>` (≤120 chars)
  - learner profile → record_type `learning_plan`, key `profile`
  - lesson completion → record_type `tutorial_progress`, key `lesson:<index>`
- Everything else (planner goals/tasks, notes, in-progress lesson state) is browser-local and labelled as such in the UI (`💾 this device` vs `☁ your NEXT account` badges).
- Cloud merge on sign-in is read-only, dedupes by record id, and never fabricates progress.

## 3. Tests actually run (all in this session, real Chromium 1247, `--no-sandbox`)

| Suite | Result |
|---|---|
| `node --check` all `src/*.js` (12 files incl. new `learn.js`) + all `qa/*.js` (18) | 30/30 parse OK |
| `qa/*.js` 18 static/smoke suites (incl. `v15-0-1-community-smoke.js` 46/46, `v15-health-learning-smoke.js`, feed-media-security 79/79, community-feed 69/69) | ALL PASS |
| `qa/integration-qa.py` | **375/375 PASS** (incl. backend-config pin, 30 migrations, NEXTCloud export line, no WELLCOME, no service-role pattern, next-ai contract intact) |
| `qa/v15-integration-crosscheck.js` | ALL PASS |
| `.cache/learn_smoke.py` — full NEXT Learn flow, desktop 1280×900 **and** mobile 390×844: dashboard, onboarding, 3 subject cards, no horizontal overflow, diagnostic setup → run → submit → result + mistake review, profile save, planner week + day toggle, tutorial library (16 lessons) + search filter, lesson player parts 1→10 + mark complete, notes page, NEXT AI deep-link prefill, legacy fallback | **52/52 PASS**, 0 page/console errors |
| `.cache/learn_matrix.py` — 16 nav pages × 2 viewports, error-panel + horizontal-overflow + console/page errors, NEXT AI panel opens from Overview | **64/64 PASS**, 0 errors |
| `.cache/learn_nav.py` — navigation correctness: gap list from a real diagnostic; weak-topic "Practise" opens setup with that exact topic prefilled; Continue Learning targets the last subject's practice; recommended lesson opens the lesson player; legacy tutorials fallback renders | **8/8 PASS** |

Not performed (not claimed): signed-in cloud round-trip against the live Supabase project (no credentials in this environment — the signed-out path, record-type allow-list and guards were verified instead); cross-device sync claims are therefore not made. No SQL was executed; migration 0029 remains PENDING USER APPLICATION as before.

## 4. Requirement traceability (highlights)

- **Journey ASSESS→LEARN→PRACTISE→FEEDBACK→TRACK** across Mathematics / English / Basic Science — implemented and browser-tested end-to-end.
- **Dashboard**: every stat computed from `state.learningHistory`, `state.tutorialProgress`, `state.studySchedule`, `state.learningGoals` or the profile; empty states say so ("No practice yet…", "—"); new learners get the onboarding card guiding to the first diagnostic.
- **Continue Learning / recommended lesson / weak topics** navigate to verified targets (tested, see §3).
- **Diagnostic/practice**: deterministic banks (extended with Nigerian-context questions — naira change, market totals, danfo fares, harmattan, generators) remain the offline fallback; difficulty modes; one question at a time with progress; early submit requires confirmation and counts unanswered as incorrect; per-objective explanations; gap list; retry; duplicate submissions cannot occur (single submit path, run state cleared).
- **Tutorials**: 16 built-in lessons, search + subject + level filters, recommended + in-progress, 10-part player (objective → intro → key idea → 2 worked examples with ₦/market/school examples → practical example → knowledge check with hint → practice → summary → complete), mark complete, next lesson.
- **NEXT AI tutor**: 6 modes deep-linked into the existing authenticated Edge Function via `next-ai:open-with`; prefills instruct step-by-step teaching, hints before answers, Nigerian examples, uncertainty admission, and "not official curriculum" labelling. Learning context only — the request body still contains only `learningContext`/`tutorialContext` (no community/health data); Edge Function file untouched.
- **Planner**: weekly goals, per-day ticks (local-date keys matching the legacy planner), per-subject minutes, tasks; streak computed only from real recorded days; honest reminder wording.
- **Resources**: notes are device-local, never uploaded, never sent to AI unless the user pastes them; the legacy source-study/lesson-studio features remain reachable.
- **Accessibility**: all controls are native buttons/inputs (keyboard reachable), `role=radio` options with `aria-checked`, progress bars with ARIA, existing app-wide text-size scaling (`body{zoom:var(--next-text-scale)}`) and reduced-motion support apply, mobile-first CSS with no horizontal overflow at 390px (tested).

## 5. Fresh-package verification (post-zip)

- `NEXT-v15.0.2-NEXT-Learn.zip`: `unzip -t` clean, 115 entries; extracted tree byte-identical to `/home/user/NEXT` (`diff -r` empty).
- sha256 `a4b108821d9b0386522d8baaf55caf0352536eccdcec897f11de9a8f92a19119`, recorded in `/home/user/SHA256SUMS-v15.0.2.txt`.
- `.cache/fresh152_browser.py` against the fresh extraction (desktop 1280×900 + mobile 390×844): dashboard renders, `NEXT_LEARN.version === '15.0.2'`, 16 tutorial cards, footer 15.0.2, **10/10 PASS, 0 errors**.

**Deliverable:** `/home/user/NEXT-v15.0.2-NEXT-Learn.zip` · sha256 `a4b108821d9b0386522d8baaf55caf0352536eccdcec897f11de9a8f92a19119`
