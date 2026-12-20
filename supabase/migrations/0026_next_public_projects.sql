-- ============================================================================
-- NEXT v14.37.0 — Public project tracking (roadmap item "public project
-- tracking"). Forward-only follow-up to 0025.
-- *** PENDING USER APPLICATION — NOT YET APPLIED. ***
-- Run EXACTLY ONCE in the dedicated `next-nigeria` Supabase project only
-- (project ref uvzreyitzqmncfqdkzwy,
--  https://uvzreyitzqmncfqdkzwy.supabase.co).
-- NEVER run against WELLCOME, WELLCOME HYBRID or WELLCOME TRANS.
-- Do NOT rerun or edit applied migrations 0001–0025 (0022/0023/0024 verified,
-- 0025 applied once with core permission verification passed).
-- The agent never executes SQL; the owner applies this manually.
--
-- Creates:
--   public.next_public_projects  — community-registered public project entries
--   public.next_project_updates  — append-only progress timeline (citizen
--                                  updates + system-recorded status changes)
--
-- Product rules enforced by design:
--   * Project entries are COMMUNITY-REGISTERED records, not officially
--     verified government data. The UI labels them as such; nothing here
--     claims official endorsement.
--   * Project STATUS is an institutional-style field: only NEXT
--     administrators (public.is_next_admin()) may change it. Owners may edit
--     their own project's details and progress, but the owner UPDATE policy
--     pins `status` to its current value, so owners can never move the
--     lifecycle themselves.
--   * Updates are append-only: there is deliberately NO update policy and NO
--     update grant on next_project_updates. Status changes are recorded into
--     the timeline by a security-definer trigger with the real auth.uid().
--
-- BEFORE RUNNING (read-only; the dedicated NEXT database has NO application
-- migration-history table — inspect the schema directly):
--   select table_name from information_schema.tables where table_schema='public'
--     and table_name in ('next_public_projects','next_project_updates');  -- expect none
--   select policyname from pg_policies where schemaname='public'
--     and tablename in ('next_public_projects','next_project_updates');    -- expect none
--   confirm dependencies exist: public.profiles, public.is_next_admin().
-- Although statements use IF NOT EXISTS / OR REPLACE forms, this file is
-- intended for ONE-TIME application. Do NOT rerun it blindly — inspect first.
--
-- Verification after applying (read-only, assertion-style):
--   supabase/verification/0026_public_projects_verification.sql
-- plus the manual steps in docs/0026-APPLY-INSTRUCTIONS.md.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1) Public projects
-- ----------------------------------------------------------------------------
create table if not exists public.next_public_projects (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique
    check (char_length(reference_code) between 3 and 40),   -- client generates "PJ-..." like "NX-..." reports
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 4 and 160),
  description text not null check (char_length(description) between 20 and 5000),
  category text not null check (category in (
    'Roads','Water','Drainage','Electricity','Waste',
    'Health facility','Education','Public facility','Safety','Other')),
  state text not null check (char_length(state) between 2 and 100),
  lga text not null check (char_length(lga) between 2 and 100),
  community text not null check (char_length(community) between 2 and 120),
  status text not null default 'announced'
    constraint next_public_projects_status_check check (status in (
      'announced','in_progress','delayed','completed','suspended','cancelled')),
  progress_percent integer not null default 0
    check (progress_percent between 0 and 100),
  source_note text check (source_note is null or char_length(source_note) between 4 and 500),
  is_anonymous boolean not null default false,   -- presentation only; owner_id is always stored
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.next_public_projects is
  'Community-registered public project entries for public project tracking. NOT officially verified government data. Status is institutional-style: only NEXT administrators may change it (RLS); owners may edit details/progress only.';
comment on column public.next_public_projects.status is
  'Lifecycle: announced > in_progress / delayed > completed (or suspended / cancelled). Only NEXT admins can change status; owner updates are pinned to the current status by RLS.';
comment on column public.next_public_projects.is_anonymous is
  'Presentation choice only. owner_id remains stored for moderation and accountability (same rule as next_community_posts / next_community_proposals).';

create index if not exists next_public_projects_owner_idx on public.next_public_projects(owner_id);
create index if not exists next_public_projects_status_created_idx on public.next_public_projects(status, created_at desc);
create index if not exists next_public_projects_area_idx on public.next_public_projects(state, lga, community);
create index if not exists next_public_projects_created_idx on public.next_public_projects(created_at desc);

-- ----------------------------------------------------------------------------
-- 2) Project updates — append-only timeline
-- ----------------------------------------------------------------------------
create table if not exists public.next_project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.next_public_projects(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'update'
    check (kind in ('update','status_change')),   -- 'status_change' rows are written only by the trigger
  body text not null check (char_length(body) between 10 and 2000),
  created_at timestamptz not null default now()
);

comment on table public.next_project_updates is
  'Append-only progress timeline for public projects. kind=update rows are citizen progress notes; kind=status_change rows are recorded by the security-definer trigger when an admin changes a project status. No UPDATE policy/grant exists.';

create index if not exists next_project_updates_project_created_idx on public.next_project_updates(project_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3) RLS enabled and forced
-- ----------------------------------------------------------------------------
alter table public.next_public_projects enable row level security;
alter table public.next_public_projects force row level security;
alter table public.next_project_updates enable row level security;
alter table public.next_project_updates force row level security;

-- ----------------------------------------------------------------------------
-- 4) Policies — projects
-- ----------------------------------------------------------------------------

-- Read: active profiles see all (non-private) project entries.
drop policy if exists "Active users read public projects" on public.next_public_projects;
create policy "Active users read public projects" on public.next_public_projects
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
);

-- Create: active users register their own project, always starting at
-- 'announced' — nobody can self-assign a decided status.
drop policy if exists "Active users register own projects" on public.next_public_projects;
create policy "Active users register own projects" on public.next_public_projects
for insert to authenticated with check (
  owner_id = (select auth.uid())
  and status = 'announced'
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
);

-- Update (owner): owners may edit their own project's details and progress,
-- but the WITH CHECK pins `status` to its current value (self-referencing
-- subquery reads the pre-update row), so owners can NEVER change status.
drop policy if exists "Owners edit own project details" on public.next_public_projects;
create policy "Owners edit own project details" on public.next_public_projects
for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and status = (select p.status from public.next_public_projects p where p.id = next_public_projects.id)
  );

-- Update (admin): only NEXT administrators can change status or edit any
-- project. This is the ONLY path that moves the lifecycle forward.
drop policy if exists "NEXT admins update projects" on public.next_public_projects;
create policy "NEXT admins update projects" on public.next_public_projects
for update to authenticated
  using (public.is_next_admin())
  with check (public.is_next_admin());

-- Delete: owners may delete their own projects; admins any.
drop policy if exists "Owners delete own projects" on public.next_public_projects;
create policy "Owners delete own projects" on public.next_public_projects
for delete to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "NEXT admins delete projects" on public.next_public_projects;
create policy "NEXT admins delete projects" on public.next_public_projects
for delete to authenticated using (public.is_next_admin());

-- ----------------------------------------------------------------------------
-- 5) Policies — project updates (append-only)
-- ----------------------------------------------------------------------------

-- Read: active profiles read the timeline of any project.
drop policy if exists "Active users read project updates" on public.next_project_updates;
create policy "Active users read project updates" on public.next_project_updates
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (select 1 from public.next_public_projects pr where pr.id = next_project_updates.project_id)
);

-- Create: own progress note on an existing project, as an active user.
-- kind is pinned to 'update' so clients cannot forge status_change rows —
-- those are written only by the security-definer trigger.
drop policy if exists "Active users add project updates" on public.next_project_updates;
create policy "Active users add project updates" on public.next_project_updates
for insert to authenticated with check (
  author_id = (select auth.uid())
  and kind = 'update'
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (select 1 from public.next_public_projects pr where pr.id = next_project_updates.project_id)
);

-- Delete: author or admin. There is deliberately NO update policy.
drop policy if exists "Authors or admins delete project updates" on public.next_project_updates;
create policy "Authors or admins delete project updates" on public.next_project_updates
for delete to authenticated using (author_id = (select auth.uid()) or public.is_next_admin());

-- ----------------------------------------------------------------------------
-- 6) Triggers
-- ----------------------------------------------------------------------------

-- updated_at maintenance (pattern from migration 0013/0022).
create or replace function public.set_next_project_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists next_project_updated_at_trigger on public.next_public_projects;
create trigger next_project_updated_at_trigger
before update on public.next_public_projects
for each row execute function public.set_next_project_updated_at();
revoke all on function public.set_next_project_updated_at() from public;

-- Status changes are appended to the timeline by the database, with the real
-- authenticated actor (security definer + fixed search_path, 0004/0022 pattern).
create or replace function public.next_record_project_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is distinct from new.status then
    insert into public.next_project_updates (project_id, author_id, kind, body)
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

drop trigger if exists next_project_status_change_trigger on public.next_public_projects;
create trigger next_project_status_change_trigger
after update of status on public.next_public_projects
for each row execute function public.next_record_project_status_change();
revoke all on function public.next_record_project_status_change() from public;

-- ----------------------------------------------------------------------------
-- 7) Least-privilege grants
-- ----------------------------------------------------------------------------
revoke all on public.next_public_projects from anon, authenticated;
grant select, insert, update, delete on public.next_public_projects to authenticated;
-- NOTE: the table-level UPDATE grant is required so NEXT admins (authenticated)
-- can change `status`; owners are pinned to the current status by the RLS
-- WITH CHECK above.

revoke all on public.next_project_updates from anon, authenticated;
grant select, insert, delete on public.next_project_updates to authenticated;
-- NOTE: no UPDATE grant on next_project_updates — the timeline is append-only;
-- status_change rows are written only by the security-definer trigger.

-- ----------------------------------------------------------------------------
-- 8) Realtime publication (guarded, pattern from migrations 0008/0009/0022)
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['next_public_projects','next_project_updates'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
