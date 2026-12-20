-- ============================================================================
-- NEXT v15.0.0 — Health access requests + public learning lesson library.
-- Forward-only follow-up to 0028 (which the owner reports as applied).
-- *** PENDING USER APPLICATION — NOT YET APPLIED. ***
-- Run EXACTLY ONCE in the dedicated `next-nigeria` Supabase project only
-- (project ref uvzreyitzqmncfqdkzwy,
--  https://uvzreyitzqmncfqdkzwy.supabase.co).
-- NEVER run against WELLCOME, WELLCOME HYBRID or WELLCOME TRANS.
-- Do NOT rerun or edit applied migrations 0001–0028.
-- The agent never executes SQL; the owner applies this manually.
--
-- WHY THIS MIGRATION IS NECESSARY: Module F (health access) previously had only
-- pharmacy/medicine directory tables; there was no citizen health-access
-- REQUEST workflow with user-facing status/progress. Module G (learning) had
-- owner-scoped learning_records but no shared, admin-published lesson content
-- for discovery and navigation. Both need new tables. This migration creates
-- ONLY new objects and does NOT alter any 0001–0028 object.
--
-- Objects created:
--   * public.next_health_requests        — citizen health-access requests
--   * public.next_health_request_history  — append-only status trail
--   * public.next_learning_lessons         — admin-published public lessons
--
-- Security rules enforced by design:
--   * Health requests can contain SENSITIVE health information: read access is
--     OWNER or NEXT ADMIN ONLY (never all authenticated users, never anon).
--     The table is NOT published to Realtime. No DELETE policy/grant, so a
--     request and its history cannot be erased by an authenticated session.
--   * Citizens create requests pinned to status='submitted' with
--     requester_id = auth.uid(); citizens may only edit their own request while
--     it is still 'submitted' or move it to 'cancelled' (their UPDATE policy
--     requires the NEW status to be submitted/cancelled). Only NEXT admins can
--     advance the lifecycle (acknowledged > in_progress > resolved).
--   * Status changes are appended to next_health_request_history by a
--     security-definer trigger with the real auth.uid() (0004/0028 pattern);
--     the history table has no UPDATE and no DELETE policy/grant and no direct
--     INSERT policy for authenticated users (trigger-only, definer).
--   * Immutable columns (id, reference_code, requester_id, created_at,
--     updated_at) are protected by column-level UPDATE grants, exactly like
--     0028; the UPDATE RLS policy contains no self-referencing subquery (42P17).
--   * next_learning_lessons is public content: anon+authenticated read of
--     PUBLISHED lessons only; all writes are NEXT-admin only. Lesson bodies are
--     general educational content — never personal or health data.
--   * grants to authenticated (plus anon SELECT on published lessons) only;
--     RLS enabled+forced on all three tables; fixed search_path on definer
--     functions; guarded Realtime publication for the non-personal lesson table.
--
-- BEFORE RUNNING (read-only):
--   select table_name from information_schema.tables where table_schema='public'
--     and table_name in ('next_health_requests','next_health_request_history',
--                         'next_learning_lessons');   -- expect no rows
--
-- Verification after applying (read-only, ONE consolidated result table):
--   supabase/verification/0029_health_learning_verification.sql
-- Deployment order / rollback: docs/0029-DEPLOYMENT-PLAN.md
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Health access requests (SENSITIVE: owner + admin read only)
-- ----------------------------------------------------------------------------
create table if not exists public.next_health_requests (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique
    check (char_length(reference_code) between 3 and 40),
  requester_id uuid not null references auth.users(id) on delete cascade,
  service_category text not null check (service_category in (
    'Medicine access','Facility referral','Transport to care','Emergency escalation','Other')),
  facility_key text check (facility_key is null or char_length(facility_key) between 1 and 160),
  lga text not null check (char_length(lga) between 2 and 100),
  urgency text not null default 'routine' check (urgency in ('routine','urgent')),
  details text not null check (char_length(details) between 10 and 1000),
  status text not null default 'submitted'
    constraint next_health_requests_status_check check (status in (
      'submitted','acknowledged','in_progress','resolved','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.next_health_requests is
  'Citizen health-access requests. SENSITIVE: readable only by the requester or a NEXT administrator; never published to Realtime; not deletable by authenticated users. Status changes are recorded in next_health_request_history by a trigger. Nothing here is medical advice or an institutional commitment.';

create index if not exists next_health_requests_requester_idx on public.next_health_requests(requester_id, created_at desc);
create index if not exists next_health_requests_status_idx on public.next_health_requests(status, created_at desc);
create index if not exists next_health_requests_lga_idx on public.next_health_requests(lga);

-- ----------------------------------------------------------------------------
-- 2) Append-only health request history
-- ----------------------------------------------------------------------------
create table if not exists public.next_health_request_history (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.next_health_requests(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  old_status text not null,
  new_status text not null,
  note text not null default '' check (char_length(note) <= 1200),
  created_at timestamptz not null default now()
);

comment on table public.next_health_request_history is
  'Append-only status trail for health requests. Written only by the security-definer trigger; no UPDATE/DELETE policy or grant; no direct INSERT policy for authenticated users.';

create index if not exists next_health_request_history_request_idx on public.next_health_request_history(request_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3) Public learning lesson library (admin-published educational content)
-- ----------------------------------------------------------------------------
create table if not exists public.next_learning_lessons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (char_length(slug) between 3 and 80),
  title text not null check (char_length(title) between 4 and 160),
  category text not null check (category in (
    'Community reporting','Civic participation','Health access','Digital skills','Safety','Other')),
  summary text not null check (char_length(summary) between 10 and 400),
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),
  difficulty text not null default 'beginner' check (difficulty in ('beginner','intermediate','advanced')),
  is_published boolean not null default false,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.next_learning_lessons is
  'Admin-published general learning lessons (public when published). Educational content only — never personal, medical or credential data. All writes are NEXT-admin only.';

create index if not exists next_learning_lessons_published_idx
  on public.next_learning_lessons(category, is_published, created_at desc) where is_published = true;

-- ----------------------------------------------------------------------------
-- 4) RLS enabled and forced on all three tables
-- ----------------------------------------------------------------------------
alter table public.next_health_requests enable row level security;
alter table public.next_health_requests force row level security;
alter table public.next_health_request_history enable row level security;
alter table public.next_health_request_history force row level security;
alter table public.next_learning_lessons enable row level security;
alter table public.next_learning_lessons force row level security;

-- ----------------------------------------------------------------------------
-- 5) Policies — next_health_requests
-- ----------------------------------------------------------------------------
-- Read: ONLY the requester or a NEXT admin (sensitive health-related data).
drop policy if exists "Owner or admin read health requests" on public.next_health_requests;
create policy "Owner or admin read health requests" on public.next_health_requests
for select to authenticated using (requester_id = (select auth.uid()) or public.is_next_admin());

-- Create: own requests only, pinned to status='submitted'.
drop policy if exists "Users create own health requests" on public.next_health_requests;
create policy "Users create own health requests" on public.next_health_requests
for insert to authenticated with check (
  requester_id = (select auth.uid())
  and status = 'submitted'
);

-- Update: citizens may only edit their own request while it stays
-- 'submitted' (or cancel it); admins may update anything (status lifecycle).
-- No self-referencing subquery (42P17); immutable columns are protected by
-- the column-level UPDATE grants in section 8.
drop policy if exists "Owners edit own submitted health requests" on public.next_health_requests;
create policy "Owners edit own submitted health requests" on public.next_health_requests
for update to authenticated using (requester_id = (select auth.uid()))
with check (
  requester_id = (select auth.uid())
  and status in ('submitted','cancelled')
);
drop policy if exists "NEXT admins update health requests" on public.next_health_requests;
create policy "NEXT admins update health requests" on public.next_health_requests
for update to authenticated using (public.is_next_admin()) with check (public.is_next_admin());

-- Deliberately NO delete policy: requests and their history are permanent
-- for authenticated users.

-- ----------------------------------------------------------------------------
-- 6) Policies — next_health_request_history (read owner/admin; append-only)
-- ----------------------------------------------------------------------------
drop policy if exists "Owner or admin read health request history" on public.next_health_request_history;
create policy "Owner or admin read health request history" on public.next_health_request_history
for select to authenticated using (
  exists (select 1 from public.next_health_requests r
          where r.id = next_health_request_history.request_id
            and (r.requester_id = (select auth.uid()) or public.is_next_admin()))
);
-- No INSERT/UPDATE/DELETE policies: rows are written only by the definer
-- trigger below; no UPDATE/DELETE grant either (genuinely append-only).

-- ----------------------------------------------------------------------------
-- 7) Policies — next_learning_lessons (public read of published; admin writes)
-- ----------------------------------------------------------------------------
drop policy if exists "Anyone reads published lessons" on public.next_learning_lessons;
create policy "Anyone reads published lessons" on public.next_learning_lessons
for select to anon, authenticated using (is_published = true);
drop policy if exists "NEXT admins manage lessons" on public.next_learning_lessons;
create policy "NEXT admins manage lessons" on public.next_learning_lessons
for all to authenticated using (public.is_next_admin()) with check (public.is_next_admin());

-- ----------------------------------------------------------------------------
-- 8) Triggers + grants
-- ----------------------------------------------------------------------------
-- updated_at maintenance (security definer so column-level UPDATE grants
-- cannot block it; only assigns NEW fields).
create or replace function public.set_next_health_request_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists next_health_request_updated_at_trigger on public.next_health_requests;
create trigger next_health_request_updated_at_trigger
before update on public.next_health_requests
for each row execute function public.set_next_health_request_updated_at();
revoke all on function public.set_next_health_request_updated_at() from public;

-- Append status changes to the history with the real authenticated actor.
create or replace function public.next_record_health_request_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is distinct from new.status then
    insert into public.next_health_request_history (request_id, actor_id, old_status, new_status, note)
    values (new.id, auth.uid(), old.status, new.status, 'Status changed through the NEXT health access workflow');
  end if;
  return new;
end;
$$;
drop trigger if exists next_health_request_status_change_trigger on public.next_health_requests;
create trigger next_health_request_status_change_trigger
after update of status on public.next_health_requests
for each row execute function public.next_record_health_request_status_change();
revoke all on function public.next_record_health_request_status_change() from public;

-- updated_at for lessons (definer, NEW-only).
create or replace function public.set_next_learning_lesson_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists next_learning_lesson_updated_at_trigger on public.next_learning_lessons;
create trigger next_learning_lesson_updated_at_trigger
before update on public.next_learning_lessons
for each row execute function public.set_next_learning_lesson_updated_at();
revoke all on function public.set_next_learning_lesson_updated_at() from public;

-- Grants: health tables — authenticated only, nothing to anon, no DELETE.
revoke all on public.next_health_requests from anon, authenticated;
revoke update (id, reference_code, requester_id, created_at, updated_at)
  on public.next_health_requests from authenticated;
grant select, insert on public.next_health_requests to authenticated;
grant update (service_category, facility_key, lga, urgency, details, status)
  on public.next_health_requests to authenticated;
-- Column-level UPDATE grant: requester/admin policies above decide WHO may
-- update; the grant limits WHICH columns (immutable ones fail with 42501).

revoke all on public.next_health_request_history from anon, authenticated;
grant select on public.next_health_request_history to authenticated;
-- NOTE: no INSERT/UPDATE/DELETE grant on the history — the security-definer
-- trigger writes it as the table owner.

revoke all on public.next_learning_lessons from anon, authenticated;
grant select on public.next_learning_lessons to anon, authenticated;
grant insert, update, delete on public.next_learning_lessons to authenticated;
-- SELECT for anon is safe: the read policy exposes only is_published rows.

-- ----------------------------------------------------------------------------
-- 9) Realtime publication (guarded). Health request tables are deliberately
--    NOT published (sensitive personal data); only the public lesson table is.
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['next_learning_lessons'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
