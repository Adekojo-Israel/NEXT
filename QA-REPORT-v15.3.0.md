# NEXT — QA REPORT v15.3.0 (Connected personalised practice experience)

**Date:** 2026-12-18 (Africa/Lagos) · **Base:** v15.2.0 · **Scope:** Stage 6 — connected personalised practice. Additive only; existing AI quiz + fallback preserved untouched in behaviour (re-verified 26/26).

> Live authenticated AI/Supabase behaviour remains unverified from this environment (no credentials). All AI/cloud scenarios below are real-browser tests against a **mocked** Edge Function / user-scoped cloud and are labelled mocked. No SQL executed, nothing deployed; migrations 0028/0029 are applied per the project owner and were never touched by this workflow.

## 1. Exact changed files in v15.3.0 (vs v15.2.0)

| File | Change |
|---|---|
| `src/learn.js` | **Personalised practice (additive):** (a) `generateAiQuiz`/`parseAiQuiz`/`buildAiQuizPrompt` generalised to a `count` parameter (AI quiz still 5, targeted practice 3) — validation & fallback logic reused unchanged; (b) new helpers computing **only from recorded data**: `subjectScores`, `suggestDifficulty` (adaptive difficulty from real past scores: <50%→easy, <80%→mixed, else hard), `recommendLesson` (most relevant existing tutorial for a gap), `revisionPlan` (gaps aggregated across all recorded sessions), `improvingTopics` (previously-missed objectives now answered correctly); (c) **✦ Targeted practice flow** (`targeted-setup` view + `learnTargetedForm` → existing loading view → run kind `targeted`): 3 AI questions on one identified weak topic, **immediate per-question feedback with explanation, "↻ Try this question again" second attempt on wrong answers**, correct answers lock; (d) result view gains a **Personal feedback panel** for AI quiz / targeted runs (attempted / correct / incorrect / real score / first-try score, improving vs still-needed topics, recommended lesson + targeted practice buttons); (e) dashboard gains a **"Your revision plan"** panel (recorded gaps + most relevant lesson + AI practice + revise-with-AI) and per-subject **attempt-sequence trend** ("40% → 60% → 80% ▲ improving over N recorded sessions") shown only with ≥2 recorded sessions, otherwise "not enough sessions to compare yet"; (f) weak-topic and result-gap lists gain ✦ AI practice buttons; (g) **defect fix found by tests:** the AI/built-in provenance badge in the run and result views was only rendered for `ai-quiz` runs — now also for `targeted` runs (a targeted fallback would previously have been unlabelled). Version 15.3.0. |
| `src/styles.css` | scoped styles: `.learn-feedback.ok/.miss` (immediate feedback), `.trend-up` |
| `index.html` | footer version 15.3.0 |
| `qa/integration-qa.py`, `qa/v15-integration-crosscheck.js`, `README.md` | version/anchors + v15.3.0 changelog |
| `QA-REPORT-v15.3.0.md` | this report |

**Protected files byte-identical to v15.2.0 (sha256 verified):** `src/backend-config.js` `97989ea5…46d1`; `src/auth.js` `61f464dd…7878fc`; `src/cloud.js` `8f3a4b22…497968c`; `supabase/functions/next-ai/index.ts` `53ccd61e…bf124`; all 30 migrations (aggregate `50994674…37360`). No schema change, no new tables, no SQL, no deployment, no new dependencies. Community/Voice/Health/notifications untouched. No provider/service-role keys in frontend.

## 2. New feature tests — `.cache/practice_qa.py` (real Chromium 390px, AI/cloud mocked): **23/23 PASS**, 0 errors

Weak-topic detection from actual wrong answers · revision plan from recorded results · "not enough sessions to compare yet" with a single session · targeted setup prefilled with the weak topic · difficulty auto-suggested **easy** from real low scores · AI prompt requests **EXACTLY 3** questions with topic focus · AI badge + 3-question targeted run · wrong answer → immediate explanation + try-again → retry clears → correct locks ✓ · personal feedback shows attempted 3 / correct 3 / **first-try 2/3** (one retried) + recommended lesson · result stored `{kind:'targeted', quizSource:'ai', firstTryScore:2, gaps}` and mocked cloud save preserves them · 2+ sessions → attempt sequence + improving trend · **AI failure → labelled built-in fallback (NOT AI)** · **signed-out → fallback without any AI call** · results persist after reload · mobile no-overflow · zero console/page errors.

## 3. Full regression (all real Chromium, 0 errors)

| Suite | Result |
|---|---|
| `practice_qa.py` (new, mocked AI/cloud) | **23/23 PASS** |
| `ai_quiz_qa.py` (v15.2.0 AI quiz re-run after changes) | **26/26 PASS** |
| `journey_qa.py` | **30/30 PASS** |
| `visual_qa.py` (360–1440px, a11y, reduced motion) | **86/86 PASS** |
| `learn_smoke.py` / `learn_nav.py` / `learn_matrix.py` / `learn_cloud.py` (mocked) | **52/52 · 8/8 · 64/64 · 28/28 PASS** |
| `qa/*.js` (18 suites) | **ALL PASS** |
| `qa/integration-qa.py` / `v15-integration-crosscheck.js` | **375/375 · ALL PASS** |
| `node --check` all `src/*.js` | OK |

## 4. Test classification (honest)

- **Real browser, local data:** all dashboard analytics, weak topics, revision plan, trends, storage/restore, layout — computed from real recorded results only.
- **Mocked (labelled, not live):** AI generation success/failure for targeted practice; signed-in cloud save of practice results.
- **Live authenticated AI/Supabase: NOT executed** (no credentials). No live claim is made anywhere.

## 5. Deliverable & integrity

- **`/home/user/NEXT-v15.3.0-Personalised-Practice.zip`** — **sha256 `1084af0088e43d7b1ee8a3ee5e4d174d0d065ce06083d594b09ef342be9b3021`** (in `/home/user/SHA256SUMS-v15.3.0.txt`), 122 entries, `unzip -t` clean, extracted tree byte-identical to `/home/user/NEXT` (`diff -r` empty).
- Fresh-extraction browser smoke (`fresh153_browser.py`, desktop 1280 + mobile 390): dashboard renders at version 15.3.0 with revision plan built from seeded recorded results, signed-out targeted practice runs with a labelled built-in fallback from the packaged ZIP, personalisation helpers exposed — **8/8 PASS**, 0 errors.
