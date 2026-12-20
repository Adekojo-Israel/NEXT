# NEXT — Connecting People, Opportunities and Solutions

**Submission candidate:** v16.2.7 · **Date:** 21 December 2026  
**Focus:** Nigerian-first platform connecting learning, civic participation, health access, workforce opportunities and economic pathways.

## Start the app

1. Extract the submission ZIP.
2. Open a terminal in the extracted folder.
3. Run `python -m http.server 8000` (Windows: `py -m http.server 8000`).
4. Open `http://localhost:8000` in Chrome or Edge.

The static app loads the Supabase browser SDK from a CDN. Internet access is needed for cloud-backed features and embedded media. Some learning and demo flows have local fallbacks.

## The five pillars

- **NEXT Learn:** diagnostics, local guided lessons, practice, device-local learner progress, notes-based revision packs and NEXT AI tutor modes with labelled built-in fallbacks. The shared cloud lesson library is not exposed in this candidate.
- **NEXT Health:** informational health-service discovery, local demonstration listings and a pharmacy enquiry-preparation tool. Private health-access request submission is not exposed. Sample provider data is fictional; listings are not endorsements or stock guarantees.
- **NEXT Civic:** community reporting, report tracking, Community Voice proposals, voting, discussion, report links, proposal evidence gallery/upload and public project updates. Proposal evidence uploads require migration 0027 to be applied and verified first; the UI fails closed until the cloud confirms access.
- **NEXT Workforce:** project publishing, opportunity discovery, explainable skills matching, applications, offers, engagements, milestones and trust/safety workflows. Signed-in cloud mode uses owner-applied migration 0030; local fallback data is never described as synchronised.
- **NEXT Economy:** paid/volunteer distinctions, compensation visibility, skills-to-income guidance and clearly labelled DEMO examples.

## Guided tour

NEXT includes a first-visit guided tour covering Overview, Community, Community Voice, Public Projects, NEXT Learn, Health Access, NEXT Workforce, NEXT Economy and the professional profile. Users can replay it using **Take a tour** in the top bar. The tour is keyboard accessible and clearly labels demo or unverified workflows.

## Submission materials

- `ARBITER-HACKS-V1-SUBMISSION.md` — Devpost-ready project description and honest limitations.
- `ARBITER-DEMO-SCRIPT.md` — 2–3 minute demo flow and recording rules.
- `CHANGELOG-v16.2.6.md` — changes in this release.
- `QA-REPORT-v16.2.6.md` — tests run, results and what remains unverified.

## Important status and safety notes

- Migration `0030_next_workforce_cloud.sql` was applied once by the project owner on 2026-12-20. **DO NOT RERUN migration 0030.**
- Migration `0027_next_proposal_evidence.sql` remains marked **PENDING USER APPLICATION** in the deployment inventory. The proposal-evidence gallery is restored, but the upload form is only enabled after the signed-in cloud read succeeds. Apply and verify 0027 before demonstrating actual uploads. Do not assume the migration is applied.
- Migration 0028 incident lifecycle and migration 0029 health-request/shared-lesson cloud workflows remain excluded from active navigation.
- Workforce cross-account and concurrent behaviour still require live testing with separate authorised accounts.
- Authenticated NEXT AI round-trips and learning cloud sync have not been verified in this QA run.
- Demo records are not real jobs, businesses, service providers or outcomes.
- NEXT does not process payments or send SMS, email, WhatsApp, voice or push messages.
- No public deployment URL is included yet.

## QA summary

- Community Voice evidence render smoke: 11/11 PASS (mocked cloud responses; not live Supabase).
- Python integration QA: 412/412 PASS; 14 historical-baseline-dependent checks remain skipped/NOT VERIFIED.
- JavaScript and Python syntax checks: PASS.
- Live browser end-to-end, PostgreSQL runtime, live RLS, cross-account and concurrency testing were not completed in this QA run.

## Source layout

- `index.html` — app shell and module loader.
- `src/` — frontend modules, guided tour and styles.
- `supabase/migrations/` — database migration history through 0030.
- `supabase/functions/next-ai/` — authenticated AI Edge Function source.
- `supabase/verification/` — migration verification SQL.
- `qa/` — local regression and integration tests.
- `demo/screenshots/` — existing product screenshots.
