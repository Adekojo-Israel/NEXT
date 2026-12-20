# NEXT — QA REPORT v15.0.4 (NEXT Learn Verification Release — RYZE Hacks 2026 Stage 3)

**Date:** 2026-12-17 (Africa/Lagos) · **Base:** v15.0.3 (`NEXT-v15.0.3-NEXT-Learn-Integration-Fix.zip`) · **Method:** actual verification in real Chromium, defects found were fixed and re-verified; nothing was left as a recommendation-only list.

## 1. Exact files changed in v15.0.4 (vs v15.0.3, byte-diff)

| File | Change |
|---|---|
| `src/learn.js` | **Defect fix:** setup form now honours `view.setup.count`, so the result-page **Retry re-runs the same question count** (previously a 5-question diagnostic retry silently became 10 questions). Version string 15.0.4. |
| `src/app.js` | **Accessibility fix:** new `nextReducedMotionEnabled(p)` helper; all three `reduce-motion` toggle sites now honour OS-level `prefers-reduced-motion` unless the user explicitly saved `reducedMotion:false`. |
| `src/styles.css` | **Scoped to `.learn-shell` only:** touch targets ≥40px (buttons/inputs/selects) and ≥48px (answer options), 20px checkboxes, `:focus-visible` outline, `@media (prefers-reduced-motion: reduce)` guard for progress-bar/option transitions. |
| `index.html` | footer version 15.0.4 |
| `qa/integration-qa.py`, `qa/v15-integration-crosscheck.js`, `README.md` | version/anchor updates + v15.0.4 changelog entry |

**Byte-identical to v15.0.3 (verified by zip diff):** `src/backend-config.js`, `src/auth.js`, `src/cloud.js`, `src/next-ai.js`, all other `src/*.js`, `supabase/functions/next-ai/index.ts`, all 30 migrations, all other files (102 unchanged). No new files. No migration changes.

## 2. Defects found by verification and fixed

1. **Retry count bug** — found by the journey test (retry of a 5-question diagnostic produced "Question 1 of 10"); root-caused to the setup form ignoring `setup.count`; fixed and re-verified (journey check 8: fresh 5-question result, history=2).
2. **OS reduced-motion ignored** — found by emulating `reduced_motion="reduce"`: the `reduce-motion` class was removed at init by two later toggle sites that only read the saved pref; fixed at all three sites; re-verified in three contexts (OS reduce → applied; no-preference → not applied; explicit user off + OS reduce → not applied).
3. **Touch targets 33–35px** on dashboard buttons — found by the viewport matrix at all 7 sizes; fixed with scoped min-heights; re-verified (all learn controls ≥36px, options ≥48px).

## 3. Task 1 — complete learner journey (REAL browser storage, localStorage)

`.cache/journey_qa.py` — **30/30 PASS**, 0 console/page errors: onboarding → profile create/edit (single record, `next-learn-profile-v1`) → setup fields (subject/level/topic/difficulty/count) → diagnostic run with progress → scoring n/5 + % → 5 per-objective explanations → weak topics from real answers → weak-topic targeted practice (topic prefilled) → retry (fresh 5-question result) → tutorial search (science→4) and subject filter (English→4) → lesson player Part 1 of 10 → completion persisted → Continue Learning (real target) → recommended lesson → planner week + goals saved + study-day tick → per-subject progress + "this device" label → achievements + streak → all six AI tutor modes → learning context accuracy (2 real entries, weak topics, profile level, `cloudRestored:{diagnostics:0,lessons:0}`, `signedIn:false`) → tutorial context shows 1 completed lesson → signed-out fully local, no cloud writes.

## 4. Task 2 — visual / responsive / accessibility matrix

`.cache/visual_qa.py` — **86/86 PASS** at **360, 390, 430, 768, 834, 1280, 1440 px** (plus reduced-motion and tab-persistence contexts): no horizontal overflow on learning/tutorials; no overlapping buttons/cards; no clipped text; touch targets ≥36px after fix; progress bars visible with `aria-valuenow`; keyboard Tab lands on a control with a visible focus ring and Enter activates the primary action; tutorial search empty state; notes empty state; active tab `#tutorials` survives reload; zero console errors at every viewport. Reduced motion: class applied under OS preference, bars' transitions disabled.

## 5. Task 3 — regression & security

- File-level: all protected files byte-identical to v15.0.3 (table in §1); `backend-config.js` sha256 `97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1`; migrations 0028 `6e41072b…d05a8`, 0029 `6510c84b…e070`, all 30 present and unchanged; Edge Function untouched this release.
- `qa/*.js` 18 suites ALL PASS; `qa/integration-qa.py` **375/375**; `qa/v15-integration-crosscheck.js` ALL PASS; `node --check` all `src/*.js` OK.
- Browser regression after fixes: learn_smoke **52/52**, learn_matrix (16 pages × 2 viewports) **64/64**, learn_nav **8/8**, learn_cloud **28/28**, journey **30/30**, visual **86/86** — all with 0 console/page errors.
- Secret scan: no `service_role`/`sb_secret`/provider keys in any frontend file (only pre-existing "never expose" warning strings); the Edge Function keeps the provider key server-side (`x-goog-api-key` header from a server variable, unchanged). No WELLCOME references (only pre-existing "do not use WELLCOME" warnings). No client-side auth bypass (auth.js untouched). RLS assumptions unchanged; `listMyLearningRecords` remains `.eq("user_id", user.id)` under FORCE RLS.
- **Cross-user leakage negative test:** a mock store containing another user's diagnostic + profile rows → only the signed-in user's records were restored (`ids: mine`, profile not overwritten by `OtherUser`).
- **No unintended notes upload:** notes read/write only `next-learn-notes-v1` in localStorage; the AI learning context contains no notes content (verified in captured request bodies).
- **No inaccurate sync claims:** context/UI label device vs cloud per entry; planner schedules and notes are never described as synced.

## 6. Task 4 — learning data flow, test classes clearly separated

| Class | Coverage | Result |
|---|---|---|
| Real browser storage (localStorage, signed out) | journey items 1–18, smoke, nav, matrix, visual | all PASS (above) |
| Mocked Supabase/cloud (user-scoped mock; **not live**) | learn_cloud.py items 19–20: signed-in saves (`diagnostic`/`diag:*`, `tutorial_progress`/`lesson:*`, `learning_plan`/`profile`), reload restore with `source:"cloud"`, post-restore AI context `origin:"cloud"`, cloud-failure preserves local, 3 conflict rules, cross-user negative | **28/28 PASS** |
| Static / contract | node --check, tsc (edge fn error profile identical to v15.0.3 baseline), 18 qa suites, integration-qa 375/375, zip byte-diffs, secret scans | all PASS |
| **Actual live Supabase tests** | **NONE — no credentials/session available in this environment. No live-cloud result is claimed anywhere.** | not executed |

## 7. Outstanding limitations (honest)

- No live signed-in Supabase round-trip was possible; mocked-cloud results are frontend contract tests only. Migration 0029 remains PENDING USER APPLICATION; no SQL was executed; nothing was deployed; the schema is unchanged.
- Signed-out users cannot invoke NEXT AI (pre-existing product behavior, preserved); their AI context was verified via the exact builder output + captured (mocked) request body.

## 8. Deliverable & integrity

- **`/home/user/NEXT-v15.0.4-NEXT-Learn-Verification.zip`** — **sha256 `828cc71cd002de9eb35ee6800a30edbb1802c1f8d18ae20eb9f87517c2be296e`** (in `/home/user/SHA256SUMS-v15.0.4.txt`), 117 entries, `unzip -t` clean, extracted tree byte-identical to `/home/user/NEXT` (`diff -r` empty).
- Fresh-extraction browser check (`fresh154_browser.py`, desktop 1280 + mobile 390): dashboard renders, `NEXT_LEARN.version==='15.0.4'`, footer 15.0.4, 16 tutorial cards, **retry-count regression check passes on the packaged ZIP (count stays 5)**, 0 errors — **6/6 PASS**.
