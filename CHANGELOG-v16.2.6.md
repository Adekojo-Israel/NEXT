# NEXT v16.2.6 — Proposal evidence restoration and guided tour

**Date:** 2026-12-21  
**Baseline:** v16.2.5 submission candidate.

## Restored

- Restored Community Voice proposal evidence gallery, owner upload and removal controls, and the shared secure media viewer.
- Reused the existing private `next-proposal-evidence` bucket and `next_proposal_evidence` cloud methods; no new backend API or migration was created.
- Added a fail-closed readiness gate: owner upload/removal controls appear only after `listProposalEvidence` succeeds. If migration 0027 is missing, the UI displays an explicit setup notice and does not expose an upload form.
- Kept signed URL validation, owner checks, file-type/size/count validation, upload rollback and storage cleanup in the existing cloud layer.

## Added

- Added a first-visit, replayable, keyboard-accessible guided tour covering Overview, Community, Community Voice, Public Projects, NEXT Learn, Health Access, NEXT Workforce, NEXT Economy and the professional profile.
- Added persistent top-bar and Overview replay controls. Completion/dismissal is stored locally on the device.
- Tour copy distinguishes community signals from official decisions, local progress from cloud records, and demo opportunities from verified offers.

## Database and deployment boundaries

- Migration 0027 remains **PENDING USER APPLICATION** according to the packaged deployment inventory. The upload feature is restored in the frontend but actual uploads remain unavailable until 0027 is applied and verified in the intended NEXT Supabase project.
- Migration 0030 remains APPLIED — DO NOT RERUN.
- No SQL was executed, no migration was changed or added, and nothing was deployed.
- Migrations 0001–0030, protected backend/auth files and the existing NEXT AI Edge Function were not intentionally modified.

## Verification

- Community Voice render smoke: 11/11 PASS using mocked cloud results, including owner, non-owner, and pending-0027 paths.
- Python integration QA: 412/412 PASS after updating the expected release baseline.
- JavaScript syntax: PASS for changed application modules.
- These checks do not prove live Supabase storage, RLS or PostgreSQL behaviour. Live browser, cross-account and concurrency tests remain NOT VERIFIED.
