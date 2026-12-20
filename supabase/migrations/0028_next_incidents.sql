-- ============================================================================
-- NEXT v14.40.0 — Community incidents: grouping related reports, lifecycle
-- and citizen progress tracking (Community Reporting & Incident Resolution).
-- Forward-only follow-up to 0027.
-- *** PENDING USER APPLICATION — NOT YET APPLIED. ***
-- Run EXACTLY ONCE in the dedicated `next-nigeria` Supabase project only
-- (project ref uvzreyitzqmncfqdkzwy,
--  https://uvzreyitzqmncfqdkzwy.supabase.co).
-- NEVER run against WELLCOME, WELLCOME HYBRID or WELLCOME TRANS.
-- Do NOT rerun or edit applied migrations 0001–0027.
-- The agent never executes SQL; the owner applies this manually.
--
-- WHY THIS MIGRATION IS NECESSARY: the existing prototype stores human-reviewed
-- report associations only in the browser (state.incidentLinks) and its own
-- docs state "no official incident is created and no cloud records are
-- changed". Persistent, RLS-protected incident grouping, an auditable
-- incident lifecycle and citizen incident-following cannot be built safely on
-- localStorage, so new tables are required. It creates ONLY new objects:
--   * public.next_incidents          — one row per reviewed incident
--   * public.next_incident_reports   — non-destructive links incident <-> report
--                                      (every original report + evidence kept)
--   * public.next_incident_updates   — append-only incident timeline
--   * public.next_incident_follows   — citizen follow preferences
-- It does NOT alter community_reports, report_evidence, report_follows,
-- public_incident_updates or any 0001–0027 object.
--
-- Product/security rules enforced by design:
--   * Grouping is a REVIEWED, administrative action: only NEXT admins
--     (public.is_next_admin()) create incidents, link/unlink reports and
--     change incident status. Citizens never merge or alter reports.
--   * Linking never deletes or modifies reports; next_incident_reports rows
--     are pure associations. Link visibility additionally requires the linked
--     report to be visible to the reader (same rule as community_reports:
--     general location, or owner, or admin) so private reports never leak
--     through an incident.
--   * Incident status lifecycle: submitted > under_review > confirmed >
--     in_progress > resolved (reopened allowed from resolved). Only admins
--     change it; status changes are appended to the timeline by a
--     security-definer trigger with the real auth.uid() (0004/0026 pattern).
--   * next_incident_updates is GENUINELY append-only: no UPDATE policy/grant
--     AND no DELETE policy/grant — admin inserts are pinned to kind='update'
--     so status_change rows can only come from the trigger. Once written, a
--     timeline entry can never be erased through ordinary authenticated SQL.
--     Updates are labelled as administrator-published (verified) updates,
--     distinct from citizen submissions.
--   * next_incidents itself is non-deletable for authenticated users (no
--     DELETE policy/grant): deleting an incident would cascade-delete its
--     whole timeline (next_incident_updates/next_incident_reports have
--     on delete cascade FKs), so the audit trail cannot be wiped by an
--     authenticated admin session. Admins keep INSERT + UPDATE only.
--   * Immutable incident columns (id, reference_code, created_by, created_at,
--     updated_at, resolved_at) are protected by COLUMN-LEVEL UPDATE
--     privileges: authenticated users get UPDATE only on
--     (title, description, category, state, lga, community, status). The
--     UPDATE RLS policy therefore contains NO self-referencing subquery
--     (which can trigger 42P17 infinite-recursion in RLS); attribution
--     integrity is enforced by the column grants, and updated_at/resolved_at
--     are managed exclusively by the trigger.
--   * next_incident_follows mirrors report_follows (0006): own rows only.
--   * grants to `authenticated` only; nothing to `anon`; RLS enabled+forced.
--
-- BEFORE RUNNING (read-only; no application migration-history table exists —
-- inspect the schema directly):
--   select table_name from information_schema.tables where table_schema='public'
--     and table_name in ('next_incidents','next_incident_reports',
--                         'next_incident_updates','next_incident_follows');  -- expect none
--   confirm dependencies exist: public.community_reports, public.profiles,
--     public.is_next_admin().
-- Although statements use IF NOT EXISTS / OR REPLACE forms, this file is
-- intended for ONE-TIME application. Do NOT rerun it blindly — inspect first.
--
-- Verification after applying (read-only, assertion-style):
--   supabase/verification/0028_incidents_verification.sql
-- plus the manual steps in docs/0028-APPLY-INSTRUCTIONS.md.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1) Incidents
-- ----------------------------------------------------------------------------
create table if not exists public.next_incidents (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique
    check (char_length(reference_code) between 3 and 40),   -- client generates "IN-..."
  title text not null check (char_length(title) between 4 and 160),
  description text not null check (char_length(description) between 20 and 5000),
  category text not null check (category in (
    'Roads','Water','Drainage','Waste','Electricity','Health facility',
    'Education','Public facility','Safety','Other')),
  state text not null check (char_length(state) between 2 and 100),
  lga text not null check (char_length(lga) between 2 and 100),
  community text not null check (char_length(community) between 2 and 120),
  status text not null default 'submitted'
    constraint next_incidents_status_check check (status in (
      'submitted','under_review','confirmed','in_progress','resolved','reopened')),
  created_by uuid not null references auth.users(id) on delete cascade,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.next_incidents is
  'Reviewed community incidents that group related reports (non-destructive links in next_incident_reports). Created and status-changed only by NEXT administrators (RLS). NOT deletable by authenticated users (no DELETE policy/grant) so the incident timeline cannot be cascade-erased. Not an official government record; no institutional action is implied unless separately verified.';
comment on column public.next_incidents.status is
  'Lifecycle: submitted > under_review > confirmed > in_progress > resolved (reopened possible from resolved). Only NEXT admins may change status; the change is appended to next_incident_updates by a trigger.';

create index if not exists next_incidents_status_created_idx on public.next_incidents(status, created_at desc);
create index if not exists next_incidents_area_idx on public.next_incidents(state, lga, community);
create index if not exists next_incidents_created_idx on public.next_incidents(created_at desc);

-- ----------------------------------------------------------------------------
-- 2) Incident <-> report links (non-destructive; reports are never merged)
-- ----------------------------------------------------------------------------
create table if not exists public.next_incident_reports (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.next_incidents(id) on delete cascade,
  report_id uuid not null references public.community_reports(id) on delete cascade,
  linked_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint next_incident_reports_unique unique (incident_id, report_id)
);

comment on table public.next_incident_reports is
  'Associations between an incident and the original citizen reports that describe it. Linking never deletes, merges or edits a report; every report and its evidence stays intact. Read access additionally requires the linked report to be visible to the reader (general location, owner, or NEXT admin).';

create index if not exists next_incident_reports_incident_idx on public.next_incident_reports(incident_id, created_at desc);
create index if not exists next_incident_reports_report_idx on public.next_incident_reports(report_id);

-- ----------------------------------------------------------------------------
-- 3) Incident updates — append-only timeline
-- ----------------------------------------------------------------------------
create table if not exists public.next_incident_updates (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.next_incidents(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'update'
    check (kind in ('update','status_change')),   -- 'status_change' rows are written only by the trigger
  body text not null check (char_length(body) between 5 and 2000),
  created_at timestamptz not null default now()
);

comment on table public.next_incident_updates is
  'Genuinely append-only incident timeline: no UPDATE policy/grant and no DELETE policy/grant. kind=update rows are administrator-published verified updates (insert pinned kind=update + admin); kind=status_change rows are recorded only by the security-definer trigger when an admin changes the incident status.';

create index if not exists next_incident_updates_incident_created_idx on public.next_incident_updates(incident_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 4) Incident follows (mirrors report_follows, 0006)
-- ----------------------------------------------------------------------------
create table if not exists public.next_incident_follows (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.next_incidents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint next_incident_follows_unique unique (incident_id, user_id)
);

create index if not exists next_incident_follows_user_created_idx on public.next_incident_follows(user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 5) RLS enabled and forced on all four tables
-- ----------------------------------------------------------------------------
alter table public.next_incidents enable row level security;
alter table public.next_incidents force row level security;
alter table public.next_incident_reports enable row level security;
alter table public.next_incident_reports force row level security;
alter table public.next_incident_updates enable row level security;
alter table public.next_incident_updates force row level security;
alter table public.next_incident_follows enable row level security;
alter table public.next_incident_follows force row level security;

-- ----------------------------------------------------------------------------
-- 6) Policies — next_incidents
-- ----------------------------------------------------------------------------

-- Read: active profiles see all incidents (incidents are general-area
-- aggregations; private-location reports never surface through links).
drop policy if exists "Active users read incidents" on public.next_incidents;
create policy "Active users read incidents" on public.next_incidents
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
);

-- Write: ONLY NEXT administrators create incidents and change their
-- lifecycle. Citizens can never self-create or self-advance an incident.
drop policy if exists "NEXT admins create incidents" on public.next_incidents;
create policy "NEXT admins create incidents" on public.next_incidents
for insert to authenticated with check (
  public.is_next_admin()
  and created_by = (select auth.uid())
  and status = 'submitted'          -- clients never send a decided status
);
drop policy if exists "NEXT admins update incidents" on public.next_incidents;
-- Admin-only UPDATE. Deliberately NO self-referencing subquery here: a policy
-- that selects from the same table it guards can recurse in RLS (42P17).
-- Immutable columns (id, reference_code, created_by, created_at, updated_at,
-- resolved_at) are instead protected by the column-level UPDATE grants in
-- section 11, so an admin statement that tries to SET them fails with 42501.
-- The timeline trigger separately records the real auth.uid() of every
-- status change.
create policy "NEXT admins update incidents" on public.next_incidents
for update to authenticated using (public.is_next_admin()) with check (public.is_next_admin());
-- Deliberately NO delete policy on next_incidents: deleting an incident would
-- cascade-delete its timeline and links (on delete cascade FKs). The incident
-- record and its audit trail are permanent for authenticated users.

-- ----------------------------------------------------------------------------
-- 7) Policies — next_incident_reports (grouping requires admin review)
-- ----------------------------------------------------------------------------

-- Read: active users, but only links whose report is visible to them
-- (same visibility rule as community_reports in 0001: general location,
-- or the report owner, or a NEXT admin) — private reports never leak.
drop policy if exists "Active users read visible incident links" on public.next_incident_reports;
create policy "Active users read visible incident links" on public.next_incident_reports
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.community_reports r
    where r.id = next_incident_reports.report_id
      and (r.location_privacy = 'general' or r.owner_id = (select auth.uid()) or public.is_next_admin())
  )
);

-- Write: only NEXT admins link/unlink reports to an incident (reviewed
-- grouping). The report must exist; linking never modifies the report.
drop policy if exists "NEXT admins link reports to incidents" on public.next_incident_reports;
create policy "NEXT admins link reports to incidents" on public.next_incident_reports
for insert to authenticated with check (
  public.is_next_admin()
  and linked_by = (select auth.uid())
  and exists (select 1 from public.community_reports r where r.id = next_incident_reports.report_id)
  and exists (select 1 from public.next_incidents i where i.id = next_incident_reports.incident_id)
);
drop policy if exists "NEXT admins unlink reports from incidents" on public.next_incident_reports;
create policy "NEXT admins unlink reports from incidents" on public.next_incident_reports
for delete to authenticated using (public.is_next_admin());

-- ----------------------------------------------------------------------------
-- 8) Policies — next_incident_updates (append-only; admin-published updates)
-- ----------------------------------------------------------------------------

drop policy if exists "Active users read incident updates" on public.next_incident_updates;
create policy "Active users read incident updates" on public.next_incident_updates
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (select 1 from public.next_incidents i where i.id = next_incident_updates.incident_id)
);

-- Admin-only inserts, pinned to kind='update' (status_change rows come only
-- from the trigger below), so citizens cannot post "verified" updates.
drop policy if exists "NEXT admins add incident updates" on public.next_incident_updates;
create policy "NEXT admins add incident updates" on public.next_incident_updates
for insert to authenticated with check (
  public.is_next_admin()
  and author_id = (select auth.uid())
  and kind = 'update'
  and exists (select 1 from public.next_incidents i where i.id = next_incident_updates.incident_id)
);

-- There is deliberately NO update policy AND NO delete policy: the timeline is
-- genuinely append-only. Even its author or an admin cannot erase an entry
-- through ordinary authenticated SQL.

-- ----------------------------------------------------------------------------
-- 9) Policies — next_incident_follows (mirrors 0006 report_follows)
-- ----------------------------------------------------------------------------
drop policy if exists "NEXT users read own incident follows" on public.next_incident_follows;
create policy "NEXT users read own incident follows" on public.next_incident_follows
for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "NEXT users follow incidents" on public.next_incident_follows;
create policy "NEXT users follow incidents" on public.next_incident_follows
for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.next_incidents i where i.id = next_incident_follows.incident_id)
);
drop policy if exists "NEXT users unfollow incidents" on public.next_incident_follows;
create policy "NEXT users unfollow incidents" on public.next_incident_follows
for delete to authenticated using (user_id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- 10) Triggers (0004/0026 pattern: security definer + fixed search_path)
-- ----------------------------------------------------------------------------
-- Security definer on purpose: with column-level UPDATE grants below, a plain
-- trigger could be blocked from stamping updated_at/resolved_at. This function
-- only assigns NEW fields (no table access), so definer is safe, and it
-- guarantees the trigger-managed columns always work.
create or replace function public.set_next_incident_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.status = 'resolved' and old.status is distinct from new.status then
    new.resolved_at := now();   -- only a transition into 'resolved' stamps it
  elsif new.status <> 'resolved' and old.status = 'resolved' then
    new.resolved_at := null;   -- reopened (or otherwise unresolved) clears resolved_at
  end if;
  return new;
end;
$$;

drop trigger if exists next_incident_updated_at_trigger on public.next_incidents;
create trigger next_incident_updated_at_trigger
before update on public.next_incidents
for each row execute function public.set_next_incident_updated_at();
revoke all on function public.set_next_incident_updated_at() from public;

-- Status changes are appended to the timeline by the database, with the real
-- authenticated actor — clients can never forge status_change rows.
create or replace function public.next_record_incident_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is distinct from new.status then
    insert into public.next_incident_updates (incident_id, author_id, kind, body)
    values (
      new.id,
      auth.uid(),
      'status_change',
      'Status changed from ' || old.status || ' to ' || new.status || ' by a NEXT administrator'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists next_incident_status_change_trigger on public.next_incidents;
create trigger next_incident_status_change_trigger
after update of status on public.next_incidents
for each row execute function public.next_record_incident_status_change();
revoke all on function public.next_record_incident_status_change() from public;

-- ----------------------------------------------------------------------------
-- 11) Least-privilege grants (nothing to anon; no UPDATE on the timelines)
-- ----------------------------------------------------------------------------
revoke all on public.next_incidents from anon, authenticated;
-- Protective revoke (idempotent on rerun): no UPDATE on the immutable columns.
revoke update (id, reference_code, created_by, created_at, updated_at, resolved_at)
  on public.next_incidents from authenticated;
grant select, insert on public.next_incidents to authenticated;
-- COLUMN-LEVEL UPDATE grant: authenticated users (i.e. NEXT admins, per the
-- RLS policy above) may update ONLY the content and lifecycle columns.
-- id, reference_code, created_by, created_at, updated_at and resolved_at are
-- NOT updatable — an UPDATE statement that SETs any of them fails with 42501.
-- updated_at/resolved_at are managed exclusively by the trigger above.
grant update (title, description, category, state, lga, community, status)
  on public.next_incidents to authenticated;
-- Deliberately NO table-level UPDATE or DELETE grant on next_incidents:
-- incidents (and therefore their cascaded timelines) cannot be deleted or
-- arbitrarily rewritten by authenticated users.

revoke all on public.next_incident_reports from anon, authenticated;
grant select, insert, delete on public.next_incident_reports to authenticated;

revoke all on public.next_incident_updates from anon, authenticated;
grant select, insert on public.next_incident_updates to authenticated;
-- NOTE: no UPDATE grant and no DELETE grant — the timeline is genuinely
-- append-only; entries cannot be modified or erased via authenticated SQL.

revoke all on public.next_incident_follows from anon, authenticated;
grant select, insert, delete on public.next_incident_follows to authenticated;

-- ----------------------------------------------------------------------------
-- 12) Realtime publication (guarded, pattern from 0008/0009/0022/0026/0027)
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    -- next_incident_follows is deliberately NOT published (it carries user_id;
    -- same precedent as report_follows in 0006, which is not published either).
    foreach t in array array['next_incidents','next_incident_reports','next_incident_updates'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
