# NEXT — QA REPORT v15.6.0 (Live Integration Verification & RYZE Submission Readiness)

**Date:** 2026-12-18 (Africa/Lagos) · **Base:** v15.5.0 (`a7d4ec75…7fb096a`) · **Stage:** verification, necessary fixes, submission prep. No redesign, no disconnected features.

## 1. LIVE integration verification — executed against the real NEXT project

Method: publishable anon key only (as shipped in `src/backend-config.js`); **no credentials invented, no accounts created, no SQL, no deployment, no security weakened**. Probes via curl and via real Chromium against the app served over `http://127.0.0.1:8099` (`live_verify.py`).

| # | Live check | Result |
|---|---|---|
| 1 | Supabase connectivity (PostgREST/DB reachable, project `uvzreyitzqmncfqdkzwy`) | **PASS — LIVE** (real HTTP round-trips; DB responded) |
| 2 | Auth service reachable; bad credentials → `invalid_credentials`, no account created | **PASS — LIVE** (HTTP 400 from `/auth/v1/token`) |
| 3 | Signed-out session state (`getSession()` → no session) | **PASS — LIVE** |
| 4 | RLS ownership restriction: anon `SELECT learning_records` → 401 / code **42501** | **PASS — LIVE** |
| 5 | RLS write restriction: anon `INSERT learning_records` → 401 / code **42501** | **PASS — LIVE** |
| 6 | Edge Function `next-ai` without user auth → **401** ("authenticates a user, not a project") | **PASS — LIVE** (curl and in-browser invoke) |
| 7 | Signed-out app behaviour over HTTP: client initialised, dashboard + journey tracker render, AI quiz uses labelled built-in fallback **without** calling the edge | **PASS — LIVE** |
| 8 | Auth module loaded over HTTP; config matches `backend-config.js` | **PASS — LIVE** |

**Live suite: 8/8 PASS.**

**NOT verified live — exact blockers (no fabrication):**
- Authenticated session persistence, signed-in access to `next-ai`, **actual AI quiz generation and AI mistake explanations**, authenticated learning-record save and retrieval, and per-user RLS row filtering with a real JWT — **blocker: no valid authorised test-account credentials are available in this environment.** These were verified only against mocked backends (labelled mocked everywhere) and remain the outstanding live gap. Nothing was weakened to make anything pass.

## 2. Exact changed files in v15.6.0 (vs v15.5.0)

| File | Change |
|---|---|
| `RYZE-DEMO-GUIDE.md` | **new** — 11-step reliable demo walkthrough (open → diagnostic → weak topic → recommended lesson → complete lesson → AI quiz → wrong answer → explain → understanding check → targeted practice → dashboard), with signed-out/offline fallback plan and honesty talking points |
| `RYZE-PRESENTATION-SCRIPT.md` | **new** — 3-minute judging script: problem, why NEXT, AI approach, personalisation & honesty, accessibility/Nigerian context, architecture, limitations said out loud |
| `RYZE-TECHNICAL-SUMMARY.md` | **new** — stack, feature map, security posture, run instructions, and the precise live/mocked/unverified evidence table |
| `index.html` | footer version 15.6.0 |
| `src/learn.js` | version string 15.6.0 (no logic change this stage) |
| `qa/integration-qa.py`, `qa/v15-integration-crosscheck.js`, `README.md` | version/anchors + v15.6.0 changelog |
| `QA-REPORT-v15.6.0.md` | this report |

**No application defect was found by live testing, so no code fix was needed.** Observation recorded (not user-facing, not fixed to avoid touching protected/unrelated UI): `auth.js` writes a `.demo-pill` status element that does not exist in `index.html`, so that status line never renders; the live cloud indicator is the initialised client itself.

**Protected files byte-identical to v15.5.0 (sha256 verified):** `src/backend-config.js` `97989ea5…46d1`; `src/auth.js` `61f464dd…7878fc`; `src/cloud.js` `8f3a4b22…497968c`; `supabase/functions/next-ai/index.ts` `53ccd61e…bf124`; all 30 migrations (aggregate `50994674…37360`). Secret/WELLCOME scans clean (only pre-existing "never use WELLCOME" warning strings). No schema change, no SQL, no deployment, no new dependencies. Community/Voice/Health untouched.

## 3. Final regression (all re-run at v15.6.0)

| Suite | Class | Result |
|---|---|---|
| `live_verify.py` | **LIVE** (real project, anon key, signed out) | **8/8 PASS** |
| `journey_e2e_qa.py` | real browser, mocked AI/cloud | **29/29 PASS** |
| `ai_quiz_qa.py` | real browser, mocked AI | **26/26 PASS** |
| `practice_qa.py` | real browser, mocked AI/cloud | **23/23 PASS** |
| `explain_qa.py` | real browser, mocked AI | **26/26 PASS** |
| `journey_qa.py` (items 1–18) | real browser storage | **30/30 PASS** |
| `visual_qa.py` (360–1440px, a11y, reduced motion, persistence) | real browser | **86/86 PASS** |
| `learn_smoke.py` / `learn_nav.py` / `learn_matrix.py` | real browser | **52/52 · 8/8 · 64/64 PASS** |
| `learn_cloud.py` | real browser, mocked user-scoped cloud | **28/28 PASS** |
| `qa/*.js` (18 suites) + `qa/integration-qa.py` + crosscheck | static/structural | **ALL PASS · 375/375 · ALL PASS** |
| `node --check` all `src/*.js` | structural | OK |

Zero console/page errors in every browser suite.

## 4. Deliverable & integrity

- **`/home/user/NEXT-v15.6.0-RYZE-Submission-Ready.zip`** — **sha256 `e5fa89ee89b6ab8601a6d4123f74afb20d1d052a4062b407b35699a3d2fc168d`** (in `/home/user/SHA256SUMS-v15.6.0.txt`), 128 entries (incl. `RYZE-DEMO-GUIDE.md`, `RYZE-PRESENTATION-SCRIPT.md`, `RYZE-TECHNICAL-SUMMARY.md`), `unzip -t` clean, extracted tree byte-identical to `/home/user/NEXT` (`diff -r` empty).
- Fresh-extraction browser smoke (`fresh160_browser.py`, desktop 1280 + mobile 390): version 15.6.0, dashboard + next-step + journey tracker render, signed-out diagnostic runs from the packaged ZIP — **6/6 PASS**, 0 errors.

## 5. Outstanding limitations (stated, not hidden)
Live authenticated AI round-trips and authenticated cloud save/retrieve remain unverified (no test-account credentials here) — mocked contract tests only. Migration 0029 is applied per the project owner; this workflow never ran SQL. No users, statistics, partnerships, school integrations or outcome claims are made anywhere in the product or docs.
