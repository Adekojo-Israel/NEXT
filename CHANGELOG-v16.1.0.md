# CHANGELOG — NEXT v16.1.0 (Connected Platform Experience and Functional Upgrade)

Baseline: v16.0.0 (ZIP sha256 `6213dd95…9496a`, preserved). No deployment, no SQL executed.

## Added
- `src/refs.js` — generic 8-character references (crypto-secure, collision-safe, legacy-compatible resolver).
- `src/skeletons.js` — skeleton loading helper with reduced-motion support and error+retry states.
- `src/service-centre.js` — NEXT Service page: device-local inbox, track-by-reference, pillar links,
  honest NOT-CONNECTED external-channel panel. New nav item "NEXT Service".
- `docs/MIGRATION-PROPOSAL-v16.1-workforce-cloud.md` — full cross-user workforce migration proposal
  (tables, RLS, indexes, server-side transition validation, security tests, rollback). NOT executed.
- `docs/MESSAGING-INTEGRATION-PROPOSAL.md` — WhatsApp/SMS/voice/Linq proposal. NOT connected.
- `docs/EMAIL-LIMIT-DIAGNOSIS-v16.1.md` — root cause: Supabase built-in SMTP = 2 emails/hour/project;
  resolution via owner-configured custom SMTP (Brevo/Resend free tiers), 30/hour default, adjustable.
- Settings → Account: in-app email-limit diagnosis note.

## Changed
- `index.html` — Version 16.1.0 footer; loads refs.js/skeletons.js/service-centre.js; NEXT Service nav item.
- `src/app.js` — new local reports/incidents/referrals use 8-char refs; Track a report validates and
  resolves new + legacy refs (local first, cloud when signed in) with skeleton + retry; adaptive
  3-tier community post presentation (normal <50 / medium 50–279 / plain >280, never truncated) in
  feed and composer; overview cloud snapshot skeleton + retry; report submissions notify NEXT Service.
- `src/cloud.js` — **only the reference-format replacement required by the brief**: the five date-based
  generators (NX/CV/IN/PJ/HR) now emit the shared 8-char crypto format, the report-link validator
  accepts new + legacy refs, and report creation retries with a fresh ref on unique collision (23505).
  No auth/RLS/query-logic change; DB constraints compatible (unique + length 3–40 only).
- `src/workforce.js` — refs on projects/applications; validated lifecycle transition map (illegal
  transitions refused); duplicate-application prevention with explicit re-apply after terminal status;
  openings filled/needed tracking; closing a project cancels open applications as new append-only
  history events; milestone acknowledgement + per-milestone history; NEXT Service inbox notifications
  for every event; honest LOCAL-vs-cloud labelling in the hero.
- `src/economy.js` — v16.1.0, refs shown on opportunity cards, NEXT Service card.
- `src/notifications.js` — skeleton while loading, error+retry instead of endless loading, and a
  device-local NEXT Service inbox section (visible signed-out too).
- `src/community-voice.js`, `src/incidents.js` — reference placeholders show the new format (legacy accepted).
- `src/learn.js` — version 16.1.0. `src/styles.css` — append-only skeleton/tier/service styles.
- `qa/integration-qa.py`, `qa/v15-integration-crosscheck.js` — pinned to 16.1.0 with v16.1.0 change anchors.

## Preserved / protected
- `backend-config.js`, `auth.js`, `next-ai` Edge Function, all 30 migrations, `supabase/` — untouched
  (backend-config.js and auth.js byte-identical to the v15.8.0 baseline; cloud.js differs only in the
  reference-format lines listed above).
- All existing routes, Community/Voice/Health/Learn features unchanged in behaviour.

## Known limitations
- Workforce/Economy remain device-local (LOCAL); cross-user recruitment BLOCKED pending approval of
  the v16.1.1 migration proposal. Authenticated cloud flows remain NOT VERIFIED (no test credentials).
- External messaging channels NOT CONNECTED (proposed). Email delivery limited by the provider until
  custom SMTP is configured by the owner. No deployment URL.
