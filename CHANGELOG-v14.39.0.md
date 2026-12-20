# NEXT v14.39.0 — Community Voice proposal evidence attachments (+ voice loadList fix)

Continues from v14.38.0 (0026 applied; public project tracking live). The next
unfinished roadmap item was **proposal evidence attachments** — explicitly
deferred in `docs/0022-COMMUNITY-VOICE-REVIEW.md` §D item 9 ("future migration
if wanted"). This release implements it end-to-end: a new **forward-only
migration 0027 (PENDING USER APPLICATION — not applied, not executed)**, the
cloud data layer, the proposal-detail UI reusing the existing shared lightbox,
plus one real page bug found by the new render smoke. **Migrations 0001–0026
were not edited or rerun; `src/backend-config.js` is byte-identical; the
report-evidence schema/bucket (`next-report-evidence` / `report_evidence`) is
untouched.**

## New: proposal evidence attachments (roadmap 0022 §D.9)

- **Migration `supabase/migrations/0027_next_proposal_evidence.sql`** (header
  marked `PENDING USER APPLICATION`, dedicated-project ref
  `uvzreyitzqmncfqdkzwy`, WELLCOME warning, never-rerun note):
  - private bucket `next-proposal-evidence` (5 MB, JPEG/PNG/WebP, idempotent
    insert, owner-folder paths `<uid>/<proposal-uuid>/<file>`) with 3 storage
    policies on `storage.objects` pinning `bucket_id` + owner folder, admin
    read via `public.is_next_admin()` — mirroring 0001's report-evidence
    pattern;
  - `public.next_proposal_evidence` (id, `proposal_id` FK →
    `next_community_proposals(id)` ON DELETE CASCADE, `owner_id`, unique
    `storage_path`, `media_type` check, `caption ≤ 500`, `created_at`);
    RLS **enabled and forced**; SELECT for active users only where the parent
    proposal is visible (the 0022 rule: non-draft, or owner, or admin);
    INSERT only by the proposal owner (the 0001 rule); DELETE owner-or-admin;
    **no UPDATE policy and no UPDATE grant** (immutable metadata, 0021
    pattern); grants to `authenticated` only — nothing to `anon`; guarded
    Realtime publication.
  - `supabase/verification/0027_proposal_evidence_verification.sql` —
    read-only (SELECT-only, `-- expect:` annotated) post-application checks
    incl. bucket privacy/limits, the 3 storage policies, RLS t/t, policy
    semantics (whitespace-normalized), grants, `has_table_privilege` matrix,
    realtime entry, 0025/0026 regression checks and a WELLCOME isolation
    guard (0 rows).
  - `docs/0027-APPLY-INSTRUCTIONS.md` — prechecks, one-time apply, read-only
    verification, savepoint-safe rolled-back live behavioural matrix
    (owner-only insert succeeds; non-owner insert denied; UPDATE denied 42501;
    owner delete allowed; anon denied), all inside one transaction ended by
    ROLLBACK.
- **`src/cloud.js`** (additive; all existing exports unchanged):
  `amProposalOwner` (ownership probed via `.eq('owner_id', user.id)` —
  `owner_id` is **never selected** anywhere, the 0022 anonymity rule holds),
  `listProposalEvidence` (metadata read + **300 s signed URLs only**;
  `storage_path` never returned to the UI), `uploadProposalEvidence` (up to 3
  images, type/size validation, bucket upload + metadata insert with
  **rollback `remove()` of uploaded objects on failure**), and
  `deleteProposalEvidence` (row delete, then bucket object cleanup). A
  PostgREST `42P01` on `next_proposal_evidence` is mapped to an honest
  "migration 0027 (pending user application)" error.
- **`src/community-voice.js`** — the proposal detail gains a **Proposal
  evidence** panel (between Linked reports and Progress): async-loaded gallery
  with thumbnails that open the **existing shared lightbox**
  (`window.NEXT_OPEN_MEDIA_VIEWER`, exposed from `src/app.js`), per-image
  Remove buttons and an upload form (files + optional caption) for the
  proposal owner only; signed-in non-owners see the gallery read-only;
  signed-out visitors see a sign-in note; while 0027 is pending the panel
  shows the honest notice + retry and no fake data. `safeMediaUrl()` rejects
  any `/storage/v1/object/public/` URL (same guard as app.js).
- **`src/styles.css`** — evidence panel styles (`.voice-evidence-grid`,
  `.evidence-item-wrap`, `.evidence-thumb`, `.evidence-remove`) incl. a
  mobile `@media(max-width:700px)` rule.
- Version 14.39.0 in the `index.html` footer; README, inventory (§1.1/§1.2/§7
  + new §8g PENDING), CHANGELOG/QA-REPORT updated.

## Real bug fixed in `src/community-voice.js` (found by the new render smoke)

`loadList()` had an early `return` when the session resolved to "no user",
skipping the final `paint()`. Because `auth.js` resolves the one-shot session
signal **before** dispatching `next-auth-changed`, every repaint trigger
fired while the first run was still in flight and was deduped — so signed-out
visitors were stuck on "Checking your NEXT session…" forever. Restructured
with **no early return before the final paint** (same bug class fixed for the
projects page in v14.38.0). The render smoke now asserts the sign-in panel
actually renders when signed out.

## Tests actually run (static/offline — no live claims)

- `node --check` all 11 source files: PASS.
- Integration QA: **302/302 PASS** (27 new v14.39.0 checks: 0027 schema,
  policies, grants, RLS force, no-UPDATE, untouched report-evidence schema,
  0026 byte-pin, read-only verification SQL, apply-instructions doc, inventory
  §8g PENDING, cloud.js bucket/signed-URL/42P01/rollback/exports/no-owner_id-
  select, UI wiring, safeMediaUrl, loadList fix, lightbox export, CSS, render
  smoke packaging, backend-config sha256 pin, no service_role/WELLCOME).
- Smoke suites: **13/13 ALL PASS**, incl. new
  `qa/community-voice-render-smoke.js` **16/16 PASS** — loads the real page
  module with a stub DOM + mock NEXTCloud and drives: boot/list → detail →
  evidence gallery (signed URLs, count, thumbnails) → owner sees upload form +
  Remove → lightbox invoked with filtered items at the right index →
  **public bucket URL rejected** → remove-evidence calls delete with the right
  id → non-owner sees gallery but no upload/remove → 0027-pending notice with
  retry and no fake data → signed-out sign-in panel renders.

## Not claimed

Applying 0027, running its verification, and any live Supabase/browser
behavioural test (two-account evidence journey) remain **owner-run** — see
`docs/0027-APPLY-INSTRUCTIONS.md`. The agent executed no SQL and no live
session at any point.
