# NEXT v16.2.5 — Submission reliability trim QA

**Date:** 2026-12-21

This release removes user-facing workflows whose required cloud round-trips are not verified, rather than presenting them as working.

## Changes

- Removed migration-0029 health-request and shared lesson cloud UI and handlers. Local Health directory/enquiry and local NEXT Learn lessons/revision tools remain.
- Removed migration-0028 incident lifecycle route/module loading, tracking deep-link and linked-incident lookup. Legacy report tracking and report-based map remain.
- Removed overview counts for those unavailable cloud workflows.
- Corrected the migration-0026 missing-table notice to reflect its APPLIED status.

## Verification — executed against this source tree

- Python integration QA: **409/409 PASS**; **14 SKIPPED** because historical external baseline files are unavailable (NOT VERIFIED).
- JavaScript QA: **18/18 suites PASS**.
- JavaScript syntax checks: PASS for application modules and QA scripts.
- Python syntax check: PASS.
- These are local/static/mock-harness checks; they do not prove live Supabase behaviour.
- Live browser end-to-end, authenticated AI round-trips, Workforce cross-account/concurrency, PostgreSQL runtime and RLS remain NOT VERIFIED unless separately performed.
- No SQL executed and nothing deployed.
