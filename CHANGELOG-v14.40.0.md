# NEXT v14.40.0 — Community Reporting & Incident Resolution (community incidents)

Continues from v14.39.0. Upgrades Community Reporting into a fuller
problem-resolution experience: **reviewed incident grouping** (A), an
**admin-driven incident lifecycle** (B), **citizen progress tracking** (C),
**evidence/location improvements kept intact** (D — existing private evidence
storage, ownership rules and location privacy are untouched), **accountability
tooling** (E — admin-only writes, RLS-enforced, append-only auditable
timeline) and **notifications integration** (F — followed incidents surface in
the existing in-app notifications inbox; no push/SMS/email is claimed).

**Why a migration was genuinely necessary:** the previous prototype stored
human-reviewed report associations only in the browser (`state.incidentLinks`)
and its own UI states "no official incident is created and no cloud records are
changed". Persistent, RLS-protected grouping, an auditable lifecycle and citizen
incident-following cannot be built safely on localStorage, so **forward-only
migration 0028 (PENDING USER APPLICATION — not applied, not executed)** adds
four new tables and changes nothing existing. 0001–0027 files are untouched;
`src/backend-config.js` is byte-identical.

## A. Incident grouping (migration 0028, admin-reviewed)

- `next_incident_reports` links reports to an incident **non-destructively** —
  every original citizen report and its evidence is preserved; nothing is
  merged, edited or deleted. Unique (incident_id, report_id); duplicate links
  return "already linked".
- Link **read** requires the linked report to be visible to the reader
  (general location / owner / admin — the 0001 rule), so private-location
  reports never leak through an incident.
- Link **write** (link/unlink) is **NEXT-admin only** (RLS) — grouping is a
  reviewed administrative action, never automatic. Similarity clusters in the
  Community intelligence panel remain **review leads only**: the new Incidents
  page offers an optional cluster prefill that the admin reviews field by
  field before creating.
- New **Incidents page** (`src/incidents.js`, nav “🚨 Incidents”, registered in
  pageTitles/views/access lists for member/leader/administrator roles): search
  + category/status filters (**in-place filtering** — no focus loss, v14.38.0
  lesson), incident cards with linked-report and update counts.

## B. Incident lifecycle

- Status set: `submitted → under_review → confirmed → in_progress → resolved`
  (`reopened` allowed), default/pinned `submitted` on insert; **only NEXT
  admins can change it** (RLS), citizens get no write path.
- Status changes are appended to the timeline by a **security-definer trigger**
  with the real `auth.uid()` (`kind='status_change'`), exactly like 0004/0026 —
  clients cannot forge them.
- The UI labels the lifecycle explicitly and never implies an authority has
  acted unless separately verified.

## C. Citizen progress tracking

- New **Incidents page detail**: lifecycle pill, linked reports (each opens the
  existing Track-a-report page by reference), append-only timeline (admin-
  published updates vs. database-recorded status changes), Follow button.
- **Track-a-report** now shows a **“Linked incident”** box: which reviewed
  incident the report is grouped under (with a deep link into the incident),
  or an honest “not linked yet” note. Uses `NEXTCloud.listIncidentsForReport`.
- `next_incident_follows` (mirrors `report_follows` 0006) powers following.
- Pending-0028 deployments get an honest notice (“migration 0028 pending user
  application … report tracking keeps working”) and no faked data; signed-out
  users get a sign-in notice (the v14.39.0 no-early-return fix is applied to
  the new page's `loadList()` from the start).

## D. Evidence & location (preserved + hardened)

- Report evidence uploads, the private `next-report-evidence` bucket, owner/admin
  metadata policies, 300 s signed URLs, public-URL rejection and the shared
  lightbox are **unchanged** (0001/0027 pins verified). Location privacy
  (`general`/`exact`/`private`), coordinates and manual street details are
  unchanged; incident links additionally filter by report visibility (above).

## E. Accountability & administration

- Admin-only (RLS) incident create / link / unlink / status / verified update.
  `next_incident_updates` is **append-only** (no UPDATE policy/grant); admin
  inserts are pinned to `kind='update'`; delete is author-or-admin.
- The timeline distinguishes **administrator-published updates** from
  **database-recorded status changes**; citizen submissions stay on their own
  reports. Moderation / investigation / public-update workflows (0003/0004) are
  untouched.

## F. Notifications

- `NEXTCloud.listFollowedActivity` now also returns followed incidents
  (kind Community / subkind “Incident”), so incident follows appear in the
  existing notifications inbox and bell counts. Delivery remains **in-app
  activity only** — no push, SMS or email is claimed (pending 0028 must not
  break the inbox; the call is guarded).

## Files

- New: `supabase/migrations/0028_next_incidents.sql`,
  `supabase/verification/0028_incidents_verification.sql`,
  `docs/0028-APPLY-INSTRUCTIONS.md`, `src/incidents.js`,
  `qa/incidents-render-smoke.js`, `CHANGELOG-v14.40.0.md`, `QA-REPORT-v14.40.0.md`.
- Changed: `src/cloud.js` (14 incident methods, additive exports; incident
  entries in `listFollowedActivity`), `src/app.js` (pageTitles/views/wrapper,
  access lists, Track-a-report linked-incident box + deep-link handler),
  `index.html` (nav item, module list, footer 14.40.0), `src/styles.css`
  (incidents page styles), `qa/integration-qa.py`, `README.md`,
  `NEXT-SQL-DEPLOYMENT-INVENTORY.md` (§1.1/§1.2/§7 + new §8h).

## Tests actually run (static/offline — no live claims)

- `node --check` all 12 source files: PASS.
- Integration QA: **326/326 PASS** (24 new v14.40.0 checks: 0028 schema/policies/
  grants/triggers/scoping pins, 0027+0026 byte-pins, read-only verification SQL,
  apply-instructions, cloud.js methods/exports/privacy columns, page module, app.js
  + index.html wiring, smoke packaging, backend-config pin, no service_role/
  WELLCOME).
- Smoke suites: **14/14 ALL PASS**, incl. new `qa/incidents-render-smoke.js`
  **23/23 PASS** (list render, in-place search without re-render, detail with
  linked reports + timeline, admin create/link/status/update forms driving the
  real delegated handlers, non-admin sees no admin tools, pending-0028 notice,
  signed-out notice).

## Not claimed

Applying 0028, running its verification, and the live two-account incident
journey (admin groups reports → citizens see linked incident + timeline +
notifications; citizen writes denied) remain **owner-run** — see
`docs/0028-APPLY-INSTRUCTIONS.md`. The agent executed no SQL and no live
session at any point.

## Post-release static review corrections (same v14.40.0 artifacts, re-zipped)

- **`src/cloud.js` `followIncident()`**: replaced `.upsert(..., {onConflict})`
  with a plain **INSERT** that treats unique-violation **23505** as success.
  Reason: 0028 grants `next_incident_follows` SELECT/INSERT/DELETE only (no
  UPDATE grant/policy), so an upsert's conflict-update path would fail 42501 on
  a repeated follow. No UPDATE privilege was added. `incidentPending()` now
  classifies only 42P01 / "does not exist" as pending-0028, so a real 42501 on a
  `next_incident*` table is preserved as an error instead of being misreported
  as "pending migration". All other incident writes were re-audited against the
  exact 0028 grants (create=INSERT with `status:'submitted'`+`created_by`,
  status change=UPDATE of `{status}` only, within the 7-column UPDATE grant,
  update=INSERT `kind:'update'`, link=INSERT, unlink/unfollow=DELETE).
- **`docs/0028-APPLY-INSTRUCTIONS.md`**: corrected three inaccuracies — the
  UPDATE policy does not pin `created_by` (column-level UPDATE privileges do),
  policy counts are incidents 3 / links 3 / updates 2 / follows 3, and exactly 3
  tables are published to Realtime (follows excluded).
- **New regression test** `qa/incidents-follow-grants-smoke.js` (22/22 PASS):
  first follow = INSERT, repeated follow = 23505-as-success with no UPDATE
  issued, other errors preserved, unfollow = DELETE, and every incident write
  asserted against the migration grants.
