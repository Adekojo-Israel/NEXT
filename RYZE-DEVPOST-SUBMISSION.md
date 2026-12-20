# RYZE Devpost Submission — NEXT Learn (v15.7.0)

## Project name
**NEXT Learn — your AI learning companion** (part of **NEXT Nigeria**, a civic-tech platform)

## Tagline
**NEXT doesn't just give students answers. It helps them understand what they don't know, learn it, practise it and measure their improvement.**

## Project description
NEXT Learn is an AI-powered learning companion built into NEXT Nigeria. A student takes a short diagnostic, immediately sees exactly which topics they missed and why, learns the concept through a guided lesson with familiar Nigerian examples, practises with AI-generated or built-in questions, gets every mistake explained step by step by NEXT AI, checks their understanding with a follow-up question, and watches their dashboard track real, recorded improvement over time. Everything works on a small screen, degrades gracefully offline, and always tells the truth about what is AI-generated and what is built-in fallback.

## Problem being solved
Students often practise blindly: they do questions, get a score, and still don't know *what* they don't understand. Many tools give answers without teaching, require constant connectivity, or ignore local context. In Nigeria — shared devices, unstable networks, large classes — a learner needs something that teaches (not just answers), works offline, uses simple language and local examples, and protects their data. NEXT Learn addresses exactly that.

## Target users
- **Primary:** Nigerian secondary-school students (JSS) studying **Mathematics, English and Basic Science**, especially self-learners and students in under-resourced schools.
- **Secondary:** teachers/parents who want a safe, transparent practice companion, and any learner internationally who wants the same honest, offline-capable experience.

## The solution
One connected journey inside NEXT: **assess → identify knowledge gaps → learn → practise → get feedback → explain mistakes → check understanding → revise → measure improvement.** The dashboard greets each learner with a single "Your next step" and a 7-step journey tracker whose checkmarks come only from their own recorded activity.

## How NEXT uses AI
- **AI quizzes:** the authenticated `next-ai` Edge Function generates 5 original questions (subject/level/topic/difficulty) as strict JSON; the app validates the response (4 unique options, valid answer index, explanations) *before* showing it. On timeout, error, invalid output or signed-out, it automatically falls back to deterministic built-in questions and **clearly labels them as NOT AI-generated**.
- **Explain my mistake:** every wrong answer has a "🔍 Explain this to me" action. NEXT AI explains the concept, why the chosen answer is wrong, why the correct one is right, the solving steps, and a relatable Nigerian example — then asks one follow-up understanding question with feedback (never counted as a quiz score).
- **Targeted practice:** 3 AI questions on an identified weak topic, with difficulty auto-suggested from the learner's real past scores, immediate feedback and a second attempt on wrong answers.
- **Tutor modes:** six deep-linked modes (explain / solve with me / hint / test me / explain my mistake / revise) in the existing NEXT AI panel.
- AI context is bounded and sanitized (learning/tutorial summaries only — never notes content, never community or health data), `memoryEnabled:false` for learning features, provider keys server-side only, per-user rate limiting, and AI output is always labelled as not curriculum-verified.

## What makes the learning approach different
- **Gaps, not just scores:** diagnostics surface the exact objectives missed, and everything downstream (lessons, practice, revision plan) is driven by those real gaps.
- **Honesty by design:** AI vs built-in content is always labelled; progress, streaks and trends are computed only from recorded attempts (trends need ≥2 sessions); follow-up checks never contaminate quiz scores; no fabricated stats or demo data mixed into real records.
- **Works in Nigerian conditions:** offline-capable question banks, mobile-first from 360px, naira/market/danfo-fare/school examples, simple age-appropriate English, device-local notes and progress with optional per-user cloud sync.

## Core features
Learner dashboard with next-step guidance & journey tracker · learner profile · diagnostics & practice (built-in banks) · AI-generated quizzes with validation + labelled fallback · weak-topic identification · tutorial library (16 lessons, 10-part player, knowledge checks) · targeted AI practice with adaptive difficulty · "Explain my mistake" with follow-up understanding checks · revision plan & recommendations · study planner, goals, achievements, streaks · device-local notes · recent-activity feed · six AI tutor modes · local/cloud storage with honest origin labels.

## Technical implementation
- Static HTML/CSS/vanilla-JS SPA (no build step, no framework, no added dependencies) + dedicated Supabase project (`next-nigeria`, ref `uvzreyitzqmncfqdkzwy`).
- One Deno Edge Function (`next-ai`): JWT user auth, 429 per-user concurrency limit, input validation, server-side provider key, sanitized context, Gemini with fallback.
- Existing owner-scoped `learning_records` table behind FORCE RLS (verified live: anon reads/writes denied, code 42501; edge rejects non-user credentials with 401). No new tables/migrations; the release workflow executed no SQL and deployed nothing.
- Run locally: `cd NEXT && python3 -m http.server 5500` → open `http://127.0.0.1:5500/` → "NEXT Learn". (See `docs/NEXT-LEARN-v15.1.0-RUNNING-LOCALLY.md`.)
- Evidence: 10 real screenshots in `demo/screenshots/`; QA reports v15.2.0–v15.7.0 with full test matrices; live probes documented in `QA-REPORT-v15.6.0.md`/`v15.7.0.md`.

## Accessibility & Nigerian context
Mobile-first responsive (verified 360–1440px), ≥48px answer options / ≥40px controls, keyboard operability with visible focus, `prefers-reduced-motion` respected, ARIA on progress bars and radio groups, plain English, and Nigerian examples throughout (naira prices, markets, danfo/bus fares, harmattan, generators, school life). Low-bandwidth-conscious: core learning works fully offline.

## Challenges & lessons learned
- Getting structured output from an LLM reliably required strict JSON prompts + client-side validation + a hard timeout — and an honest fallback path that never pretends to be AI.
- Keeping every dashboard number honest meant computing everything from recorded state and refusing single-score "improvement" claims.
- Testing without credentials meant clearly separating live probes (connectivity, RLS denial, edge 401) from mocked contract tests — and saying so in the docs.
- Small UX defects found only by end-to-end testing (retry question count, reduced-motion, a broken next-step lesson link) were fixed and re-verified.

## Future development
- Authorised live testing of signed-in AI round-trips and cloud sync with a test account.
- More subjects and levels, richer lesson catalogue, spaced-repetition revision scheduling, and teacher/parent views.
- Optional curriculum alignment review with education experts (clearly labelled, never claimed as validation).

## Honest limitations
- No public deployment URL is included in this submission package (none exists yet); the app runs from the ZIP with the documented one-command local server, or can be statically hosted by the project owner (steps in `QA-REPORT-v15.7.0.md`).
- Signed-in AI responses and authenticated cloud save/retrieve were verified only against mocked backends in this environment (no test credentials); the live project's connectivity, RLS denial and edge-auth rejection were verified for real.
- No curriculum validation, exam guarantees, school partnerships, student numbers or measured learning outcomes are claimed. AI-generated teaching content is labelled as such.
