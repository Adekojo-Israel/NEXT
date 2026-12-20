# Applying migration 0028 (`0028_next_incidents.sql`) — manual instructions

**Status: PENDING USER APPLICATION.** Not applied, not executed, not verified
live. The agent never runs SQL and never touches a live database. Until this
migration is applied, the Incidents page shows an honest "migration 0028
pending user application" notice and disables incident creation/grouping.

**Target project (only this one):** `next-nigeria` — project ref
`uvzreyitzqmncfqdkzwy`, `https://uvzreyitzqmncfqdkzwy.supabase.co`.
**Never** run in WELLCOME / WELLCOME HYBRID / WELLCOME TRANS.
**Do not rerun or edit applied migrations 0001–0027.**
0028 is forward-only: it creates four NEW tables (`next_incidents`,
`next_incident_reports`, `next_incident_updates`, `next_incident_follows`)
plus two new trigger functions. It does not alter `community_reports`,
`report_evidence`, `report_follows`, `public_incident_updates` or any
0001–0027 object.

## What 0028 does
- `next_incidents` — reviewed incidents with lifecycle
  `submitted → under_review → confirmed → in_progress → resolved`
  (`reopened` allowed), `created_by`, `resolved_at`, RLS forced.
  Only NEXT admins can create/update (RLS); inserts are pinned to
  `status='submitted'`; admin status changes are appended to the timeline
  by a security-definer trigger (`kind='status_change'`, real `auth.uid()`).
  There is deliberately **no DELETE policy/grant** on `next_incidents`, so an
  incident (and its cascaded timeline/links) cannot be erased by an
  authenticated session. The UPDATE RLS policy is admin-only with **no
  self-referencing subquery** (avoids 42P17 RLS recursion); immutable columns
  (`id`, `reference_code`, `created_by`, `created_at`, `updated_at`,
  `resolved_at`) are protected by **column-level UPDATE grants** —
  authenticated users get `UPDATE` only on
  `(title, description, category, state, lga, community, status)`, so
  `SET created_by = …` fails with 42501. `updated_at`/`resolved_at` are
  trigger-managed (the `updated_at` trigger is security-definer so it is never
  blocked by the column grants).
- `next_incident_reports` — non-destructive incident↔report links (unique pair).
  Read requires the linked report to be **visible to the reader**
  (general location / owner / admin — the 0001 rule), so private reports
  never leak through incidents. Write (link/unlink) is admin-only.
- `next_incident_updates` — **genuinely append-only** timeline; admin-only
  inserts pinned to `kind='update'`; **no UPDATE policy/grant and no DELETE
  policy/grant** — timeline entries can never be modified or erased through
  ordinary authenticated SQL.
- `next_incident_follows` — mirrors `report_follows` (0006): own rows only.
- Grants: `authenticated` only (nothing to `anon`); incidents get table-level
  SELECT/INSERT plus **column-level UPDATE on the 7 editable columns only**
  (no table-level UPDATE, no DELETE), updates get SELECT/INSERT only (no
  UPDATE, no DELETE), links and follows keep SELECT/INSERT/DELETE; RLS enabled **and forced**
  on all four; guarded Realtime publication for the three non-personal tables
  only — `next_incident_follows` is deliberately NOT published (it carries
  `user_id`; same precedent as `report_follows` in 0006, which is not
  published either). `created_by` is NOT pinned by the UPDATE policy (the
  policy is a plain admin-only check with no self-referencing subquery, to avoid
  42P17 RLS recursion) — instead the **column-level UPDATE grants** make
  `created_by` (and id, reference_code, created_at, updated_at, resolved_at)
  non-updatable, so `SET created_by = …` fails 42501. `resolved_at` is stamped
  only on a transition into `resolved` by the trigger.

## Steps
1. Dashboard → confirm project ref `uvzreyitzqmncfqdkzwy` → SQL Editor →
   New query.
2. Precheck (read-only, expect: no tables, no policies, dependencies present):
   ```sql
   select table_name from information_schema.tables where table_schema='public'
     and table_name in ('next_incidents','next_incident_reports','next_incident_updates','next_incident_follows');
   select policyname from pg_policies where schemaname='public' and tablename like 'next_incident%';
   select to_regclass('public.community_reports') as reports_table,
          to_regclass('public.profiles') as profiles_table;  -- expect non-null
   select proname from pg_proc where proname in ('set_next_incident_updated_at','next_record_incident_status_change');  -- expect none
   ```
3. New query → paste the **entire** `supabase/migrations/0028_...sql` → Run
   **once**. If it errors, do not re-run blindly — inspect with the prechecks.
4. New query → run `supabase/verification/0028_incidents_verification.sql`
   (read-only). All expectations are stated per query: 4 tables; RLS t/t on
   all; lifecycle check + default 'submitted'; policy counts — incidents 3
   (SELECT/INSERT/UPDATE, **no DELETE**), links 3 (SELECT/INSERT/DELETE),
   updates 2 (SELECT/INSERT, **no UPDATE and no DELETE**), follows 3
   (SELECT/INSERT/DELETE); semantics — link-read requires visible report, incident-insert pinned
   'submitted', update-insert pinned kind='update', incident-update admin;
   grants (no anon; no UPDATE grant on updates); effective
   table + column privilege matrix (has_column_privilege for the column-level
   UPDATE grants); both triggers + security definer; exactly 3 realtime
   entries; 0001–0027 regression checks; WELLCOME guard 0 rows.
5. Live behavioural check (manual, **one transaction, full ROLLBACK at the
   end**; each expected denial gets its own SAVEPOINT):
   ```sql
   begin;
   -- (a) as ADMIN: create an incident (client pins status='submitted')
   set local role authenticated;
   set local request.jwt.claims = '{"sub":"<admin-uid>","role":"authenticated"}';
   insert into public.next_incidents
     (reference_code, title, description, category, state, lga, community, status, created_by)
   values ('IN-TEST-0001','Test drainage incident','Drainage flooding reported by several residents near the market road in Ebute.','Drainage','Lagos','Ikorodu','Ebute','submitted', auth.uid())
   returning id, status;                                    -- expect: status = 'submitted'
   -- (b) link a GENERAL report (admin only):
   insert into public.next_incident_reports (incident_id, report_id, linked_by)
   values ((select id from public.next_incidents where reference_code='IN-TEST-0001'),
           (select id from public.community_reports where location_privacy='general' limit 1),
           auth.uid()) returning id;                       -- expect: 1 row
   -- duplicate link is rejected by the unique constraint:
   savepoint sp_dup;
   insert into public.next_incident_reports (incident_id, report_id, linked_by)
   values ((select id from public.next_incidents where reference_code='IN-TEST-0001'),
           (select id from public.community_reports where location_privacy='general' limit 1), auth.uid());
                                                          -- expect: ERROR 23505
   rollback to savepoint sp_dup;
   -- (c) admin posts an update (kind pinned 'update'):
   insert into public.next_incident_updates (incident_id, author_id, kind, body)
   values ((select id from public.next_incidents where reference_code='IN-TEST-0001'),
           auth.uid(), 'update', 'Site inspection scheduled with the LGA works desk.') returning id;  -- expect: 1 row
   -- (d) citizen CANNOT post an update (RLS denies):
   savepoint sp_citizen_upd;
   set local request.jwt.claims = '{"sub":"<citizen-uid>","role":"authenticated"}';
   insert into public.next_incident_updates (incident_id, author_id, kind, body)
   values ((select id from public.next_incidents where reference_code='IN-TEST-0001'), auth.uid(), 'update', 'fake citizen update');
                                                          -- expect: ERROR 42501
   rollback to savepoint sp_citizen_upd;
   -- (e-1) even an ADMIN cannot rewrite immutable columns (42501, column-level grants):
   savepoint sp_immutable;
   update public.next_incidents set created_by = auth.uid()
   where reference_code='IN-TEST-0001';                 -- expect: ERROR 42501
   rollback to savepoint sp_immutable;
   -- (e0) even an ADMIN cannot delete an incident or a timeline row (42501):
   savepoint sp_admin_del;
   delete from public.next_incident_updates
   where incident_id = (select id from public.next_incidents where reference_code='IN-TEST-0001');
                                                          -- expect: ERROR 42501
   rollback to savepoint sp_admin_del;
   savepoint sp_admin_del_inc;
   delete from public.next_incidents where reference_code='IN-TEST-0001';
                                                          -- expect: ERROR 42501
   rollback to savepoint sp_admin_del_inc;
   -- (e) admin changes status -> trigger appends status_change row:
   set local request.jwt.claims = '{"sub":"<admin-uid>","role":"authenticated"}';
   update public.next_incidents set status='confirmed'
   where reference_code='IN-TEST-0001';                    -- expect: 1 row updated
   select kind, body from public.next_incident_updates
   where incident_id=(select id from public.next_incidents where reference_code='IN-TEST-0001')
   order by created_at;                                      -- expect: status_change row 'submitted to confirmed by a NEXT administrator'
   -- (f) UPDATE on the timeline is impossible (no UPDATE grant/policy):
   savepoint sp_tl_upd;
   update public.next_incident_updates set body='rewritten';  -- expect: ERROR 42501
   rollback to savepoint sp_tl_upd;
   -- (g) citizen follows an incident (allowed, own row only):
   set local request.jwt.claims = '{"sub":"<citizen-uid>","role":"authenticated"}';
   insert into public.next_incident_follows (incident_id, user_id)
   values ((select id from public.next_incidents where reference_code='IN-TEST-0001'), auth.uid()) returning id;  -- expect: 1 row
   -- (h) citizen cannot create an incident:
   savepoint sp_citizen_inc;
   insert into public.next_incidents (reference_code,title,description,category,state,lga,community,status,created_by)
   values ('IN-FAKE-1','Fake','Citizen trying to create an incident directly.','Other','Lagos','Ikorodu','Ebute','confirmed', auth.uid());
                                                          -- expect: ERROR 42501 (admin-only + status pinned)
   rollback to savepoint sp_citizen_inc;
   -- (i) anon cannot read any of the four tables (run as anon in a savepoint):
   savepoint sp_anon;
   set local role anon;
   select count(*) from public.next_incidents;                -- expect: ERROR 42501
   rollback to savepoint sp_anon;
   rollback;
   ```
   Browser-side: the Incidents page lists incidents, the detail shows the
   lifecycle, linked reports and the append-only timeline; citizens can
   follow incidents; only admins see create/link/status/update forms.
6. Only after steps 4 and 5 pass may 0028 be marked **applied + verified** in
   CHANGELOG/QA-REPORT. Until then it stays PENDING.

## Application note
`src/incidents.js` renders the Incidents page using
`NEXTCloud.listIncidents / getIncident / listIncidentReports /
listIncidentUpdates / createIncident / linkReportToIncident /
unlinkReportFromIncident / setIncidentStatus / addIncidentUpdate /
followIncident / unfollowIncident / listFollowedIncidents /
listIncidentsForReport / subscribeIncidentChanges`. Reads never select
`created_by` / `linked_by` / `author_id` raw ids into the UI (they are used
only for permission checks / RLS); the timeline shows "recorded by the
database" for status_change rows. `listFollowedActivity` also surfaces followed
incidents in the existing notifications inbox (in-app activity only — no push,
SMS or email is claimed).
