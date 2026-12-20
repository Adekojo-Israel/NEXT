# QA REPORT — NEXT v14.39.0 (Community Voice proposal evidence attachments + voice loadList fix)

**Scope:** static/offline QA of the v14.39.0 changes. **No SQL was executed
and no live Supabase/browser test was run by the agent** — the agent has no
live credentials and does not touch the database. Migration 0027 is packaged
**PENDING USER APPLICATION**; its application, verification run and live
behavioural matrix are owner-run (`docs/0027-APPLY-INSTRUCTIONS.md`) and are
not claimed here.

## Results

- `node --check` on all 11 `src/*.js` files: **PASS**.
- Integration QA (`qa/integration-qa.py`): **302/302 PASS, 0 FAIL**.
- Smoke suites: **13/13 ALL PASS** — the 12 previous suites unchanged and
  green, plus new `qa/community-voice-render-smoke.js` **16/16 PASS**.
- ZIP integrity: `unzip -t` clean (full sha256 list in the chat report).

## What was verified for v14.39.0

- **Migration 0027 (static):** header PENDING USER APPLICATION + dedicated
  project ref + WELLCOME warning + never-rerun; private
  `next-proposal-evidence` bucket (false, 5 242 880 bytes,
  jpeg/png/webp, `on conflict do nothing`); exactly 3 storage policies on
  `storage.objects` pinning bucket + owner folder with admin read; table
  `next_proposal_evidence` with FK cascade to `next_community_proposals`,
  unique `storage_path`, media_type/caption checks; RLS enabled **and
  forced**; exactly select/insert/delete table policies and **no UPDATE**;
  insert = proposal owner only; select = proposal visibility (draft/owner/
  admin, 0022 rule); delete = owner or admin; grants `select, insert, delete`
  to `authenticated` only (no anon, no update); guarded Realtime publication;
  **code lines do not touch** `next-report-evidence` / `public.report_evidence`
  / `community_reports`; 0027 is the only new migration and 0026 remains
  byte-identical (sha256 pin `027fbddc…`).
- **Verification SQL (static):** SELECT-only outside comments (no
  statement-starting DML/DDL), ≥8 `-- expect:` annotations, `pg_policies` +
  `has_table_privilege` checks, 0025/0026 regression + WELLCOME guard.
- **Apply instructions doc:** PENDING status, project ref, savepoint-safe
  rolled-back live matrix, owner-only, WELLCOME warning.
- **Inventory:** §1.1/§1.2 rows + §7 + new §8g record 0027 as PENDING USER
  APPLICATION with sha256 (16) hashes; the 0026 APPLIED §8f record is intact.
- **cloud.js:** private bucket constant; 300 s `createSignedUrl` only;
  `storage_path` never returned; 42P01 → honest "pending user application";
  upload rollback removes uploaded bucket objects; delete removes the bucket
  object after the row delete; the 4 methods exported additively; **no
  `.select('…owner_id…')` anywhere** — ownership is probed with
  `.eq('owner_id', user.id)` so anonymous-proposal owner identity is never
  exposed.
- **community-voice.js:** evidence panel anchors (gallery, `voiceEvidenceForm`,
  `open-evidence`, `remove-evidence`, `retry-evidence`, pending notice),
  `safeMediaUrl` public-bucket rejection, shared lightbox via
  `window.NEXT_OPEN_MEDIA_VIEWER`, and the **loadList no-early-return fix**
  (signed-out users now get the sign-in panel instead of an eternal loading
  state — a real bug exposed by the new render smoke).
- **app.js / styles.css / index.html:** `window.NEXT_OPEN_MEDIA_VIEWER`
  export, evidence panel CSS incl. mobile rule, footer version 14.39.0.
- **Render smoke (offline, real module + stub DOM + mock NEXTCloud), 16/16:**
  list render; detail with evidence panel (count "2 images", signed-URL
  thumbnails, panel ordering); owner upload form + Remove buttons; lightbox
  call with 2 filtered https items at index 1; **public bucket URL rejected**
  (`src=""`, only the signed item reaches the viewer); remove-evidence calls
  `deleteProposalEvidence('ev-1')`; non-owner read-only gallery; 0027-pending
  notice + retry + no fake evidence + rest of detail intact; signed-out
  sign-in panel renders (regression test for the loadList fix).
- **Pins/constraints:** `src/backend-config.js` sha256
  `97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1` unchanged;
  no `service_role`/secret pattern and no WELLCOME reference in the changed
  frontend files; original `window.NEXTCloud = {...}` export line unchanged;
  15 original Community Voice methods still exported.

## Honest outstanding items (NOT RUN / owner-run)

- Applying migration 0027 exactly once in `next-nigeria`
  (`uvzreyitzqmncfqdkzwy`) and running
  `verification/0027_proposal_evidence_verification.sql` — owner-run; not
  claimed.
- Savepoint-safe rolled-back 0027 live SQL matrix and the two-account browser
  evidence journey (owner uploads → members view signed URLs → non-owner
  cannot insert/delete → owner removes → 42501 on UPDATE) — owner-run; not
  claimed.
- All pre-existing outstanding live items from earlier QA reports/inventory
  (0024 20-row matrix, 0026 behavioural matrix, etc.).
