# NEXT Learn — Product Overview (v15.1.0 · RYZE Hacks 2026 Release)

## Hackathon-ready description

**NEXT Learn** is the learning companion built into NEXT Nigeria. It helps a learner in Nigeria (or anywhere) **assess what they know, find their knowledge gaps, learn the concept, practise, get feedback, revise and track improvement** — in **Mathematics, English and Basic Science** — with an AI tutor (NEXT AI) that explains, hints, tests and reviews mistakes, using only the learner's own recorded progress.

**The problem:** learners often practise blindly — they do not know which topics they actually miss, they get answers without explanations, and practice tools are either offline-only, not localised, or send personal data to third-party AI services. Schools and self-learners need a simple, private, Nigerian-context tool that works on small screens and even when the network is unreliable.

**The solution:** one connected journey inside NEXT: a smart diagnostic shows exactly which objectives were missed and why; a tutorial library teaches each topic with worked examples in familiar Nigerian contexts (naira and markets, danfo fares, harmattan, generators, school life); practice sessions give instant per-question explanations and a mistake review; a study planner turns goals into a weekly plan; and the dashboard tracks real progress, streaks and achievements computed only from recorded activity. NEXT AI tutor modes (explain / solve-with-me / hint / test-me / explain-my-mistake / revise) teach step by step with hints before answers.

**Key features:** learner dashboard · learner profile · smart diagnostic & practice (deterministic question banks that work offline) · weak-topic identification & targeted practice · tutorial library with a 10-part lesson player and knowledge checks · study planner & goals · device-local notes · achievements & streaks · six NEXT AI tutor modes · honest local-vs-cloud labelling with optional per-user cloud sync of diagnostics, profile and lesson completions.

**Differentiation:** (1) *honest data* — every statistic comes from real recorded activity or is labelled as such; nothing is fabricated; (2) *privacy & safety* — notes never leave the device, AI requests carry only bounded learning context (no community/health data, no notes content), the AI runs through an authenticated server-side Edge Function with per-user RLS, and AI output is always labelled as not curriculum-verified; (3) *works in Nigerian conditions* — offline-capable question banks, mobile-first responsive design, simple English, local examples (₦, markets, transport, school); (4) *no fake sync* — cloud-restored records are marked as such, device-local records are never called "synced".

**What we do NOT claim:** no invented users, impact statistics, school integrations or partnerships; no live-cloud verification (see Known Limitations); no exam/certification guarantees from AI content.

---

## Feature documentation

| Feature | Where | Notes |
|---|---|---|
| Dashboard | Learning page (`#learning`) | Welcome, level, overall + per-subject progress, streak, weekly goal, Continue Learning, recommended lesson, weak topics, recent results, daily challenge, achievements, NEXT AI quick access. All values computed from real state; empty states explain themselves. New learners get a 3-step onboarding card. |
| Learner profile | Dashboard → My learner profile | Display name (optional), age range, class/level, language, goal, interests, daily target, study days. Device-local in `next-learn-profile-v1`; when signed in also saved to `learning_records` (`learning_plan`/`profile`) and restored on sign-in with a deterministic conflict rule. No unnecessary PII; class/board is never assumed. |
| Smart diagnostic / practice | Dashboard → Start diagnostic / Quick practice / subject cards | Subject + level + optional topic filter + difficulty (easy/mixed/hard) + 5/10/15 questions. One question at a time with progress; early submit asks for confirmation and counts unanswered as incorrect; accurate scoring; per-objective explanations; gap list; mistake review; retry (same count); targeted practice from weak topics. Questions come from deterministic built-in banks (incl. Nigerian-context items) — the offline fallback. |
| Tutorial library | Tutorials page (`#tutorials`) | 16 built-in lessons; search + subject + level filters; recommended (from your weak topics) and in-progress sections; 10-part lesson player (objective → intro → key idea → worked examples → practical example → knowledge check with hint → practice → summary → complete); mark complete; next lesson; AI ask. |
| Study planner | Dashboard → Study planner | Weekly goals (days/week, minutes/day), per-day ticks, per-subject minutes, tasks. Streak only from real recorded days. Honest reminder wording (no fake notifications, no calendar access). |
| Notes / resources | Dashboard → My notes | Device-local only (`next-learn-notes-v1`); never uploaded; never sent to AI unless the learner pastes them. Save explanations from mistake review with one click. |
| NEXT AI tutor modes | Dashboard → tutor mode buttons; also ✦ Ask AI on lessons, weak topics, mistakes, notes | Six modes deep-linked into the existing authenticated NEXT AI panel (`next-ai:open-with` event with a prefilled instruction): Explain a topic · Solve with me · Give me a hint · Test my understanding · Explain my mistake · Help me revise. Sign-in required to send (existing product behavior). |
| Learning intelligence | Dashboard (weak topics, subject progress, recent results) | Strong/weak subjects and topics computed from recorded performance only; explicit insufficient-data messaging. |
| Cloud sync (optional, signed-in) | `learning_records` via existing cloud methods | Diagnostics (`diagnostic`/`diag:<id>`), lesson completions (`tutorial_progress`/`lesson:<i>`), profile (`learning_plan`/`profile`), plus the pre-existing workspace snapshot. Owner-scoped RLS (migration 0014). Restored on sign-in and marked `source:"cloud"`. Failure preserves local data. |
| Classic tools | "Classic learning tools" / "lesson studio" buttons | The pre-v15.0.2 learning/tutorials pages remain available as fallbacks (incl. the AI lesson studio). |

## Architecture & storage

- **App:** static HTML/CSS/vanilla-JS SPA (`index.html` + `src/*.js`), no build step. Modules load in order; `src/learn.js` implements NEXT Learn and the legacy pages in `src/app.js` remain as fallbacks. Run with any static server (e.g. VS Code Live Server) — see `docs/NEXT-LEARN-v15.1.0-RUNNING-LOCALLY.md`.
- **Backend:** dedicated Supabase project `next-nigeria` (ref `uvzreyitzqmncfqdkzwy`); config in `src/backend-config.js` (publishable/anon key only). Cloud learning methods in `src/cloud.js` (`saveMyLearningRecord`, `listMyLearningRecords`, `saveMyLearningWorkspace`) write/read only the `learning_records` table (migration 0014, owner-scoped RLS, FORCE RLS). **No schema changes were made for NEXT Learn; migrations 0001–0029 are byte-identical to the protected baseline; migration 0029 remains PENDING USER APPLICATION.**
- **AI:** `supabase/functions/next-ai/index.ts` (Deno Edge Function) — JWT-authenticated, per-user single-active-request 429, bounded input validation, learning/tutorial context sanitizers, server-side provider key, Gemini with fallback, memory/personalisation controls. Frontend (`src/next-ai.js`) sends `{message, history, memoryEnabled, personalisationEnabled, learningContext, tutorialContext}` — learning context only (no community/health data, no notes content, per-entry cloud/device origin marks).
- **Storage map:**

| Data | Device-local key | Cloud (`learning_records`) |
|---|---|---|
| Diagnostic/practice history | `next-prototype-v10` → `learningHistory` | `diagnostic` / `diag:<id>` |
| Tutorial progress | `next-prototype-v10` → `tutorialProgress` | `tutorial_progress` / `lesson:<i>` |
| Learner profile | `next-learn-profile-v1` | `learning_plan` / `profile` |
| Goals / schedule / tasks | `next-prototype-v10` | `learning_plan` / `workspace` snapshot (pre-existing) |
| Notes | `next-learn-notes-v1` | never uploaded |
| AI chats/memory | browser-local chat library | `next_ai_memory` (only when memory enabled) |

## Known limitations

- **No live signed-in Supabase round-trip has been verified in this workflow** (no credentials in the build environment). Cloud paths were verified with a user-scoped mocked cloud + captured request bodies + static/contract checks only. Do not describe the release as live-cloud verified.
- Migration **0029 remains PENDING USER APPLICATION**; no SQL was executed by this workflow; nothing was deployed.
- Signed-out learners cannot send messages to NEXT AI (pre-existing behavior, preserved); their tutor prefills are prepared but sending requires sign-in.
- Planner reminders rely on ordinary browser notifications only if the user granted permission; NEXT does not access calendars or send background messages.
- AI-generated teaching content is not curriculum-verified and makes no exam-success claims.
- Cross-device sync is only claimed for records actually restored from the user's own `learning_records`.
