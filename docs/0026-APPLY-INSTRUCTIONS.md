# Applying migration 0026 (`0026_next_public_projects.sql`) — manual instructions

**Status: APPLIED — SECURITY VERIFICATION PASSED.** The owner executed
migration 0026 exactly once in the dedicated project; Supabase returned
"Success. No rows returned", and the policy-level security verification passed
(see "Post-application record" below). Do **not** rerun, modify, or reapply
0026. The agent never runs SQL and never touches a live database.

**Target project (only this one):** `next-nigeria` — project ref
`uvzreyitzqmncfqdkzwy`, `https://uvzreyitzqmncfqdkzwy.supabase.co`.
**Never** run in WELLCOME / WELLCOME HYBRID / WELLCOME TRANS.
**Do not rerun or edit applied migrations 0001–0025** (0022/0023/0024 verified or
applied once; 0025 applied once with core permission verification passed).
0026 is forward-only: it creates two new tables and touches nothing existing.

## What 0026 does
- Creates `public.next_public_projects` (community-registered public project
  entries: reference `PJ-…`, title, description, category, state/LGA/community,
  `status` lifecycle, `progress_percent`, optional `source_note`, `is_anonymous`)
  and `public.next_project_updates` (append-only timeline; `kind` = `update`
  citizen notes or `status_change` rows written by a security-definer trigger).
- RLS **enabled and forced** on both; least-privilege grants to `authenticated`
  only (nothing to `anon`; **no UPDATE grant on `next_project_updates`**).
- Owner UPDATE policy pins `status` to its current value — **only NEXT
  admins (`public.is_next_admin()`) can change a project's status**. Inserts
  are pinned to `status = 'announced'`; client update inserts are pinned to
  `kind = 'update'`.
- Guarded Realtime publication for both tables.

It does **not** alter any existing table, policy, grant, bucket or migration.

## Steps
1. Dashboard → confirm project ref `uvzreyitzqmncfqdkzwy` → SQL Editor →
   New query.
2. Precheck (read-only, expect: neither table exists yet, no policies on them):
   ```sql
   select table_name from information_schema.tables where table_schema='public'
     and table_name in ('next_public_projects','next_project_updates');
   select policyname from pg_policies where schemaname='public'
     and tablename in ('next_public_projects','next_project_updates');
   select exists(select 1 from information_schema.routines
     where routine_schema='public' and routine_name='is_next_admin') as is_next_admin_exists;
   ```
3. ~~New query → paste the **entire** `supabase/migrations/0026_...sql` → Run
   **once**.~~ **DONE — applied once by the owner (Supabase: "Success. No rows
   returned"). Do NOT run again.**
4. New query → run `supabase/verification/0026_public_projects_verification.sql`
   (read-only). All expectations are stated per query: both tables present with
   RLS t/t; exact policy set (updates have NO update policy; owner update pins
   status; admin policy uses `is_next_admin()`); grants (no anon grants, no
   UPDATE grant on updates); both triggers; realtime entries; effective
   `has_table_privilege` matrix (incl. `authenticated` UPDATE on updates =
   false); 0025 comment hardening still in place; WELLCOME guard 0 rows.
5. Live behavioural check (manual, **one transaction, full ROLLBACK at the
   end**; a statement error such as 42501 aborts the transaction until
   ROLLBACK TO SAVEPOINT, so each expected denial gets its own savepoint):
   ```sql
   begin;
   set local role authenticated;
   set local request.jwt.claims = '{"sub":"<active-user-uid>","role":"authenticated"}';
   -- (a) register a project — always starts 'announced':
   insert into public.next_public_projects
     (reference_code, owner_id, title, description, category, state, lga, community, status, progress_percent)
   values ('PJ-TEST-0001', auth.uid(), 'Test borehole project', 'Community-registered test entry for the 0026 live check.', 'Water', 'Lagos', 'Ikorodu', 'Ebute', 'announced', 10)
   returning id;                                   -- expect: 1 row inserted
   -- (b) owner tries to self-assign a decided status — must be denied:
   savepoint sp_status;
   update public.next_public_projects set status='completed'
     where reference_code='PJ-TEST-0001';          -- expect: 0 rows updated (RLS with-check pins status)
   rollback to savepoint sp_status;
   -- (c) owner edits details/progress — allowed:
   update public.next_public_projects set title='Test borehole project (renamed)', progress_percent=25
     where reference_code='PJ-TEST-0001';          -- expect: UPDATE 1
   -- (d) forged status_change timeline row — must be denied:
   savepoint sp_kind;
   insert into public.next_project_updates (project_id, author_id, kind, body)
   values ((select id from public.next_public_projects where reference_code='PJ-TEST-0001'),
           auth.uid(), 'status_change', 'forged status change entry');
                                               -- expect: ERROR 42501 / RLS violation
   rollback to savepoint sp_kind;
   -- (e) normal progress note — allowed:
   insert into public.next_project_updates (project_id, author_id, kind, body)
   values ((select id from public.next_public_projects where reference_code='PJ-TEST-0001'),
           auth.uid(), 'update', 'Borehole drilling reached 25 percent this week.')
   returning id;                                   -- expect: 1 row inserted
   -- (f) UPDATE on the timeline is impossible (no update grant/policy):
   savepoint sp_upd;
   update public.next_project_updates set body='rewritten'
     where kind='update';                          -- expect: ERROR 42501 (no UPDATE privilege)
   rollback to savepoint sp_upd;
   rollback;
   ```
   As a NEXT admin (separate rolled-back transaction), changing status to
   `in_progress` must succeed and must append a `status_change` row to
   `next_project_updates` (verify with a SELECT before the ROLLBACK).
6. Only after steps 4 and 5 pass may 0026 be marked **applied + verified** in
   CHANGELOG/QA-REPORT. Until then it stays PENDING.

## Application note
The Public projects page (`src/project-tracking.js`, nav item "Public
projects") reads/writes only through `NEXTCloud` methods that target these two
tables. Owner edits never send `status`; admin status changes go through
`NEXTCloud.setProjectStatus` (RLS: admin-only). Project entries are labelled
"community-registered — not officially verified" in the UI.

## Post-application record (owner execution evidence — 2026-12-15)

- **Application:** migration 0026 was executed **once** by the owner in the
  SQL Editor of the dedicated project `uvzreyitzqmncfqdkzwy`. Supabase
  returned: **"Success. No rows returned"**.
- **Security verification (owner-confirmed, read-only policy inspection) — PASSED:**
  - Owner UPDATE policy restricts owners to their own projects
    (`owner_id = auth.uid()`).
  - Owner UPDATE policy preserves the existing status using a database
    comparison against the existing row
    (`status = (select p.status from public.next_public_projects p where p.id = …)`).
  - NEXT admin UPDATE policy uses `public.is_next_admin()`.
  - Project INSERT policy pins initial status to `announced`.
  - Timeline INSERT policy pins client submissions to `kind = 'update'`.
  - The timeline table (`next_project_updates`) has **no UPDATE policy**.
- **Assertion note (v14.38.0):** one verification assertion in
  `0026_public_projects_verification.sql` §2 was too strict about SQL
  expression *formatting* (line breaks in the stored `with_check`). The policy
  itself was inspected and confirmed correct — the assertion was relaxed to
  normalize whitespace (`regexp_replace(expr, '\s+', ' ', 'g')`) and compare
  semantics. The correct policy was NOT changed to satisfy the faulty assertion.
- **Still owner-run (not claimed by the agent):** the step-5 savepoint-safe
  rolled-back live behavioural matrix below, and any two-account browser
  journey on the Public projects page.
