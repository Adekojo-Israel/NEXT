# NEXT — QA REPORT v15.5.0 (Complete Learning Journey & RYZE Demo Readiness)

**Date:** 2026-12-18 (Africa/Lagos) · **Base:** v15.4.0 · **Scope:** Stage 8 — make the whole journey coherent from the dashboard; no new disconnected features, no redesign.

> Live authenticated AI/Supabase behaviour remains unverified from this environment (no credentials). All AI/cloud scenarios are real-browser tests against a **mocked** Edge Function / user-scoped cloud and are labelled mocked. No SQL executed, nothing deployed; migrations 0028/0029 applied per the project owner and untouched here.

## 1. Exact changed files in v15.5.0 (vs v15.4.0)

| File | Change |
|---|---|
| `src/learn.js` | **Journey integration (additive):** (a) new **"▶ Your next step"** dashboard card — computes the single best next action from real recorded state (first incomplete journey step), with the working Continue action alongside; (b) new **"Your learning journey"** tracker (Assess → Identify weak topics → Learn → Practise → Explain mistakes → Revise → Measure improvement) whose ✓ marks come **only** from actual records (history, gaps, tutorial completions, explanation log, notes/schedule, ≥2 attempts per subject) — "N/7 steps done · from real records only"; (c) helpers `journeySteps()`, `nextStep()`, `weakestSubject()`, `recentActivity()`; (d) AI quiz and diagnostics now default to the **weakest subject from real scores** and prefill the top weak topic; (e) "Recent practice results" became a merged **"Recent learning activity"** feed (diagnostics, AI quizzes with AI/built-in label, targeted practice, completed lessons, mistake explanations — each with ☁/device origin); (f) **defect found by E2E test and fixed:** the next-step "Open a lesson" button passed the whole recommendation object as `data-index` (`[object Object]` → NaN), so clicking it from the dashboard rendered a broken view — now passes the lesson index. No working feature removed; no placeholder buttons, fake charts, fabricated stats or demo dataset added. Version 15.5.0. |
| `src/styles.css` | scoped styles for `.learn-nextstep` and `.learn-journey-steps` (done/current states, mobile) |
| `index.html` | footer version 15.5.0 |
| `qa/integration-qa.py`, `qa/v15-integration-crosscheck.js`, `README.md` | version/anchors + v15.5.0 changelog |
| `QA-REPORT-v15.5.0.md` | this report |

**Protected files byte-identical to v15.4.0 (sha256 verified):** `src/backend-config.js` `97989ea5…46d1`; `src/auth.js` `61f464dd…7878fc`; `src/cloud.js` `8f3a4b22…497968c`; `supabase/functions/next-ai/index.ts` `53ccd61e…bf124`; all 30 migrations (aggregate `50994674…37360`). No schema change, no SQL, no deployment, no new dependencies, no provider keys, notes/explanation logs never uploaded; Community/Voice/Health untouched.

## 2. Complete-journey E2E — `.cache/journey_e2e_qa.py` (real Chromium, 390px + 1280px; AI mocked & labelled): **29/29 PASS**, 0 errors

First-time experience (onboarding + next-step = diagnostic + 0/7 tracker, step 1 current) → real diagnostic scored → journey Assess/Identify checked, weak topics + revision plan shown → **next step chains to the recommended lesson** → lesson completed and recorded → activity feed + Learn step update → AI quiz (mocked) defaults to weakest subject, scored 4/5 → wrong answer → "Explain this to me" (mocked AI) with ✦ badge → follow-up wrong → recommendation **without contaminating history** → targeted practice prefilled with the identified weak topic, 3/3 recorded → dashboard activity feed lists quiz/practice/lesson/explanation → Practise/Explain/Measure steps checked, real attempt sequence shown → **returning learner after reload: progress persists, journey restored, Continue offered** → signed-out fallback (AI never called) → AI-error fallback (no stuck loading) → mobile no-overflow, tutorials 16 lessons, active-tab persistence, keyboard focus visible → desktop pass.

## 3. Full regression (all real Chromium, 0 errors)

| Suite | Result |
|---|---|
| `journey_e2e_qa.py` (new, full journey) | **29/29 PASS** |
| `explain_qa.py` (v15.4.0) | **26/26 PASS** |
| `ai_quiz_qa.py` (v15.2.0) | **26/26 PASS** |
| `practice_qa.py` (v15.3.0) | **23/23 PASS** |
| `journey_qa.py` (v15.0.4 items 1–18) | **30/30 PASS** |
| `visual_qa.py` (360–1440px, a11y, reduced motion) | **86/86 PASS** |
| `learn_smoke.py` / `learn_nav.py` / `learn_matrix.py` / `learn_cloud.py` (mocked) | **52/52 · 8/8 · 64/64 · 28/28 PASS** |
| `qa/*.js` (18 suites) | **ALL PASS** |
| `qa/integration-qa.py` / `v15-integration-crosscheck.js` | **375/375 · ALL PASS** |
| `node --check` all `src/*.js` | OK |

## 4. Test classification (honest)

- **Real browser, real local records:** the entire journey E2E except the mocked-AI steps; all storage/progress checks read real localStorage.
- **Mocked (labelled, not live):** AI quiz generation, AI mistake explanation, signed-in cloud saves.
- **Live authenticated AI/Supabase: NOT executed** (no credentials). No live claim anywhere in this release.

## 5. Deliverable & integrity

- **`/home/user/NEXT-v15.5.0-RYZE-Demo-Ready.zip`** — **sha256 `a7d4ec752795c6e2cee4441da3858a09f00165c3b121b6c7c71fd022a7fb096a`** (in `/home/user/SHA256SUMS-v15.5.0.txt`), 124 entries, `unzip -t` clean, extracted tree byte-identical to `/home/user/NEXT` (`diff -r` empty).
- Fresh-extraction browser smoke (`fresh155_browser.py`, desktop 1280 + mobile 390): dashboard at version 15.5.0 with next-step card + journey tracker (0/7 for a new learner), next-step button drives the diagnostic setup with a valid subject, signed-out built-in diagnostic runs from the packaged ZIP — **8/8 PASS**, 0 errors.

## 6. Outstanding limitations

Live signed-in AI/Supabase round-trip unverified (no credentials in this environment) — mocked contract tests only. Migration 0029 is applied per the project owner (this workflow never ran SQL). No curriculum-validation, exam-guarantee, partnership or measured-outcome claims are made anywhere in the product copy; all dashboard figures come from recorded learner activity.
