# NEXT v14.37.0 — Public project tracking

Implements the next unfinished roadmap item from the README product direction:
**"public project tracking"** (community intelligence was shipped in v14.34.0;
verified institutional response workflows in 0019/0020 — those were already
done). Builds on v14.36.0 (social community feed, migrations 0024 applied once
and 0025 applied once with core permission verification passed) **without
rebuilding or altering anything existing**.

## What was inspected first (existing capabilities reused)

- Roadmap: README "Product direction" lists public project tracking as a later
  roadmap item; grep across `src/`, `index.html` and all migrations confirmed
  zero existing project-tracking code or tables before this change.
- Patterns reused: migration 0022 (Community Voice) for schema/RLS/grants/
  realtime/trigger style; migration 0025 lesson (column-level UPDATE discipline)
  for the updates table (append-only, no UPDATE grant); `src/cloud.js`
  Community Voice data layer for the NEXTCloud method style (plain INSERT,
  no merge-upserts, identity columns not selected on reads);
  `src/community-voice.js` for the page-module pattern (state, paint, event
  delegation on `#content`, realtime debounce, auth events).
- Dependencies verified present in applied migrations: `public.profiles`
  (`role_status`), `public.is_next_admin()`, `auth.users`, Realtime
  publication `supabase_realtime`.

## What was built

### Database — new forward-only migration `0026_next_public_projects.sql` (PENDING USER APPLICATION)

- Run **exactly once** in the dedicated `next-nigeria` project only
  (`uvzreyitzqmncfqdkzwy`); never in a WELLCOME project; never rerun or edit
  0001–0025. Prechecks inspect the schema directly (no migration-history table).
- `public.next_public_projects`: `id`, `reference_code` ("PJ-…", unique),
  `owner_id → auth.users`, `title` (4–160), `description` (20–5000),
  `category` (10 fixed values), `state`/`lga`/`community`, `status`
  (`announced|in_progress|delayed|completed|suspended|cancelled`,
  default `announced`), `progress_percent` (0–100), optional `source_note`,
  `is_anonymous` (presentation only — `owner_id` always stored), timestamps.
- `public.next_project_updates`: append-only timeline — `project_id` (cascade),
  `author_id`, `kind` (`update` | `status_change`), `body` (10–2000), `created_at`.
- RLS **enabled and forced** on both tables; least-privilege grants to
  `authenticated` only (nothing to `anon`; **no UPDATE grant on
  `next_project_updates`**).
- Policies: active users read all; insert own project pinned to
  `status='announced'`; **owner UPDATE pins `status` to its current value via a
  self-referencing subquery — only NEXT admins (`is_next_admin()`) change
  status**; updates insert pinned to `kind='update'` (status_change rows are
  trigger-only); deletes owner/admin.
- Triggers: `updated_at` maintenance; security-definer
  `next_record_project_status_change()` appends a `status_change` timeline row
  with the real `auth.uid()` on every admin status change.
- Guarded Realtime publication for both tables.
- Read-only verification: `supabase/verification/0026_public_projects_verification.sql`
  (assertion-style, §1–§8 incl. 0025-hardening regression and WELLCOME guard);
  manual steps incl. a savepoint-safe rolled-back live test:
  `docs/0026-APPLY-INSTRUCTIONS.md`.

### Cloud layer (`src/cloud.js`, additive only)

- New exported methods: `listProjects`, `getProject`, `createProject`,
  `updateProject`, `setProjectStatus`, `addProjectUpdate`, `listProjectUpdates`,
  `deleteProject`, `subscribeProjectChanges` (realtime channel
  `next-projects-live`).
- `createProject` always sends `status:'announced'` and a `PJ-…` reference.
- `updateProject` **throws if a defined `status` is patched** — owners can edit
  details/progress only; the owner RLS policy pins status server-side as well.
- `setProjectStatus` is the only status writer (admin RLS).
- `addProjectUpdate` pins `kind:'update'`; update reads
  (`listProjectUpdates`) select `id,kind,body,created_at` only — **author
  identity is never returned**.
- All existing exports/methods unchanged (QA-asserted).

### Frontend — new module `src/project-tracking.js` + wiring

- New nav item **"🗂 Public projects"** (COMMUNITY group) in `index.html`,
  visible to Community member / leader / Administrator roles; module loaded
  after `ai-intelligence.js`; footer version 14.37.0.
- `app.js`: `pageTitles.projects`, `views.projects: projectsPage`, access lists.
- Page features: honest status notices (cloud off / signed out / **migration
  0026 pending — PostgREST 42P01 detected, create disabled, no fake data**);
  project registration form (title, description, category, state/LGA/community,
  progress, source note, anonymous toggle); search + category/status filters;
  project cards (status pill, progress bar, area, update count, reference);
  detail view with append-only progress timeline (system status-change entries
  marked), owner edit form (details/progress only), admin-only status change
  form, and add-update form; realtime refresh via `subscribeProjectChanges`.
- UI copy labels entries **"community-registered, not officially verified"**.
- Styles: additive `.proj-*` block in `src/styles.css` (reuses panel/btn/tag/
  status/timeline classes).

## What was actually tested (static/offline — no live DB claims)

- `node --check` on all 11 source files: PASS.
- Integration QA: **266/266 PASS** (13 new v14.37.0 checks: migration
  packaging/scope/RLS/policies/grants/trigger, read-only assertion-style
  verification SQL, apply-instructions doc, index.html + app.js wiring,
  cloud.js safety invariants, page module, styles; migration-count and version
  checks updated to 0001–0026 / 14.37.0; baseline-diff anchors still pass).
- Smoke suites: **11/11 PASS**, incl. new `qa/project-tracking-smoke.js`
  (20/20) asserting exact PostgREST operations: PJ- reference + pinned
  `announced` status on create, status rejected in owner update, `{status}`-only
  admin update, `kind='update'` pinned on timeline inserts, author_id never
  selected on update reads, 42P01 propagation for the pending-migration UI.
- **NOT RUN (honest):** live Supabase execution of migration 0026 (it is
  PENDING USER APPLICATION — owner applies it once), the 0026 verification
  script, and the rolled-back live behavioural matrix in
  `docs/0026-APPLY-INSTRUCTIONS.md`. No live behavioural test is claimed.

## Preserved

- All existing modules and workflows (feed, media, comments, reactions,
  sharing, groups, reports, evidence gallery, proposals/votes, AI intelligence,
  provider workflows) — additive changes only; `src/backend-config.js`
  byte-identical (sha256 `97989ea5…`); migrations 0001–0025 untouched;
  private buckets untouched; citizen votes remain signals only and only NEXT
  admins change statuses (proposals **and** now project status).
