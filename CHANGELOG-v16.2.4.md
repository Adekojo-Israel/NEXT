# NEXT v16.2.4 — Submission hardening

**Date:** 2026-12-21  
**Baseline:** v16.2.3 Workforce Cloud — migration 0030 applied by the project owner on 2026-12-20.

## Changes

1. **Removed disconnected integrations from the user experience.** Removed the nonfunctional Fetch.ai status stub and its Community Intelligence status line. Removed the proposed WhatsApp/SMS/iMessage/voice/Linq panel from NEXT Service. NEXT Service remains an in-app inbox; it does not claim to send external messages.
2. **Corrected Workforce status documentation.** Source comments now reflect that migration 0030 is owner-applied. Cross-account and concurrent live behaviour remain explicitly NOT VERIFIED.
3. **Fixed a real community-post submission defect.** The long coloured-post submit branch referenced undefined `COLOURED_MAX`, which could throw when a long coloured post was submitted. It now uses the existing `LONG_AT` threshold consistently. Posts of 280 characters or more automatically publish as plain text; text is never truncated. Preview and submit use the same boundary.
4. **Removed the unavailable proposal-evidence feature from Community Voice.** Migration 0027 is still marked pending in the deployment inventory, so the detail-page gallery, upload form, retry action and owner-permission probe are removed from this release. Existing report evidence remains available through the linked report workflow; proposal voting, comments, report links and progress remain intact.
5. **Removed stale Economy copy.** Demo needs remain clearly labelled and can prefill a project. The unimplemented live Civic-report-to-Economy feed is no longer advertised in the interface.
6. **Submission metadata.** Updated the page title and visible version to v16.2.4; refreshed Arbiter submission and demo materials.
7. **QA maintenance.** Updated obsolete tests to the current 8-character reference and 50/280-character post rules; fixed the report-submit test harness to load the reference helper; changed a missing external-baseline comparison to an honest NOT VERIFIED skip.

## Protected boundaries

- `src/backend-config.js`, `src/auth.js`, `src/cloud.js`, and `supabase/functions/next-ai/index.ts` were not intentionally modified.
- Migrations 0001–0030 were not modified. Migration 0030 remains APPLIED — DO NOT RERUN.
- No migration 0031 was created.
- No SQL was executed and nothing was deployed.
- No service-role key or provider credential was added to the frontend.

## Known limitations retained honestly

- Workforce cross-account and concurrency behaviour have not been independently tested with separate authorised accounts.
- Authenticated NEXT AI round-trips and learning cloud sync are not verified in this QA run; deterministic/local fallbacks remain available and labelled.
- Community Voice proposal-evidence UI is removed until migration 0027 is applied; report evidence on linked reports remains available. The live Civic-report-to-Economy feed is not connected.
- Sample Economy needs/providers and sample Workforce listings are DEMO, not real opportunities, businesses or outcomes.
- NEXT does not process payments or send SMS, email, WhatsApp, voice or push messages.
- No public deployment URL is included.
