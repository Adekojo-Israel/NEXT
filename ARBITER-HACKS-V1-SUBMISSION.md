# Arbiter Hacks V1 — NEXT submission (v16.2.5)

## Project
**NEXT — Connecting People, Opportunities and Solutions**

**Tagline:** Learn skills. Find opportunities. Turn community needs into organised action.

## Short description
NEXT is a Nigerian-first platform connecting learning, professional profiles, work opportunities, local services and civic participation. It helps people build skills, document what they can do, discover projects, and follow community issues through a single mobile-friendly experience.

## The problem
In many Nigerian communities, learning, work opportunities, local services and civic needs are disconnected. People can learn a skill without finding a first opportunity; organisations can need help without reaching suitable people; community members can report issues without a clear path toward coordinated action. These gaps make it harder for people and communities to turn skills and needs into practical outcomes.

## The solution
NEXT brings five connected pillars into one product:

1. **NEXT Learn** — guided learning, diagnostics, practice, tutorials, learner progress and NEXT AI tutor modes. Built-in questions and teaching fallbacks remain available when AI or connectivity is unavailable; AI-generated content is labelled.
2. **NEXT Health** — health-service discovery and private health-access request workflows. Sample pharmacy data is fictional; provider listings must be published through the product's review workflow and are not endorsements or guarantees of stock.
3. **NEXT Civic** — community reporting, report tracking, Community Voice, public project updates and civic coordination tools. Private report details are not intended to become public through references or links.
4. **NEXT Workforce** — project creation, opportunity discovery, skills matching with explainable reasons, applications, offer and engagement lifecycle, milestones, evidence and trust/safety reporting. Migration 0030 for the Workforce cloud data model was applied by the project owner on 2026-12-20. The interface distinguishes LIVE signed-in cloud mode from LOCAL device fallback.
5. **NEXT Economy** — paid and volunteer opportunity distinctions, compensation visibility, skills-to-income guidance, and DEMO community-need examples that can prefill a project.

## How the connected journey works
A learner builds skills in NEXT Learn and can add learning evidence to a shared professional profile. A project owner creates a project in NEXT Workforce with its location, required skills, work arrangement, openings, dates and compensation details. Workers can review the listing, see a deterministic skills-match explanation and apply. The owner can manage the application lifecycle and record milestones. NEXT Civic supports community reporting and accountability; NEXT Economy helps people understand pathways from skills to opportunities.

## What makes NEXT different
- **Connected pathways:** learning evidence can strengthen a professional profile; profiles can support applications; projects can record milestones and experience.
- **Explainable matching:** the match score is deterministic and accompanied by reasons. It is not presented as a validated AI hiring decision.
- **Honest status:** LIVE, LOCAL and DEMO states are distinguished. Demo listings are not presented as real jobs, businesses or outcomes.
- **Nigeria-first design:** simple language, Nigerian examples and naira-oriented opportunity details, with responsive layouts for smaller screens.
- **Security-conscious architecture:** Supabase-backed data uses the public anon client, row-level security and authenticated RPCs. No service-role secret is shipped to the browser.

## Technology
- Static HTML/CSS/vanilla JavaScript single-page application.
- Supabase Auth, PostgreSQL, RLS and Edge Functions.
- Existing authenticated `next-ai` Edge Function for AI-assisted features, with server-side provider credentials, validation and labelled fallbacks.
- Browser storage for local-first records and fallback mode.
- Responsive interface and browser APIs for interactive learning and media.

## Verification and evidence
- 18 JavaScript QA suites passed in the v16.2.5 local QA run.
- 403/403 Python integration checks passed; 14 checks were skipped because external historical baselines were not included in the package.
- JavaScript and Python syntax checks passed.
- The current QA run did not verify live PostgreSQL runtime behaviour, Workforce owner/worker cross-account flows, concurrent offer acceptance, authenticated NEXT AI round-trips or learning cloud sync.
- Migration 0030 was applied by the project owner on 2026-12-20. Its object counts were owner-reported; do not present those counts as independently verified by this QA run.

## Demo guidance
Use the supplied `ARBITER-DEMO-SCRIPT-v16.2.5.md`. Show DEMO badges where present. Do not claim a real placement, payment, verified organisation, government partnership or measured social impact. If signed out, describe the labelled LOCAL fallback rather than implying cloud synchronisation.

## Known limitations
- Workforce cross-account and concurrent behaviour still require live tests with separate authorised accounts.
- Authenticated NEXT AI and learning cloud save/restore have not been verified in this release QA.
- The live Civic-report-to-Economy feed is not connected; Economy examples are DEMO.
- Community Voice proposal-evidence attachments are not exposed in this release because migration 0027 is still marked pending in the package inventory. Supporting evidence can still be attached to the linked community report through the existing report-evidence workflow.
- Sample pharmacy/provider data is fictional unless a real approved listing is loaded from the backend.
- NEXT does not process payments or send SMS, email, WhatsApp, voice or push messages.
- No public deployment URL is included in this package.

## Run locally
1. Extract the ZIP.
2. Open a terminal in the extracted folder.
3. Run `python -m http.server 8000` (Windows users can use `py -m http.server 8000`).
4. Open `http://localhost:8000` in a modern browser.
5. Internet access is needed for Supabase SDK/CDN-backed cloud functions and embedded media. Local/demo learning paths remain available where designed.

## Submission links
- Source package: NEXT v16.2.5 Submission Candidate ZIP.
- Public demo URL: **Not available yet.**
- Demo video: **To be recorded.**


## Guided onboarding
NEXT includes a first-visit, replayable guided tour across its main pillars. The tour explains each workflow and labels demo, local and unverified capabilities honestly. Community Voice proposal evidence UI is restored; actual uploads require migration 0027 to be applied and verified in the NEXT Supabase project.
