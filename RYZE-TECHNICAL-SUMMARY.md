# RYZE Technical Summary — NEXT Learn (v15.7.0)

## Stack
- **Frontend:** static HTML/CSS/vanilla JavaScript SPA (`index.html` + `src/*.js`), no build step, no frontend framework, no new dependencies. Loads the Supabase JS SDK from CDN; all app logic is module scripts in a deterministic order.
- **Backend:** dedicated Supabase project `next-nigeria` (ref `uvzreyitzqmncfqdkzwy`, `https://uvzreyitzqmncfqdkzwy.supabase.co`). Config lives only in `src/backend-config.js` (publishable anon key). No service-role keys anywhere in the frontend.
- **AI:** one Deno Edge Function `supabase/functions/next-ai/index.ts` — JWT-authenticated (user, not project), per-user single-active-request (429 + Retry-After), bounded input validation (message ≤ 6000 chars, history ≤ 4), sanitized learning/tutorial context supplied by the browser, provider key server-side only, Gemini primary with fallback. The frontend sends `{ message, history, memoryEnabled, personalisationEnabled, learningContext, tutorialContext }`; learning features always send `memoryEnabled:false` and a bounded context (no notes content, no community/health data, per-entry cloud/device origin marks).
- **Database:** existing migrations 0001–0029 (0028/0029 applied by the project owner). NEXT Learn uses only the existing owner-scoped `learning_records` table (`record_type`/`record_key`/`payload`, FORCE RLS) plus pre-existing tables. **No new tables, no schema changes, no SQL executed by this project workflow.**

## NEXT Learn feature map (all in `src/learn.js`, additive)
| Feature | Implementation |
|---|---|
| Dashboard, journey tracker, next-step | `journeySteps()`/`nextStep()` — computed only from recorded history/gaps/lessons/logs |
| Diagnostics & practice | deterministic built-in question banks (Mathematics, English, Basic Science; Nigerian-context items) — work offline |
| AI quizzes | `generateAiQuiz()` → authenticated `next-ai` with strict-JSON prompt; `parseAiQuiz()` validates (structure, 4 unique options, answerIndex, lengths) before display; 20 s timeout; automatic labelled fallback to the bank |
| Targeted practice | same pipeline, 3 questions on one identified weak topic, difficulty auto-suggested from real past scores, immediate feedback + try-again on wrong answers |
| Explain my mistake | `generateExplanation()` → `next-ai` with full per-question context (subject, level, objective, question, options, chosen answer, correct answer, weak topics); validated JSON `{explanation, followUp}`; safe escaped rendering; follow-up understanding check never recorded as a quiz result |
| Tutorials | 16 built-in lessons, search/filter, 10-part player with knowledge checks, completion recorded |
| Weak topics / revision plan / trends | aggregated from real `learningHistory` only; improvement shown only with ≥2 recorded sessions |
| Storage | device-local `localStorage` (app key `next-prototype-v10`, `next-learn-profile-v1`, `next-learn-notes-v1`, `next-learn-explained-v1`) + optional cloud sync of diagnostics/lessons/profile via existing `saveMyLearningRecord`/`listMyLearningRecords` (user-scoped RLS), with `source:'cloud'` restore marks and local/cloud conflict rules |
| Accessibility | mobile-first 360px+, ≥48px options/≥40px controls, `:focus-visible`, `prefers-reduced-motion` honoured at all toggle sites, ARIA roles on progress bars/options, plain language |

## Security posture (verified)
- Live probes against the real project (anon key only, no credentials): PostgREST/DB reachable; `learning_records` SELECT **and** INSERT denied for the anon role (HTTP 401 / code 42501 — RLS holds); `next-ai` Edge Function rejects non-user credentials with 401 ("authenticates a user, not a project"); auth token endpoint reachable and rejects bad credentials without creating accounts.
- Secret scans: no provider/service-role keys in any frontend file; no WELLCOME references; auth bypass none (auth.js untouched).
- Cross-user leakage negative test (mocked store with another user's rows): only own records restored.

## Evidence & honest verification status (v15.6.0)
- **LIVE (executed against the real project, no credentials):** connectivity, signed-out session state, RLS read/write denial for anon, Edge Function 401 without user auth, auth endpoint reachability, signed-out app behaviour over HTTP (dashboard, labelled fallback quiz). 8/8 live checks PASS (`live_verify.py`).
- **Real-browser, mocked AI/cloud (labelled, not live):** full journey E2E 29/29, AI quiz 26/26, targeted practice 23/23, explain-my-mistake 26/26, journey items 30/30, visual/a11y 86/86, smoke 52/52, page matrix 64/64, nav 8/8, mocked cloud 28/28, 18 static qa suites, integration-qa 375/375.
- **NOT verified (exact blockers):** authenticated session persistence, signed-in Edge Function AI responses (real quiz/explanation generation), authenticated learning-record save/retrieve round-trip, and per-user RLS row filtering with a real JWT — all require valid test-account credentials, which are not available in this environment. No credentials were invented; no security was weakened to make tests pass; nothing was deployed and no SQL was executed.

## Run locally / deployment status
```bash
cd NEXT && python3 -m http.server 5500   # or VS Code Live Server
# open http://127.0.0.1:5500/ → NEXT Learn
```
**No public deployment URL is verified** — the workspace contains no hosting deployment and none was invented. To publish (requires the project owner's approval and an authorised hosting account): unzip `NEXT-v15.7.0-RYZE-Final-Submission.zip`, upload the contents as the site root to any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages), and point it at the existing Supabase project already configured in `src/backend-config.js`. No server-side code is needed; the Edge Function and database are already live in the dedicated Supabase project.

## Demo assets
10 real screenshots captured from the working app: `demo/screenshots/` (plan: `RYZE-SCREENSHOT-PLAN.md`).
