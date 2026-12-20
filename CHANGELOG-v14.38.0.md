# NEXT v14.38.0 — 0026 applied (security verification passed) + Public projects page fixes

Continues from v14.37.0 (public project tracking). Migration **0026 is now
APPLIED once by the owner** in the dedicated `next-nigeria` project
(`uvzreyitzqmncfqdkzwy`) — Supabase returned "Success. No rows returned" — and
the policy-level security verification passed (inventory §8f). This release
records that status, fixes real page bugs found while connecting the interface
to the now-live 0026 schema, and adds an offline render smoke for the user
journey. **No migration was added, edited or rerun; 0001–0026 files are
untouched; `src/backend-config.js` is byte-identical.**

## Status records updated (documentation only)

- `NEXT-SQL-DEPLOYMENT-INVENTORY.md`: 0026 rows now **APPLIED — SECURITY
  VERIFICATION PASSED** (owner evidence: "Success. No rows returned"; owner
  UPDATE restricted to own projects; owner UPDATE preserves existing status
  via a database comparison against the existing row; admin UPDATE uses
  `is_next_admin()`; INSERT pins `status='announced'`; timeline INSERT pins
  `kind='update'`; timeline has no UPDATE policy). New §8f; §7 "PENDING
  APPLICATION: none".
- `docs/0026-APPLY-INSTRUCTIONS.md`: status **APPLIED — SECURITY VERIFICATION
  PASSED** + post-application record; step 3 marked DONE (do not rerun).
- `supabase/verification/0026_public_projects_verification.sql` §2: the
  owner-pin assertion was too strict about SQL expression **formatting** (line
  breaks in the stored `with_check`). The policy itself was inspected and
  confirmed correct — the assertion was relaxed to whitespace-normalized
  semantic comparison (`regexp_replace(expr, '\s+', ' ', 'g')`). **The
  correct policy was not changed to satisfy the faulty assertion.**
- README: v14.38.0 entry; 0026 recorded applied once; footer version 14.38.0.

## Real fixes in `src/project-tracking.js` (found by driving the page offline)

1. **Search focus bug:** the search input re-rendered `content.innerHTML` on
   every keystroke (`paint()`), destroying the input's focus/caret — users
   could not type more than one character. Filtering is now **in-place**
   (`applyListFilter()` toggles card visibility, updates the count, shows a
   filter empty-state) without rewriting the DOM.
2. **Signed-out / cloud-off notice never rendered:** `loadList()` had early
   `return`s that skipped the final `paint()`, so the "sign in"/"cloud not
   connected" notices were missing. Restructured to fall through to the final
   paint (verified by the render smoke).
3. **Detail-open flash:** opening/creating a project briefly rendered "Project
   not found" before loading; now goes straight through `loadDetail()` which
   paints the loading state.
4. **Responsive layout:** added a `@media(max-width:700px)` block (full-width
   filters, single-column card grid, tighter cards) in `src/styles.css`.

## Tests actually run (static/offline — no live claims)

- `node --check` all 11 source files: PASS.
- Integration QA: **275/275 PASS** (8 new v14.38.0 checks: 0026 APPLIED status
  records, relaxed verification assertion, in-place filtering, no-early-return
  fix, detail-flash fix, mobile CSS, render-smoke packaging, version bump,
  migrations 0001–0026 byte-untouched incl. 0026 sha256 pin).
- Smoke suites: **12/12 ALL PASS**, incl. new
  `qa/project-tracking-render-smoke.js` **18/18 PASS** — loads the real page
  module with a stub DOM + mock NEXTCloud and drives the offline journey:
  boot → list render (cards, status pill, progress, count, disclaimer,
  register form) → in-place search filtering (asserts NO `innerHTML` rewrite,
  correct hidden/count/empty states) → detail view (title, timeline with
  citizen update + system `⚙ status_change` entry, add-update form, owner
  edit form for own project, back action) → admin scenario (admin status form
  present, owner edit form absent for others' projects) → 42P01 pending-
  migration notice (create disabled, no fake data) → signed-out notice.
- `qa/project-tracking-smoke.js` (data layer, 20/20) still PASS — the
  interface is connected to the applied 0026 schema via the same NEXTCloud
  methods (listProjects/getProject/createProject/updateProject/
  setProjectStatus/addProjectUpdate/listProjectUpdates/deleteProject).

## NOT run by the agent (honest) — owner-run live tests

The live authenticated browser journey on the Public projects page (register
→ Announced → detail → progress update → timeline → owner cannot change
status → admin status change appears in timeline) and the savepoint-safe
rolled-back SQL matrix in `docs/0026-APPLY-INSTRUCTIONS.md` step 5 require
real authenticated sessions against the live project; the agent has no
credentials and does not touch the live database, so **no live Supabase or
browser test is claimed as passed here**.

## Preserved

All existing modules/features (feed, media, comments, reactions, sharing,
groups, reports, evidence gallery, proposals/votes, AI intelligence, provider
workflows, notifications); private buckets untouched; RLS untouched; citizen
votes remain signals only; only NEXT admins change statuses (proposals and
projects); no WELLCOME project touched; no service-role credentials anywhere
in the frontend.
