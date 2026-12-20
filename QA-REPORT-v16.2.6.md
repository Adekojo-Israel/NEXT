# NEXT v16.2.6 — Proposal evidence and guided tour QA

**Date:** 21 December 2026

## Changes

- Restored Community Voice proposal evidence gallery, owner upload/removal controls and shared media viewer.
- Added a cloud-readiness gate so upload controls only appear after the proposal-evidence table can be read. Pending migration errors produce an explicit notice and no upload form.
- Added a first-visit, replayable guided tour with nine steps, keyboard controls, responsive dialog layout and device-local dismissal/completion state.
- Updated README, changelog and submission guidance.

## Verification — executed against this source tree

- Community Voice render smoke: **11/11 PASS**. Uses mocked cloud responses for owner, non-owner, pending migration and signed-out states.
- Python integration QA: **412/412 PASS**; **14 SKIPPED** because historical external baseline files are unavailable (NOT VERIFIED).
- JavaScript syntax: PASS for changed application modules.
- Python syntax: PASS for integration QA.

## Not verified

- Migration 0027 is still marked PENDING USER APPLICATION. No live upload was attempted; apply and run its read-only verification SQL before expecting actual uploads to work.
- No live browser end-to-end or Supabase Storage test was performed.
- PostgreSQL runtime, RLS, signed URL retrieval, cross-account Workforce security and concurrency remain NOT VERIFIED.
- No SQL was executed and nothing was deployed.
