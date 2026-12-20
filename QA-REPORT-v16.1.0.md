# NEXT v16.1.0 — QA Report

**Release:** v16.1.0 (Platform Expansion, part 13 of the assignment) on the v16.0.0 static vanilla HTML/CSS/JS SPA.
**Date:** 2026-12-14 (Africa/Lagos). **Artifact:** `NEXT-v16.1.0-Platform-Expansion.zip`, verified to extract **byte-identical** to the working tree (`diff -r` clean, 164 files; `SHA256SUMS-v16.1.0.txt` inside the ZIP verifies all 164 entries with `sha256sum -c`). The ZIP's own sha256 is recorded in the release sidecar `SHA256SUMS-v16.1.0-ZIP.txt` next to the ZIP (it cannot be embedded inside the ZIP itself, since the QA report is part of the ZIP).
**Baseline:** v16.0.0 ZIP `NEXT-v16.0.0-Platform-Expansion.zip` (sha256 `6213dd95964bd7968cc39ec1343d16e354cf544082088a82e903edd95dc9496a`) preserved separately; v15.8.0 baseline tree kept for diffs.

## Automated results (all executed this session against `python3 -m http.server 8099` + Chromium 1247)

| Harness | Result |
|---|---|
| `qa/integration-qa.py` (static allowlist QA, re-pinned to 16.1.0) | **376/376 PASS** |
| `qa/v15-integration-crosscheck.js` (v15.x feature cross-check) | **ALL PASS** |
| Browser Playwright suite v16.1.0 (`.cache/v161_qa.py`, sections A–J: boot/nav, refs unit ×300 + collision retry, adaptive post tiers + composer + XSS, local report 8-char ref + inbox notify, tracking skeleton/legacy/new/invalid, workforce full lifecycle incl. guards/duplicate/re-apply/milestones/ack/close, NEXT Service centre track + NOT CONNECTED panel, signed-out local inbox, economy, mobile 390px ×6 + nav toggle, zero unexpected console errors) | **58/58 PASS** |
| Regression: v16.0.0 browser suite (`.cache/v160_qa.py`, re-pinned 16.1.0) | **49/49 PASS** |
| Regression: v15.8.0 browser suite (`.cache/v180_qa.py`, re-pinned 16.1.0) | **54/54 PASS** |
| `node --check` on all `src/*.js` | **ALL OK** (`supabase/functions/next-ai/index.ts` is Deno TS, protected, untouched) |
| Protected-file check vs v16.0.0 ZIP | `backend-config.js`, `auth.js`, all 30 migrations, `next-ai/index.ts` **byte-identical**; `cloud.js` differs **only** in the sanctioned Part-3 ref-format lines (8-char crypto generator with uniform rejection sampling, legacy validator, 23505 collision retry ≤5) — diff-verified line-by-line |
| ZIP integrity | extracts cleanly; `diff -r` vs working tree: identical |

## Defects found by the browser suite and fixed in this release
1. `refs.js`/`cloud.js` ref generator used `% 32` over a **31-symbol** alphabet → ~1/32 of refs contained the literal string "undefined". Fixed with rejection sampling (bytes ≥ 248 redrawn, `% 31`) — now exactly uniform; verified with 5,000 generated refs all matching `/^[A-HJ-NP-Z2-9]{8}$/`, unique.
2. `workforce.js` apply handler: local `const note` shadowed the `note()` notification helper → application notifications were never written to the NEXT Service inbox. Helper renamed `notifySvc`; verified inbox entry end-to-end.
3. `workforce.js` transition map missing `accepted → in progress` (start-work path). Added; guard suite re-run green.
4. `workforce.js` project **edit** path wrote `ref: undefined` into the record. Fixed (keeps existing ref on edit).
5. `notifications.js` module page only activated on nav click, not on hash navigation (direct link/back-forward left the local inbox unrendered). Added `hashchange` activation; verified signed-out local inbox renders.

## Feature verification highlights (browser, LOCAL/demo mode)
- **8-char crypto refs**: new local reports get exactly-8-char refs; legacy `NX-001` still resolves (tracking card renders); case-insensitive; invalid refs rejected with notice; refs never used as authorisation.
- **Adaptive post tiers**: short = coloured art normal; 92 chars = `.feed-art-medium` + notice, colour kept; >280 = forced plain + notice, swatch refused, full text kept in DOM (`.feed-text.clamped` + `.feed-seemore` on feed card); XSS post escaped.
- **Workforce lifecycle**: create (8-char ref) → publish → apply (8-char ref, status submitted) → duplicate blocked ("Applied", no button) → inbox notifications → legal transitions only (submitted→…→offer→accepted→in progress→completed; illegal jumps refused by `canTransition`) → milestones todo→in progress→done→acknowledged with append-only history → owner ack → close; hero honestly labelled LOCAL prototype.
- **NEXT Service centre**: inbox items render; track-by-ref finds new + legacy reports; rejects invalid; external channels panel labelled **NOT CONNECTED** (WhatsApp/SMS/voice = PROPOSED, see docs).
- **Skeletons**: tracking lookup shows `.skel-wrap` during the simulated latency; notifications list skeleton; retry paths present.
- **Mobile 390px**: no horizontal overflow on workforce/economy/serviceCentre/community/tracking/profile; nav toggle opens sidebar incl. NEXT Service.
- **Zero unexpected console/page errors** (signed-out Supabase 401/400/42501 and "cloud client is inactive" noise expected and allowlisted).

## Labels / honesty
- LIVE: static app served locally for QA only — **no deployment** (BLOCKED, not requested).
- LOCAL: all workforce/civic/economy data is device-local demo state, labelled as such in the UI.
- PROPOSED / NOT EXECUTED: `docs/MIGRATION-PROPOSAL-v16.1-workforce-cloud.md` (next_wf_* tables + RLS + server-side transition validation — no SQL run), `docs/MESSAGING-INTEGRATION-PROPOSAL.md` (WhatsApp Cloud API/SMS/voice — NOT connected), `docs/EMAIL-LIMIT-DIAGNOSIS-v16.1.md` (root cause of ~2 emails/hr = Supabase built-in project-level SMTP; remedy = owner-configured custom SMTP + `rate_limit_email_sent`; dashboard-only, no frontend change).
- BLOCKED (unchanged): authenticated cloud flows (no test account credentials available this session), deployment, executing migrations.
- No emails/SMS/messages/applications/notifications were delivered to anyone — the inbox is an in-app device-local list. No cross-account interaction was tested or claimed. No credentials, keys, verified users, placements, payments or outcomes are invented anywhere in the release.

## Screenshots
`uploads/v161-shots/`: `community-tiers.png`, `service-centre.png`, `workforce.png`, `tracking.png`, `mobile-community-390.png` (captured this session, LOCAL demo data).

## Not verified
- Authenticated multi-user cloud behaviour (requires test credentials; cloud flows remain BLOCKED).
- Actual email delivery rates (require owner dashboard/SMTP configuration outside this workspace).
- Any migration execution (proposed only).
