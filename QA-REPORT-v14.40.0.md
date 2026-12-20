# QA REPORT — NEXT v14.40.0 (community incidents: grouping, lifecycle, tracking, notifications)

**Scope:** static/offline QA of the v14.40.0 changes. **No SQL was executed and
no live Supabase/browser test was run by the agent** — the agent has no live
credentials and does not touch the database. Migration 0028 is packaged
**PENDING USER APPLICATION**; its application, verification run and live
behavioural matrix are owner-run (`docs/0028-APPLY-INSTRUCTIONS.md`) and are
not claimed here.

## Results

### Workspace QA (run by the agent in the full development workspace)

- `node --check` on all 12 `src/*.js` files: **12/12 PASS**.
- Integration QA (`qa/integration-qa.py`, full workspace incl. original v3-era
  baseline files used for diff checks): **330/330 PASS, 0 FAIL** (incl. the
  follow-upsert fix, grant-alignment and doc-accuracy checks).
- Smoke suites: **15/15 ALL PASS** — 13 previous suites unchanged and green,
  plus `qa/incidents-render-smoke.js` **23/23 PASS** and
  `qa/incidents-follow-grants-smoke.js` **22/22 PASS**.
- ZIP integrity: `unzip -t` clean (full sha256 list in the chat report).

### Packaged QA (independently reproducible from the release ZIP alone)

When `qa/integration-qa.py` is run from the ZIP contents only, the original
comparison baselines (pre-v14 files kept in the dev workspace) are unavailable,
so 13 baseline-diff checks are **SKIPPED — NOT VERIFIED**, and the remainder
pass: **317/317 PASS, 0 FAIL, 13 SKIPPED**. The 13 skipped checks are
diff-against-original checks only; they are **not claimed as verified** in the
packaged run. The full **330/330** figure is a workspace-only result and is
reported separately above. All 15 smoke suites and all 12 `node --check` runs are
fully reproducible from the ZIP alone (no baselines needed) and pass there
too.

## What was verified for v14.40.0 (final, corrected state)

- **Migration 0028 (static; sha256
  `6e41072b1cf33aa1da4c0213d531e0d8659b96667c15286197cad2015d9d05a8`):**
  header PENDING USER APPLICATION + project ref + WELLCOME warning +
  never-rerun 0001–0027; four new tables with expected columns/constraints
  (lifecycle check incl. `reopened`, unique link pair, `kind` check,
  `resolved_at`, `created_by`); RLS enabled **and forced** on all four
  (4× enable + 4× force); **policy counts: incidents 3 (SELECT/INSERT/UPDATE —
  no DELETE), links 3 (SELECT/INSERT/DELETE), updates 2 (SELECT/INSERT — no
  UPDATE and no DELETE), follows 3 (SELECT/INSERT/DELETE)**; semantics —
  incident insert pinned `status='submitted'` + admin + `created_by=auth.uid()`,
  update insert pinned `kind='update'` + admin + `author_id=auth.uid()`, link
  read requires `location_privacy='general'`/owner/admin, link write
  admin-only, ≥6 `is_next_admin()` references, UPDATE policy is a plain
  admin-only check with **no self-referencing subquery** (42P17 avoided;
  immutable columns protected by column-level UPDATE grants: `update (title,
  description, category, state, lga, community, status)` only); both triggers
  incl. security definer + `auth.uid()`; grants (4× revoke-from-anon, no anon,
  no table-level UPDATE on incidents — UPDATE is column-level on 7 columns,
  no UPDATE/DELETE grant on the timeline); **Realtime publication for exactly 3
  tables (`next_incidents`, `next_incident_reports`, `next_incident_updates`);
  `next_incident_follows` is excluded**; scoping — no ALTER on
  non-`next_incident*` tables, all dropped policies/triggers scoped to
  `next_incident*`, no new functions outside the two named ones; 0027 and 0026
  migrations byte-identical (sha256 pins).
- **Verification SQL (static; sha256
  `e7b1dfcc40607ea1f9845082f364eceddef4f7f5472fc3eb03f3d3700e32074a`):**
  SELECT-only outside comments, 12 `-- expect:` annotations, uses the real
  `pg_policies` columns (`qual`/`with_check`, never `using_expression`),
  includes `has_column_privilege`/`column_privileges` column-level assertions,
  a `no_self_referencing_policies` assertion, 0001–0027 regression checks
  (evidence buckets still private, report policies/trigger intact,
  proposal-evidence RLS still forced, project policies intact, project updates
  still append-only), and a WELLCOME guard (0 rows expected).
- **Apply-instructions doc (sha256
  `865fd9ccb3f2022fbee129fffaa3c831257703a6c8cfa8fba7cf0218faa9427e`):**
  PENDING status, project ref, savepoint-safe rolled-back live matrix with
  42501 expectations (citizen writes denied, timeline UPDATE/DELETE denied,
  admin incident/timeline DELETE denied, admin `SET created_by` denied via
  column grants, anon denied), WELLCOME warning; policy counts stated as
  3/3/2/3 and Realtime as exactly 3 tables.
- **cloud.js:** `INCIDENT_COLUMNS` contains no `created_by` (actor ids never
  selected into UI payloads); report-link reader selects only safe report
  columns; 42P01 / "does not exist" → honest "migration 0028 (pending user
  application)" error (a 42501 naming a `next_incident*` table is preserved as
  a real error, not mislabelled); all 14 incident methods exported additively;
  `followIncident` is INSERT-only with 23505-as-success (no UPDATE needed —
  0028 grants no UPDATE on follows); `listFollowedActivity` appends followed
  incidents (guarded so a pending 0028 cannot break the inbox); the frontend
  realtime channel `subscribeIncidentChanges` subscribes to all four tables
  (client-side only — `next_incident_follows` simply receives no events because
  the migration does not publish it).
- **incidents.js:** page module with `NEXT_INCIDENTS_PAGE` + `NEXT_INCIDENTS_OPEN`
  deep link; in-place `applyListFilter` (no re-render while typing); `loadList`
  has **no early return before the final paint** (signed-out notice renders);
  pending-0028 notice; admin forms (`incidentCreateForm` with cluster prefill,
  `incidentStatusForm`, `incidentLinkForm`, `incidentUpdateForm`); follow action;
  `status_change` rows rendered as "recorded by the database".
- **app.js / index.html:** `incidents:"Community incidents"` page title,
  `incidents:incidentsPage` view + wrapper, “incidents” added to the
  member/leader/administrator access lists, nav item `data-page="incidents"`,
  module `./src/incidents.js` loaded after `cloud.js`, Track-a-report
  `trackingIncidentLink` box + `fillTrackingIncidentLink` + `data-go-incident`
  deep-link handler, footer 14.40.0.
- **Render smoke (offline, real module + stub DOM + mock NEXTCloud), 23/23:**
  list render with counts and governance copy; non-admin sees no create/admin
  forms; search filtering toggles cards **without** rewriting `innerHTML`
  (html-set counter unchanged) with correct count/empty states; detail renders
  lifecycle pill, linked reports with open-report actions, timeline with admin
  update + ⚙ status_change; admin scenario drives the real delegated submit
  handler for status/link/update/create forms and asserts the mock cloud
  methods received the right arguments; unlink buttons per linked report;
  pending-0028 notice without fake data; signed-out sign-in notice renders.
- **Grants smoke (offline, real cloud.js + recording mock client), 22/22:**
  first follow = one plain INSERT; repeated follow = 23505 treated as success
  with no UPDATE issued; non-23505 errors (42501) thrown; genuine 42P01 still
  maps to the pending notice; unfollow = DELETE scoped to own row; and every
  incident write asserted against the exact 0028 grants (create = INSERT with
  `status:'submitted'` + `created_by`; status change = UPDATE of `{status}`
  only, inside the 7-column grant; update = INSERT `kind:'update'`; link =
  INSERT; unlink/unfollow = DELETE; never any UPDATE/upsert on the timeline or
  follows tables).
- **Pins/constraints:** `src/backend-config.js` sha256
  `97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1` unchanged;
  0026 `027fbddc…`, 0027 `bceb1628…` byte-identical; no `service_role`/secret
  pattern and no WELLCOME reference in the changed frontend files; original
  `window.NEXTCloud = {...}` export line unchanged; all earlier module exports
  intact (15/15 suites green).

## Honest outstanding items (NOT RUN / owner-run)

- Applying migration 0028 exactly once in `next-nigeria`
  (`uvzreyitzqmncfqdkzwy`) and running
  `verification/0028_incidents_verification.sql` — owner-run; not claimed.
- Savepoint-safe rolled-back 0028 live SQL matrix and the two-account browser
  journey (admin groups reports → citizens see the linked incident on
  Track-a-report, the timeline and the notifications inbox; citizen writes
  denied; private reports never leak through links) — owner-run; not claimed.
- The optional live two-account 0027 evidence test from v14.39.0 — still not
  completed; not claimed.
- All pre-existing outstanding live items from earlier QA reports/inventory.
- In the packaged (ZIP-only) integration-QA run, the 13 baseline-diff checks
  are SKIPPED (original baselines not in the ZIP) and are NOT claimed as
  verified there; they pass only in the full workspace run (330/330).

## Post-release static review corrections (same release, re-zipped)

- `src/cloud.js`: `followIncident()` no longer upserts (0028 grants no UPDATE
  on `next_incident_follows`); it INSERTs and treats 23505 as success. All
  other incident writes verified against the exact grants/policies (status
  UPDATE payload is `{status}` only, inside the column-level UPDATE grant).
  `incidentPending()` narrowed to 42P01/"does not exist" so 42501 errors are
  preserved, not mislabelled as pending.
- `docs/0028-APPLY-INSTRUCTIONS.md`: corrected the created_by-pin wording,
  policy counts (incidents 3 / links 3 / updates 2 / follows 3) and Realtime
  count (exactly 3 published; follows excluded).
- New `qa/incidents-follow-grants-smoke.js` **22/22 PASS**.
- Final re-run results (workspace): integration QA **330/330**, smokes
  **15/15**, `node --check` **12/12**, ZIP rebuilt and `unzip -t` clean.
  Packaged-only reproducible result: integration QA **317/317 PASS, 13 SKIPPED
  (NOT VERIFIED)**, smokes 15/15, `node --check` 12/12. Still **no live SQL
  run; 0028 remains unapplied**.
