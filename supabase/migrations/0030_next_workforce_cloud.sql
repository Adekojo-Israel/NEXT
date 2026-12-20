-- ============================================================================
-- NEXT v16.2.2 — Workforce cloud persistence (genuine multi-user recruitment).
-- v16.2.2 corrections to the v16.2.1 file (0030 still PENDING, so corrected in place) — CONCURRENCY HARDENING:
--   * one global lock order PROJECT row -> APPLICATION row -> OFFER row, taken by wf__transition,
--     wf_make_offer, wf_respond_to_offer, wf_apply, wf_set_project_status and wf_update_project,
--     so no lock-order inversion (deadlock) is possible;
--   * application status writes are conditional on the expected previous status (where ... and status = v_from);
--   * offer decisions lock the live offer row and can be recorded exactly once (conditional update on status='sent');
--   * project closure (wf_set_project_status) and application submission (wf_apply) serialise on the SAME
--     project row lock, so a project can never accept an application after closure has committed;
--   * offer acceptance enforces the openings limit under the project row lock: active engagements
--     ('onboarding' + 'in progress') must be < openings, otherwise the acceptance is rejected consistently
--     (offer + application both -> 'expired', no engagement, worker notified); 'completed'/'cancelled'
--     engagements RELEASE their opening; reducing openings never silently cancels existing engagements.
-- v16.2.1 corrections to the v16.2.0 file: offer lifecycle transitions (owner shortlisted/interview->offer,
-- worker offer->accepted/declined), private milestone visibility (owner/engaged worker/admin only),
-- project closure preserving accepted work + withdrawing outstanding offers, per-project advisory lock
-- against concurrent duplicate/over-opening applications, project_reference snapshot on applications.
-- Forward-only migration. File number 0030 (see "Migration numbering" below).
-- *** PENDING OWNER APPLICATION — NOT YET APPLIED. ***
-- Run EXACTLY ONCE in the dedicated NEXT Supabase project only
-- (project ref uvzreyitzqmncfqdkzwy,
--  https://uvzreyitzqmncfqdkzwy.supabase.co).
-- NEVER run against WELLCOME, WELLCOME HYBRID or WELLCOME TRANS.
-- Do NOT rerun or edit applied migrations (0001–0029 prefixes; see numbering).
-- The agent never executes SQL; the owner applies this manually in the SQL Editor.
--
-- Migration numbering resolution (v16.2.0 inspection):
--   supabase/migrations/ contains 30 FILES, but the highest numeric prefix
--   is 0029 (there are two files prefixed 0010 and two prefixed 0014, and no
--   0012). No file prefixed 0030 exists. Therefore the next forward-only
--   migration number is 0030. Inspecting the LIVE migration history
--   (supabase_migrations.schema_migrations) is BLOCKED this session: no
--   authorised owner credentials are available to the agent. The owner should
--   confirm with: select version from supabase_migrations.schema_migrations
--   order by version desc limit 5;  -- expect max <= 0029 before applying.
--
-- Creates (all public., RLS enabled AND forced, writes only via audited
-- SECURITY DEFINER functions with a fixed empty search_path):
--   next_wf_profiles            — one professional profile per auth user
--   next_wf_projects            — owner-published work listings
--   next_wf_applications        — worker applications (history preserved)
--   next_wf_application_history — APPEND-ONLY status history
--   next_wf_offers              — offers on applications
--   next_wf_engagements         — accepted engagements (onboarding→completed)
--   next_wf_milestones          — project milestones
--   next_wf_milestone_history   — APPEND-ONLY milestone history
--   next_wf_reports             — trust & safety reports (reporter never public)
--   next_wf_notifications       — in-app notifications (0018 pattern)
--   views: next_wf_public_profiles, next_wf_report_summary (safe columns only)
--
-- Product rules enforced by design:
--   * Internal uuid ids stay internal; clients use reference_code (8-char,
--     generated SERVER-SIDE with crypto randomness) — a reference is an
--     identifier only, NEVER an authorisation mechanism (every read is still
--     filtered by RLS).
--   * Published projects are discoverable by other authenticated users;
--     drafts are owner-only. Workers see only their own applications; owners
--     see applications for their own projects only.
--   * Recruitment decisions (status changes, offers) are validated
--     SERVER-SIDE against the transition map; workers cannot manipulate them.
--   * Histories are append-only: no UPDATE/DELETE policy and no grant.
--   * Duplicate applications are prevented by a PARTIAL UNIQUE index covering
--     only ACTIVE statuses; reapplication after a terminal status inserts a
--     NEW row, so previous history is never overwritten.
--   * Offers can be accepted/declined only by the intended worker.
--   * Milestone acknowledgement is restricted to the project owner.
--   * No client can ever set verification = 'verified' (no code path exists).
--   * Compensation is text only; NEXT never processes payments.
--   * No service_role key exists in the frontend; anon key only, as today.
--
-- Verification after applying (read-only):
--   supabase/verification/0030_workforce_cloud_verification.sql
-- Rollback (owner-only, destructive to NEW objects only — never run without
-- approval): docs/0030-ROLLBACK-INSTRUCTIONS.md
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1) Tables
-- ----------------------------------------------------------------------------

-- 1.1 Worker/owner professional profile (one row per user)
create table if not exists public.next_wf_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) between 1 and 80),
  headline text check (headline is null or char_length(headline) <= 120),
  bio text check (bio is null or char_length(bio) <= 1000),
  availability text check (availability is null or char_length(availability) <= 60),
  locations text[] not null default '{}',
  arrangements text[] not null default '{}',
  employment_types text[] not null default '{}',
  categories text[] not null default '{}',
  skills jsonb not null default '[]'::jsonb,        -- [{name, level, evidence}]
  experience jsonb not null default '[]'::jsonb,    -- [{title, detail, evidence, at}]
  owner_kind text check (owner_kind is null or owner_kind in ('individual','organisation')),
  owner_name text check (owner_name is null or char_length(owner_name) <= 120),
  registration_note text check (registration_note is null or char_length(registration_note) <= 300),
  -- 'verified' is IMPOSSIBLE from any client path: the only values a client
  -- can ever produce are 'unverified' (default) and 'pending' (request).
  verification text not null default 'unverified'
    check (verification in ('unverified','pending','rejected','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.next_wf_profiles is
  'One professional profile per NEXT account. RLS: owner-only full access; other authenticated users read ONLY the safe columns via view next_wf_public_profiles. verification can never be set to verified by a client.';

-- 1.2 Projects (work listings) owned by a user
create table if not exists public.next_wf_projects (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique
    check (char_length(reference_code) between 3 and 40),
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_kind text not null default 'individual' check (owner_kind in ('individual','organisation')),
  owner_name text not null check (char_length(owner_name) between 2 and 120),
  title text not null check (char_length(title) between 4 and 160),
  problem text check (problem is null or char_length(problem) <= 600),
  description text not null check (char_length(description) between 10 and 5000),
  responsibilities text check (responsibilities is null or char_length(responsibilities) <= 1500),
  category text not null check (char_length(category) between 2 and 80),
  location text check (location is null or char_length(location) <= 120),
  arrangement text check (arrangement is null or arrangement in ('Onsite','Remote','Hybrid')),
  employment_type text not null check (char_length(employment_type) between 2 and 80),
  paid boolean not null default true,
  comp_amount text check (comp_amount is null or char_length(comp_amount) <= 20),
  comp_currency text check (comp_currency is null or char_length(comp_currency) <= 8),
  comp_arrangement text check (comp_arrangement is null or char_length(comp_arrangement) <= 200),
  openings int not null default 1 check (openings between 1 and 500),
  skills_required text[] not null default '{}',
  qualifications text[] not null default '{}',
  start_date date, end_date date, deadline date,
  status text not null default 'draft' check (status in ('draft','published','paused','closed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.next_wf_projects is
  'Workforce projects owned by a NEXT account. Only published rows are discoverable by other authenticated users; drafts are owner-only. Status changes only via wf_set_project_status (server-side transition validation). Compensation is descriptive text only — NEXT never processes payments.';

-- 1.3 Applications. NOTE: no unique(project_id, worker_id) — see the partial
-- unique index below, which is the reapplication-safe design.
create table if not exists public.next_wf_applications (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique
    check (char_length(reference_code) between 3 and 40),
  project_id uuid not null references public.next_wf_projects(id) on delete cascade,
  project_reference text not null check (char_length(project_reference) between 3 and 40),  -- v16.2.1: public ref snapshot; the uuid stays internal
  worker_id uuid not null references auth.users(id) on delete cascade,
  note text check (note is null or char_length(note) <= 800),
  skills_snapshot text[] not null default '{}',
  status text not null default 'submitted' check (status in (
    'submitted','received','under review','shortlisted','interview/assessment',
    'offer','accepted','declined','rejected','withdrawn','onboarding','in progress',
    'completed','cancelled','expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.next_wf_applications is
  'Worker applications. One row per application EVENT: reapplication inserts a NEW row (history is never overwritten). A partial unique index below blocks a second ACTIVE application for the same (project, worker).';

-- Reapplication-safe duplicate prevention: at most ONE row per (project, worker)
-- while its status is active. Terminal rows (rejected/declined/withdrawn/
-- cancelled/expired) do NOT block a fresh application — a new row preserves
-- the old one. 'completed' is deliberately NOT in the active list and NOT in
-- the re-apply list (enforced in wf_apply), so finished work cannot be re-applied.
create unique index if not exists next_wf_applications_active_unique
  on public.next_wf_applications (project_id, worker_id)
  where status in ('submitted','received','under review','shortlisted',
                  'interview/assessment','offer','accepted','onboarding','in progress');

-- 1.4 Application history — APPEND-ONLY
create table if not exists public.next_wf_application_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.next_wf_applications(id) on delete cascade,
  status text not null,
  note text check (note is null or char_length(note) <= 400),
  actor text not null check (actor in ('owner','worker','system')),
  created_at timestamptz not null default now()
);
comment on table public.next_wf_application_history is
  'Append-only application status history. NO update/delete policy and NO grant — rows are written only by SECURITY DEFINER functions.';

-- 1.5 Offers (one live row per application at a time)
create table if not exists public.next_wf_offers (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.next_wf_applications(id) on delete cascade,
  terms text not null check (char_length(terms) between 4 and 2000),
  comp_amount text check (comp_amount is null or char_length(comp_amount) <= 20),
  comp_currency text check (comp_currency is null or char_length(comp_currency) <= 8),
  comp_arrangement text check (comp_arrangement is null or char_length(comp_arrangement) <= 200),
  status text not null default 'sent' check (status in ('sent','accepted','declined','withdrawn','expired')),  -- v16.2.2: 'expired' = acceptance rejected because all openings are filled
  created_by uuid not null references auth.users(id) on delete cascade,
  decided_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
comment on table public.next_wf_offers is
  'Offers on applications. Only the project owner creates/withdraws; only the intended worker accepts/declines (wf_respond_to_offer).';
create unique index if not exists next_wf_offers_one_live_per_app
  on public.next_wf_offers (application_id) where status = 'sent';

-- 1.6 Engagements (accepted offer → onboarding → in progress → completed)
create table if not exists public.next_wf_engagements (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.next_wf_applications(id) on delete cascade,
  project_id uuid not null references public.next_wf_projects(id) on delete cascade,
  worker_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'onboarding'
    check (status in ('onboarding','in progress','completed','cancelled')),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.next_wf_engagements is
  'Active engagements created when an offer is accepted. One per application.';

-- 1.7 Milestones
create table if not exists public.next_wf_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.next_wf_projects(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 160),
  status text not null default 'todo'
    check (status in ('todo','in progress','done','acknowledged')),
  due date,
  evidence_note text check (evidence_note is null or char_length(evidence_note) <= 600),
  created_by uuid not null references auth.users(id) on delete cascade,
  acknowledged_by uuid references auth.users(id) on delete set null,
  acknowledged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 1.8 Milestone history — APPEND-ONLY
create table if not exists public.next_wf_milestone_history (
  id uuid primary key default gen_random_uuid(),
  milestone_id uuid not null references public.next_wf_milestones(id) on delete cascade,
  status text not null,
  actor text not null check (actor in ('owner','worker','system')),
  note text check (note is null or char_length(note) <= 400),
  created_at timestamptz not null default now()
);

-- 1.9 Trust & safety reports. reporter_id is NEVER exposed publicly:
-- no anon access, no non-admin cross-read, and the only shared view
-- (next_wf_report_summary) aggregates without any identity column.
create table if not exists public.next_wf_reports (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique
    check (char_length(reference_code) between 3 and 40),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('listing','worker','profile')),
  target_ref text not null check (char_length(target_ref) between 2 and 40),
  reason text not null check (char_length(reason) between 4 and 300),
  details text check (details is null or char_length(details) <= 800),
  status text not null default 'open'
    check (status in ('open','under review','resolved','dismissed')),
  created_at timestamptz not null default now()
);
comment on table public.next_wf_reports is
  'Trust & safety reports about listings/workers/profiles. Reporter sees own reports; only NEXT admins (public.is_next_admin()) see all or change status. Reporter identity is never exposed to other users or anon.';

-- 1.10 In-app notifications (pattern of migration 0018 next_provider_notifications)
create table if not exists public.next_wf_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('workforce','safety','system')),
  title text not null check (char_length(title) between 2 and 160),
  body text not null default '' check (char_length(body) <= 1000),
  reference_code text check (reference_code is null or char_length(reference_code) between 3 and 40),
  link text check (link is null or char_length(link) <= 120),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.next_wf_notifications is
  'In-app workforce notifications (0018 pattern). Rows are written ONLY by SECURITY DEFINER transition functions for the counterparty; recipients read and mark read (wf_mark_notification_read). No email/SMS/push is sent.';

-- ----------------------------------------------------------------------------
-- 2) Indexes
-- ----------------------------------------------------------------------------
create index if not exists next_wf_projects_owner_idx on public.next_wf_projects(owner_id);
create index if not exists next_wf_projects_status_created_idx on public.next_wf_projects(status, created_at desc);
create index if not exists next_wf_applications_project_idx on public.next_wf_applications(project_id, created_at desc);
create index if not exists next_wf_applications_worker_idx on public.next_wf_applications(worker_id, created_at desc);
create index if not exists next_wf_app_history_app_idx on public.next_wf_application_history(application_id, created_at);
create index if not exists next_wf_offers_app_idx on public.next_wf_offers(application_id);
create index if not exists next_wf_engagements_project_idx on public.next_wf_engagements(project_id);
create index if not exists next_wf_engagements_worker_idx on public.next_wf_engagements(worker_id);
create index if not exists next_wf_milestones_project_idx on public.next_wf_milestones(project_id);
create index if not exists next_wf_milestone_history_mid_idx on public.next_wf_milestone_history(milestone_id, created_at);
create index if not exists next_wf_reports_reporter_idx on public.next_wf_reports(reporter_id, created_at desc);
create index if not exists next_wf_notifications_recipient_idx on public.next_wf_notifications(recipient_user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3) RLS enabled AND forced on every table
-- ----------------------------------------------------------------------------
alter table public.next_wf_profiles enable row level security;
alter table public.next_wf_profiles force row level security;
alter table public.next_wf_projects enable row level security;
alter table public.next_wf_projects force row level security;
alter table public.next_wf_applications enable row level security;
alter table public.next_wf_applications force row level security;
alter table public.next_wf_application_history enable row level security;
alter table public.next_wf_application_history force row level security;
alter table public.next_wf_offers enable row level security;
alter table public.next_wf_offers force row level security;
alter table public.next_wf_engagements enable row level security;
alter table public.next_wf_engagements force row level security;
alter table public.next_wf_milestones enable row level security;
alter table public.next_wf_milestones force row level security;
alter table public.next_wf_milestone_history enable row level security;
alter table public.next_wf_milestone_history force row level security;
alter table public.next_wf_reports enable row level security;
alter table public.next_wf_reports force row level security;
alter table public.next_wf_notifications enable row level security;
alter table public.next_wf_notifications force row level security;

-- ----------------------------------------------------------------------------
-- 4) Read policies (SELECT only — there are deliberately NO write policies;
--    every write goes through the audited SECURITY DEFINER functions below)
-- ----------------------------------------------------------------------------

-- profiles: owner full read of own row
create policy "Users read own wf profile"
  on public.next_wf_profiles for select to authenticated
  using (user_id = (select auth.uid()));

-- projects: published discoverable by any active user; drafts owner-only
create policy "Published projects discoverable; drafts owner-only"
  on public.next_wf_projects for select to authenticated
  using (
    exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role_status = 'active')
    and (status = 'published' or owner_id = (select auth.uid()))
  );

-- applications: worker sees own; project owner sees applications on own projects
create policy "Workers see own applications; owners see applications on own projects"
  on public.next_wf_applications for select to authenticated
  using (
    worker_id = (select auth.uid())
    or exists (select 1 from public.next_wf_projects p
               where p.id = next_wf_applications.project_id and p.owner_id = (select auth.uid()))
  );

create policy "Application history visible to worker and project owner"
  on public.next_wf_application_history for select to authenticated
  using (
    exists (select 1 from public.next_wf_applications a
            where a.id = next_wf_application_history.application_id
              and (a.worker_id = (select auth.uid())
                   or exists (select 1 from public.next_wf_projects p
                              where p.id = a.project_id and p.owner_id = (select auth.uid()))))
  );

create policy "Offers visible to worker and project owner"
  on public.next_wf_offers for select to authenticated
  using (
    exists (select 1 from public.next_wf_applications a
            where a.id = next_wf_offers.application_id
              and (a.worker_id = (select auth.uid())
                   or exists (select 1 from public.next_wf_projects p
                              where p.id = a.project_id and p.owner_id = (select auth.uid()))))
  );

create policy "Engagements visible to worker and project owner"
  on public.next_wf_engagements for select to authenticated
  using (
    worker_id = (select auth.uid())
    or exists (select 1 from public.next_wf_projects p
               where p.id = next_wf_engagements.project_id and p.owner_id = (select auth.uid()))
  );

-- v16.2.1: milestone records and worker evidence are PRIVATE. Visible only to:
--   * the project owner,
--   * the worker attached to an authorised engagement for that project,
--   * NEXT administrators.
-- Unrelated authenticated users (even on a published project) CANNOT read them.
create policy "Milestones visible to owner, engaged worker or admin only"
  on public.next_wf_milestones for select to authenticated
  using (
    exists (select 1 from public.next_wf_projects p
            where p.id = next_wf_milestones.project_id and p.owner_id = (select auth.uid()))
    or exists (select 1 from public.next_wf_engagements e
               where e.project_id = next_wf_milestones.project_id and e.worker_id = (select auth.uid()))
    or public.is_next_admin()
  );

create policy "Milestone history visible to owner, engaged worker or admin only"
  on public.next_wf_milestone_history for select to authenticated
  using (
    exists (select 1 from public.next_wf_milestones m
            where m.id = next_wf_milestone_history.milestone_id
              and (
                exists (select 1 from public.next_wf_projects p
                        where p.id = m.project_id and p.owner_id = (select auth.uid()))
                or exists (select 1 from public.next_wf_engagements e
                           where e.project_id = m.project_id and e.worker_id = (select auth.uid()))
                or public.is_next_admin()
              ))
  );

-- reports: reporter sees own; admins see all. Nobody else. No anon anything.
create policy "Reporters read own reports; admins read all"
  on public.next_wf_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_next_admin());

create policy "Recipients read own notifications"
  on public.next_wf_notifications for select to authenticated
  using (recipient_user_id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- 5) updated_at triggers (0013/0026 pattern)
-- ----------------------------------------------------------------------------
create or replace function public.wf_set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.wf_set_updated_at() from public;

do $$
declare t text;
begin
  foreach t in array array['next_wf_profiles','next_wf_projects','next_wf_applications','next_wf_milestones']
  loop
    execute format('drop trigger if exists wf_updated_at_trigger on public.%I', t);
    execute format('create trigger wf_updated_at_trigger before update on public.%I for each row execute function public.wf_set_updated_at()', t);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 6) SECURITY DEFINER helpers — fixed EMPTY search_path, everything qualified,
--    identity validated inside, least-privilege grants.
-- ----------------------------------------------------------------------------

-- 6.1 internal: server-side 8-char crypto reference (same 31-symbol alphabet as
-- the frontend NEXTRefs; rejection sampling keeps %31 exactly uniform).
create or replace function public.wf_gen_ref()
returns text language plpgsql set search_path = '' as $$
declare
  b bytea; s text := ''; i int; v int; tries int := 0;
begin
  loop
    tries := tries + 1;
    if tries > 24 then
      raise exception 'could not allocate a unique reference' using errcode = '23505';
    end if;
    b := extensions.gen_random_bytes(8);
    s := '';
    for i in 0..7 loop
      v := get_byte(b, i);
      if v >= 248 then s := ''; exit; end if;   -- reject biased bytes
      s := s || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (v % 31) + 1, 1);
    end loop;
    if length(s) = 8 then return s; end if;
  end loop;
end $$;
revoke all on function public.wf_gen_ref() from public;

-- 6.2 internal: caller must be authenticated with an active profile
create or replace function public.wf_assert_active_user()
returns uuid language plpgsql set search_path = '' as $$
declare u uuid;
begin
  u := auth.uid();
  if u is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = u and p.role_status = 'active') then
    raise exception 'account is not active' using errcode = '42501';
  end if;
  return u;
end $$;
revoke all on function public.wf_assert_active_user() from public;

-- 6.3 internal: insert an in-app notification (definer-only write path)
create or replace function public.wf_notify(
  p_recipient uuid, p_kind text, p_title text, p_body text, p_reference text, p_link text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.next_wf_notifications
    (recipient_user_id, kind, title, body, reference_code, link)
  values (p_recipient, p_kind, left(p_title, 160), left(coalesce(p_body, ''), 1000),
          p_reference, left(coalesce(p_link, ''), 120));
end $$;
revoke all on function public.wf_notify(uuid, text, text, text, text, text) from public;

-- 6.4 internal: append-only history write
create or replace function public.wf_append_history(
  p_app uuid, p_status text, p_actor text, p_note text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.next_wf_application_history (application_id, status, actor, note)
  values (p_app, p_status, p_actor, left(coalesce(p_note, ''), 400));
end $$;
revoke all on function public.wf_append_history(uuid, text, text, text) from public;

-- 6.5 internal: the single transition engine. Validates actor + transition
-- map SERVER-SIDE, applies side effects, appends history, notifies counterparty.
create or replace function public.wf__transition(
  p_app_id uuid, p_new text, p_actor text, p_note text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  app record; proj record; v_from text; v_proj_id uuid;
  owner_ok boolean; worker_ok boolean;
  -- v16.2.2: 'system' actor is allowed ONLY for offer->expired (position filled). wf__transition
  -- is revoked from every role, so no client can ever invoke it directly with actor='system'.
  system_map text[][] := array[ ['offer','expired'] ];
  owner_map text[][] := array[
    ['submitted','received'],['submitted','under review'],['submitted','rejected'],['submitted','cancelled'],['submitted','expired'],
    ['received','under review'],['received','rejected'],['received','cancelled'],['received','expired'],
    ['under review','shortlisted'],['under review','interview/assessment'],['under review','rejected'],['under review','cancelled'],['under review','expired'],
    ['shortlisted','interview/assessment'],['shortlisted','offer'],['shortlisted','rejected'],['shortlisted','cancelled'],['shortlisted','expired'],
    ['interview/assessment','offer'],['interview/assessment','rejected'],['interview/assessment','cancelled'],['interview/assessment','expired'],
    ['offer','rejected'],['offer','cancelled'],['offer','expired'],
    ['accepted','cancelled'],['onboarding','cancelled'],['in progress','cancelled']
  ];
  worker_map text[][] := array[
    ['submitted','withdrawn'],['received','withdrawn'],['under review','withdrawn'],
    ['shortlisted','withdrawn'],['interview/assessment','withdrawn'],
    ['offer','accepted'],['offer','declined'],          -- v16.2.1: only the intended worker answers; exactly once (app leaves 'offer')
    ['accepted','in progress'],['onboarding','in progress'],['in progress','completed']
  ];
  pair text[]; allowed boolean := false; live_offer record;
begin
  -- v16.2.2 GLOBAL LOCK ORDER: 1) PROJECT row, 2) APPLICATION row, 3) OFFER row (offers are locked
  -- by the callers wf_make_offer / wf_respond_to_offer). Every application-touching function takes
  -- these locks in exactly this order, so no deadlock is possible. FOR UPDATE in READ COMMITTED
  -- re-reads the latest committed row version after waiting, so v_from is always current.
  select a.project_id into v_proj_id from public.next_wf_applications a where a.id = p_app_id;
  if not found then raise exception 'application not found' using errcode = 'P0002'; end if;
  select * into proj from public.next_wf_projects p where p.id = v_proj_id for update;    -- 1) PROJECT lock
  select * into app from public.next_wf_applications a where a.id = p_app_id for update;   -- 2) APPLICATION lock
  v_from := app.status;

  if p_actor = 'owner' then
    if proj.owner_id <> auth.uid() then
      raise exception 'only the project owner can make recruitment decisions' using errcode = '42501';
    end if;
    foreach pair slice 1 in array owner_map loop
      if pair[1] = v_from and pair[2] = p_new then allowed := true; end if;
    end loop;
  elsif p_actor = 'worker' then
    if app.worker_id <> auth.uid() then
      raise exception 'only the applicant can perform this action' using errcode = '42501';
    end if;
    foreach pair slice 1 in array worker_map loop
      if pair[1] = v_from and pair[2] = p_new then allowed := true; end if;
    end loop;
  elsif p_actor = 'system' then
    -- only reachable from inside SECURITY DEFINER callers (the function is revoked from all roles)
    foreach pair slice 1 in array system_map loop
      if pair[1] = v_from and pair[2] = p_new then allowed := true; end if;
    end loop;
  else
    raise exception 'unknown actor' using errcode = '42501';
  end if;

  if not allowed then
    raise exception 'illegal application status transition: % -> %', v_from, p_new
      using errcode = '42501';
  end if;

  -- v16.2.2: conditional on the expected previous status (defence in depth on top of the row
  -- lock). Under the lock this can only fail if the row changed between our locked read and
  -- the write, which cannot happen in one transaction — but the guard makes the invariant
  -- explicit and keeps concurrent callers from ever double-processing a transition.
  update public.next_wf_applications
     set status = p_new, updated_at = now()
   where id = p_app_id and status = v_from;
  if not found then
    raise exception 'application status changed concurrently: % -> %', v_from, p_new using errcode = '42501';
  end if;

  -- exactly one history row per transition: the application row lock serialises concurrent
  -- transitions, and a second caller fails the transition map above (status already moved).
  perform public.wf_append_history(p_app_id, p_new, p_actor, p_note);

  -- side effects ------------------------------------------------------------
  if v_from = 'offer' and p_new not in ('accepted','declined') then
    update public.next_wf_offers set status = 'withdrawn'
     where application_id = p_app_id and status = 'sent';
  end if;
  if p_new = 'accepted' then
    -- exactly one engagement per application, ever: unique(application_id) + on-conflict no-op,
    -- executed under the application row lock, so concurrent acceptances cannot duplicate it.
    insert into public.next_wf_engagements (application_id, project_id, worker_id, status)
    values (p_app_id, app.project_id, app.worker_id, 'onboarding')
    on conflict (application_id) do nothing;
  end if;
  -- 'declined' (and any other non-accepted target) never creates an engagement: no branch above fires.
  if p_new = 'in progress' then
    update public.next_wf_engagements
       set status = 'in progress', started_at = coalesce(started_at, now())
     where application_id = p_app_id;
  end if;
  if p_new in ('completed','cancelled') then
    update public.next_wf_engagements
       set status = p_new, completed_at = case when p_new = 'completed' then now() else completed_at end
     where application_id = p_app_id;
  end if;
  if p_new = 'completed' then
    -- demonstrated-project evidence, appended server-side to the worker profile
    update public.next_wf_profiles
       set experience = experience || jsonb_build_array(jsonb_build_object(
             'kind', 'project', 'title', proj.title, 'reference', app.reference_code,
             'detail', 'Completed project work on NEXT Workforce',
             'evidence', 'demonstrated-project', 'at', now()::text))
     where user_id = app.worker_id;
  end if;

  -- notify the counterparty (in-app only; no email/SMS/push)
  if p_actor = 'owner' then
    perform public.wf_notify(app.worker_id, 'workforce',
      'Application ' || p_new,
      proj.title || ' · application ref ' || app.reference_code || ' → ' || p_new || '.',
      app.reference_code, '#workforce');
  else
    perform public.wf_notify(proj.owner_id, 'workforce',
      'Application ' || p_new,
      'Application ref ' || app.reference_code || ' on "' || proj.title || '" → ' || p_new || '.',
      app.reference_code, '#workforce');
  end if;
end $$;
revoke all on function public.wf__transition(uuid, text, text, text) from public;

-- ----------------------------------------------------------------------------
-- 7) Public RPC functions (granted to authenticated; each validates identity)
-- ----------------------------------------------------------------------------

-- 7.1 create a project (always starts as draft; reference generated server-side)
create or replace function public.wf_create_project(
  p_title text, p_category text, p_description text,
  p_owner_kind text, p_owner_name text,
  p_location text default null, p_arrangement text default 'Onsite',
  p_employment_type text default 'Contract work', p_paid boolean default true,
  p_comp_amount text default null, p_comp_currency text default 'NGN', p_comp_arrangement text default null,
  p_openings int default 1, p_deadline date default null,
  p_start_date date default null, p_end_date date default null,
  p_problem text default null, p_responsibilities text default null,
  p_skills_required text[] default '{}', p_qualifications text[] default '{}'
) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid; ref text; tries int := 0;
begin
  u := public.wf_assert_active_user();
  loop
    tries := tries + 1;
    if tries > 12 then raise exception 'could not allocate reference' using errcode = '23505'; end if;
    ref := public.wf_gen_ref();
    begin
      insert into public.next_wf_projects (
        reference_code, owner_id, owner_kind, owner_name, title, problem, description,
        responsibilities, category, location, arrangement, employment_type, paid,
        comp_amount, comp_currency, comp_arrangement, openings, deadline,
        start_date, end_date, skills_required, qualifications, status)
      values (
        ref, u, coalesce(nullif(p_owner_kind, ''), 'individual'),
        nullif(p_owner_name, ''), left(p_title, 160), p_problem, p_description,
        p_responsibilities, p_category, p_location, p_arrangement, p_employment_type, p_paid,
        p_comp_amount, p_comp_currency, p_comp_arrangement,
        greatest(1, least(500, coalesce(p_openings, 1))), p_deadline, p_start_date, p_end_date,
        coalesce(p_skills_required, '{}'), coalesce(p_qualifications, '{}'), 'draft');
      return ref;
    exception when unique_violation then null;  -- 23505 retry with a fresh ref
    end;
  end loop;
end $$;
revoke all on function public.wf_create_project(text,text,text,text,text,text,text,text,boolean,text,text,text,int,date,date,date,text,text,text[],text[]) from public;
grant execute on function public.wf_create_project(text,text,text,text,text,text,text,text,boolean,text,text,text,int,date,date,date,text,text,text[],text[]) to authenticated;

-- 7.2 update project details (owner only; status is NOT changeable here)
create or replace function public.wf_update_project(
  p_ref text, p_title text, p_category text, p_description text,
  p_location text default null, p_arrangement text default null,
  p_employment_type text default null, p_paid boolean default null,
  p_comp_amount text default null, p_comp_currency text default null, p_comp_arrangement text default null,
  p_openings int default null, p_deadline date default null,
  p_start_date date default null, p_end_date date default null,
  p_problem text default null, p_responsibilities text default null,
  p_skills_required text[] default null, p_qualifications text[] default null
) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid; p record;
begin
  u := public.wf_assert_active_user();
  select * into p from public.next_wf_projects where reference_code = upper(p_ref) for update;  -- v16.2.2: project row lock
  if not found then raise exception 'project not found' using errcode = 'P0002'; end if;
  if p.owner_id <> u then raise exception 'only the owner can edit this project' using errcode = '42501'; end if;
  -- v16.2.2: reducing p_openings NEVER silently cancels existing engagements — active
  -- engagements keep running to completion; the lower limit only blocks NEW applications
  -- (wf_apply) and NEW offer acceptances (wf_respond_to_offer).
  update public.next_wf_projects set
    title = coalesce(nullif(p_title,''), title),
    category = coalesce(nullif(p_category,''), category),
    description = coalesce(nullif(p_description,''), description),
    location = p_location, arrangement = coalesce(p_arrangement, arrangement),
    employment_type = coalesce(p_employment_type, employment_type),
    paid = coalesce(p_paid, paid),
    comp_amount = p_comp_amount, comp_currency = coalesce(p_comp_currency, comp_currency),
    comp_arrangement = p_comp_arrangement,
    openings = coalesce(greatest(1, least(500, p_openings)), openings),
    deadline = p_deadline, start_date = p_start_date, end_date = p_end_date,
    problem = p_problem, responsibilities = p_responsibilities,
    skills_required = coalesce(p_skills_required, skills_required),
    qualifications = coalesce(p_qualifications, qualifications),
    updated_at = now()
  where id = p.id;
  return true;
end $$;
revoke all on function public.wf_update_project(text,text,text,text,text,text,text,boolean,text,text,text,int,date,date,date,text,text,text[],text[]) from public;
grant execute on function public.wf_update_project(text,text,text,text,text,text,text,boolean,text,text,text,int,date,date,date,text,text,text[],text[]) to authenticated;

-- 7.3 project status transitions (owner only, validated server-side)
create or replace function public.wf_set_project_status(p_ref text, p_new text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  u uuid; p record; ok boolean := false;
  allowed text[][] := array[
    ['draft','published'],['published','paused'],['paused','published'],
    ['published','closed'],['paused','closed'],
    ['draft','cancelled'],['published','cancelled'],['paused','cancelled']
  ];
  pair text[]; a record;
begin
  u := public.wf_assert_active_user();
  -- v16.2.2: lock the PROJECT row FIRST — the very same lock wf_apply takes — so closure and
  -- application submission serialise. If closure commits first, a concurrent wf_apply re-reads
  -- status='closed' under the lock and is rejected; if apply commits first, closure cancels the
  -- new (pre-acceptance) application too. Either way: no application is ever accepted after
  -- closure has committed, and no deadlock is possible (single lock order).
  select * into p from public.next_wf_projects where reference_code = upper(p_ref) for update;
  if not found then raise exception 'project not found' using errcode = 'P0002'; end if;
  if p.owner_id <> u then raise exception 'only the owner can change project status' using errcode = '42501'; end if;
  foreach pair slice 1 in array allowed loop
    if pair[1] = p.status and pair[2] = p_new then ok := true; end if;
  end loop;
  if not ok then
    raise exception 'illegal project status transition: % -> %', p.status, p_new using errcode = '42501';
  end if;
  update public.next_wf_projects set status = p_new, updated_at = now() where id = p.id;
  if p_new in ('closed','cancelled') then
    -- v16.2.1 closure semantics: closing recruitment stops NEW applications (wf_apply
    -- requires status='published') but must NOT terminate already accepted work.
    --   * unreviewed / under review / shortlisted / interview-assessment applications
    --     -> cancelled (append-only history + worker notification)
    --   * outstanding offers (application status 'offer') -> application cancelled AND
    --     the live offer row is withdrawn (append-only offer record, decided_by stays null)
    --   * accepted / onboarding / in progress / completed -> PRESERVED untouched
    for a in
      select * from public.next_wf_applications
       where project_id = p.id
         and status in ('submitted','received','under review','shortlisted','interview/assessment','offer')
    loop
      if a.status = 'offer' then
        update public.next_wf_offers set status = 'withdrawn'
         where application_id = a.id and status = 'sent';
      end if;
      update public.next_wf_applications set status = 'cancelled', updated_at = now() where id = a.id;
      perform public.wf_append_history(a.id, 'cancelled', 'system', 'project ' || p_new);
      perform public.wf_notify(a.worker_id, 'workforce', 'Application cancelled',
        p.title || ' was ' || p_new || ' — application ref ' || a.reference_code || ' is now cancelled.',
        a.reference_code, '#workforce');
    end loop;
    -- accepted work continues; the owner may still cancel an engagement explicitly
    -- through the normal application-status path (owner map allows accepted/onboarding/in progress -> cancelled).
  end if;
  perform public.wf_notify(u, 'workforce', 'Project ' || p_new, p.title || ' · ref ' || p.reference_code, p.reference_code, '#workforce');
  return true;
end $$;
revoke all on function public.wf_set_project_status(text, text) from public;
grant execute on function public.wf_set_project_status(text, text) to authenticated;

-- 7.4 apply to a published project (worker). Duplicate + reapplication rules:
--   active application exists            -> SQLSTATE 23505 (duplicate)
--   latest terminal in REAPPLY set      -> allowed: NEW row, old row kept
--   latest terminal 'completed'          -> SQLSTATE 42501
--   project not published / deadline gone / openings filled -> SQLSTATE 42501
create or replace function public.wf_apply(p_project_ref text, p_note text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  u uuid; p record; existing record; filled int; ref text; tries int := 0;
  reapply text[] := array['rejected','declined','withdrawn','cancelled','expired'];
begin
  u := public.wf_assert_active_user();
  -- v16.2.2: lock the PROJECT row (replaces the v16.2.1 advisory lock — one consistent strategy:
  -- a row lock is the same lock wf_set_project_status and offer acceptance take). Held until commit,
  -- so the status, openings count and duplicate check below cannot race with closure or acceptance.
  select * into p from public.next_wf_projects where reference_code = upper(p_project_ref) for update;
  if not found then raise exception 'project not found' using errcode = 'P0002'; end if;
  if p.status <> 'published' then
    raise exception 'this project is not accepting applications (status: %)', p.status using errcode = '42501';
  end if;
  if p.deadline is not null and p.deadline < current_date then
    raise exception 'the application deadline has passed' using errcode = '42501';
  end if;
  -- v16.2.2 OPENINGS RULE (single definition, used here AND at offer acceptance):
  -- an opening is consumed ONLY by an ACTIVE engagement ('onboarding' or 'in progress');
  -- 'completed' or 'cancelled' engagements RELEASE their opening. Counted under the project
  -- row lock, so it cannot race with a concurrent acceptance or closure.
  select count(*) into filled from public.next_wf_engagements
   where project_id = p.id and status in ('onboarding','in progress');
  if filled >= p.openings then
    raise exception 'all % position(s) are already filled', p.openings using errcode = '42501';
  end if;
  select * into existing from public.next_wf_applications
   where project_id = p.id and worker_id = u
   order by created_at desc limit 1;
  if existing is not null then
    if existing.status in ('submitted','received','under review','shortlisted','interview/assessment','offer','accepted','onboarding','in progress') then
      raise exception 'you already have an active application (ref %) for this project', existing.reference_code
        using errcode = '23505';
    end if;
    if existing.status = 'completed' or not (existing.status = any(reapply)) then
      raise exception 're-application is not permitted from status %', existing.status using errcode = '42501';
    end if;
  end if;
  loop
    tries := tries + 1;
    if tries > 12 then raise exception 'could not allocate reference' using errcode = '23505'; end if;
    ref := public.wf_gen_ref();
    begin
      insert into public.next_wf_applications
        (reference_code, project_id, project_reference, worker_id, note, skills_snapshot, status)
      values
        (ref, p.id, p.reference_code, u, left(coalesce(p_note, ''), 800),
         coalesce((select array_agg(s ->> 'name') from public.next_wf_profiles wf, jsonb_array_elements(wf.skills) s where wf.user_id = u), '{}'),
         'submitted');
      perform public.wf_append_history(
        (select id from public.next_wf_applications where reference_code = ref),
        'submitted', 'worker',
        case when existing is not null then 're-application after ' || existing.status else null end);
      perform public.wf_notify(p.owner_id, 'workforce', 'New application',
        'A worker applied to "' || p.title || '" · application ref ' || ref || ' · status: submitted.',
        ref, '#workforce');
      return ref;
    exception when unique_violation then null;
    end;
  end loop;
end $$;
revoke all on function public.wf_apply(text, text) from public;
grant execute on function public.wf_apply(text, text) to authenticated;

-- 7.5 set an application status (owner recruitment decisions / worker actions),
-- validated server-side by wf__transition
create or replace function public.wf_set_application_status(p_app_ref text, p_new text, p_note text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid; a record; actor text;
begin
  u := public.wf_assert_active_user();
  select * into a from public.next_wf_applications where reference_code = upper(p_app_ref);
  if not found then raise exception 'application not found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.next_wf_projects p where p.id = a.project_id and p.owner_id = u) then
    actor := 'owner';
  elsif a.worker_id = u then
    actor := 'worker';
  else
    raise exception 'you are neither the project owner nor the applicant' using errcode = '42501';
  end if;
  -- v16.2.1: an owner cannot set 'offer' directly — offers are created ONLY via
  -- wf_make_offer (which writes the offer row first), keeping app + offer consistent.
  if actor = 'owner' and p_new = 'offer' then
    raise exception 'offers must be created with wf_make_offer, not by setting status directly' using errcode = '42501';
  end if;
  perform public.wf__transition(a.id, p_new, actor, p_note);
  return true;
end $$;
revoke all on function public.wf_set_application_status(text, text, text) from public;
grant execute on function public.wf_set_application_status(text, text, text) to authenticated;

-- 7.6 owner makes an offer (from shortlisted / interview-assessment)
create or replace function public.wf_make_offer(
  p_app_ref text, p_terms text,
  p_comp_amount text default null, p_comp_currency text default null, p_comp_arrangement text default null
) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid; a record; p record; o record;
begin
  u := public.wf_assert_active_user();
  select * into a from public.next_wf_applications where reference_code = upper(p_app_ref);
  if not found then raise exception 'application not found' using errcode = 'P0002'; end if;
  -- v16.2.2 GLOBAL LOCK ORDER: 1) PROJECT row, 2) APPLICATION row, 3) OFFER row.
  select * into p from public.next_wf_projects where id = a.project_id for update;   -- 1) PROJECT lock
  select * into a from public.next_wf_applications where id = a.id for update;      -- 2) APPLICATION lock (re-read under lock)
  if p.owner_id <> u then raise exception 'only the project owner can make an offer' using errcode = '42501'; end if;
  if a.status not in ('shortlisted','interview/assessment') then
    raise exception 'an offer can only be made from shortlisted or interview/assessment (current: %)', a.status
      using errcode = '42501';
  end if;
  -- 3) lock the live offer row (if any): a concurrent decision on the same offer serialises here,
  --    and the partial unique index next_wf_offers_one_live_per_app backs this check.
  select * into o from public.next_wf_offers
   where application_id = a.id and status = 'sent' order by created_at desc limit 1 for update;
  if found then
    raise exception 'a live offer already exists for this application' using errcode = '23505';
  end if;
  insert into public.next_wf_offers
    (application_id, terms, comp_amount, comp_currency, comp_arrangement, status, created_by)
  values (a.id, left(p_terms, 2000), p_comp_amount, p_comp_currency, p_comp_arrangement, 'sent', u);
  perform public.wf__transition(a.id, 'offer', 'owner', 'offer sent');   -- v16.2.1: now a legal owner transition (shortlisted/interview-assessment -> offer)
  perform public.wf_notify(a.worker_id, 'workforce', 'Offer received',
    'You have a new offer on "' || p.title || '" · application ref ' || a.reference_code || '. Open Applications to accept or decline.',
    a.reference_code, '#workforce');
  return true;
end $$;
revoke all on function public.wf_make_offer(text, text, text, text, text) from public;
grant execute on function public.wf_make_offer(text, text, text, text, text) to authenticated;

-- 7.7 ONLY the intended worker accepts/declines a live offer
create or replace function public.wf_respond_to_offer(p_app_ref text, p_decision text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid; a record; p record; o record; new_status text; v_active int;
begin
  u := public.wf_assert_active_user();
  select * into a from public.next_wf_applications where reference_code = upper(p_app_ref);
  if not found then raise exception 'application not found' using errcode = 'P0002'; end if;
  -- v16.2.2 GLOBAL LOCK ORDER: 1) PROJECT row, 2) APPLICATION row, 3) OFFER row.
  -- The project lock also serialises against wf_apply and wf_set_project_status.
  select * into p from public.next_wf_projects where id = a.project_id for update;   -- 1) PROJECT lock
  select * into a from public.next_wf_applications where id = a.id for update;       -- 2) APPLICATION lock
  if a.worker_id <> u then
    raise exception 'only the intended worker can respond to this offer' using errcode = '42501';
  end if;
  if a.status <> 'offer' then
    raise exception 'there is no live offer to respond to (status: %)', a.status using errcode = '42501';
  end if;
  -- 3) OFFER lock: lock the live offer row before recording a decision. A second concurrent
  --    request for the same offer waits here and then finds NO row with status='sent'
  --    (already decided) -> rejected below with 42501, so a decision is recorded exactly once.
  select * into o from public.next_wf_offers
   where application_id = a.id and status = 'sent' order by created_at desc limit 1 for update;
  if not found then
    raise exception 'this offer has already been decided or withdrawn' using errcode = '42501';
  end if;
  if p_decision not in ('accepted','declined') then
    raise exception 'decision must be accepted or declined' using errcode = '22023';
  end if;
  if p_decision = 'accepted' then
    -- v16.2.2 OPENINGS ENFORCEMENT AT ACCEPTANCE, under the project row lock:
    -- active engagements ('onboarding' + 'in progress') must be < openings. 'completed' and
    -- 'cancelled' engagements RELEASE their opening. Simultaneous acceptance requests
    -- serialise on the project lock, so the openings limit can never be exceeded.
    select count(*) into v_active from public.next_wf_engagements
     where project_id = p.id and status in ('onboarding','in progress');
    if v_active >= p.openings then
      -- Position filled: reject the acceptance CONSISTENTLY — no engagement is created, and
      -- the offer + application both move to 'expired' exactly once, with the worker notified.
      -- (We deliberately do NOT raise here: an exception would roll back the required
      -- notification. Any failure after this point still rolls back the whole RPC transaction,
      -- including the offer update below.)
      update public.next_wf_offers set status = 'expired'
       where id = o.id and status = 'sent';
      perform public.wf__transition(a.id, 'expired', 'system',
        'position filled — no openings remain on this project');
      perform public.wf_notify(a.worker_id, 'workforce', 'Offer cannot be accepted',
        'Your offer on "' || p.title || '" (application ref ' || a.reference_code || ') cannot be accepted because all '
        || p.openings || ' position(s) on this project are filled. The offer is recorded as expired.',
        a.reference_code, '#workforce');
      return false;
    end if;
  end if;
  new_status := p_decision;  -- accepted -> accepted, declined -> declined
  -- v16.2.2: conditional decision write (status='sent' guard) — recorded exactly once even under
  -- concurrency. If the guard matches 0 rows the offer was already decided -> 42501, and the
  -- failed transition rolls back the offer update and every associated change with it.
  update public.next_wf_offers
     set status = p_decision, decided_by = u, decided_at = now()
   where id = o.id and status = 'sent';
  if not found then
    raise exception 'this offer has already been decided' using errcode = '42501';
  end if;
  perform public.wf__transition(a.id, new_status, 'worker', 'offer ' || p_decision);
  return true;
end $$;
revoke all on function public.wf_respond_to_offer(text, text) from public;
grant execute on function public.wf_respond_to_offer(text, text) to authenticated;

-- 7.8 milestones: owner adds; owner or engaged worker advances;
--     acknowledgement restricted to the authorised owner
create or replace function public.wf_add_milestone(p_project_ref text, p_title text, p_due date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid; p record; mid uuid;
begin
  u := public.wf_assert_active_user();
  select * into p from public.next_wf_projects where reference_code = upper(p_project_ref);
  if not found then raise exception 'project not found' using errcode = 'P0002'; end if;
  if p.owner_id <> u then raise exception 'only the owner can add milestones' using errcode = '42501'; end if;
  insert into public.next_wf_milestones (project_id, title, due, created_by)
  values (p.id, left(p_title, 160), p_due, u) returning id into mid;
  insert into public.next_wf_milestone_history (milestone_id, status, actor, note)
  values (mid, 'todo', 'owner', 'created');
  return mid;
end $$;
revoke all on function public.wf_add_milestone(text, text, date) from public;
grant execute on function public.wf_add_milestone(text, text, date) to authenticated;

create or replace function public.wf_set_milestone_status(p_milestone_id uuid, p_new text, p_evidence text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  u uuid; m record; p record; order_arr text[] := array['todo','in progress','done','acknowledged'];
  cur int; nxt int; is_owner boolean; is_worker boolean;
begin
  u := public.wf_assert_active_user();
  select * into m from public.next_wf_milestones where id = p_milestone_id;
  if not found then raise exception 'milestone not found' using errcode = 'P0002'; end if;
  select * into p from public.next_wf_projects where id = m.project_id;
  is_owner := (p.owner_id = u);
  is_worker := exists (select 1 from public.next_wf_engagements e
                        where e.project_id = p.id and e.worker_id = u
                          and e.status in ('onboarding','in progress'));
  if not (is_owner or is_worker) then
    raise exception 'only the project owner or an engaged worker can update milestones' using errcode = '42501';
  end if;
  cur := array_position(order_arr, m.status);
  nxt := array_position(order_arr, p_new);
  if nxt is null or cur is null or nxt <> cur + 1 then
    raise exception 'illegal milestone transition: % -> %', m.status, p_new using errcode = '42501';
  end if;
  if p_new = 'acknowledged' and not is_owner then
    raise exception 'only the project owner can acknowledge a milestone' using errcode = '42501';
  end if;
  update public.next_wf_milestones set
    status = p_new,
    evidence_note = case when p_new = 'done' then coalesce(left(p_evidence, 600), evidence_note) else evidence_note end,
    acknowledged_by = case when p_new = 'acknowledged' then u else acknowledged_by end,
    acknowledged_at = case when p_new = 'acknowledged' then now() else acknowledged_at end,
    updated_at = now()
  where id = m.id;
  insert into public.next_wf_milestone_history (milestone_id, status, actor, note)
  values (m.id, p_new, case when is_owner then 'owner' else 'worker' end, left(coalesce(p_evidence, ''), 400));
  -- notify the counterparty
  if is_owner then
    if exists (select 1 from public.next_wf_engagements e where e.project_id = p.id and e.worker_id is not null) then
      perform public.wf_notify((select e.worker_id from public.next_wf_engagements e where e.project_id = p.id limit 1),
        'workforce', 'Milestone ' || p_new, p.title || ' — milestone "' || m.title || '" → ' || p_new || '.', p.reference_code, '#workforce');
    end if;
  else
    perform public.wf_notify(p.owner_id, 'workforce', 'Milestone ' || p_new,
      p.title || ' — milestone "' || m.title || '" → ' || p_new || '.', p.reference_code, '#workforce');
  end if;
  return true;
end $$;
revoke all on function public.wf_set_milestone_status(uuid, text, text) from public;
grant execute on function public.wf_set_milestone_status(uuid, text, text) to authenticated;

-- 7.9 trust & safety report (any active user; reporter identity stays private)
create or replace function public.wf_submit_report(
  p_target_type text, p_target_ref text, p_reason text, p_details text default null
) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid; ref text; tries int := 0;
begin
  u := public.wf_assert_active_user();
  if p_target_type not in ('listing','worker','profile') then
    raise exception 'invalid target type' using errcode = '22023';
  end if;
  loop
    tries := tries + 1;
    if tries > 12 then raise exception 'could not allocate reference' using errcode = '23505'; end if;
    ref := public.wf_gen_ref();
    begin
      insert into public.next_wf_reports (reference_code, reporter_id, target_type, target_ref, reason, details)
      values (ref, u, p_target_type, left(p_target_ref, 40), left(p_reason, 300), left(coalesce(p_details, ''), 800));
      return ref;
    exception when unique_violation then null;
    end;
  end loop;
end $$;
revoke all on function public.wf_submit_report(text, text, text, text) from public;
grant execute on function public.wf_submit_report(text, text, text, text) to authenticated;

-- 7.10 admin-only report status change
create or replace function public.wf_set_report_status(p_ref text, p_status text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform public.wf_assert_active_user();
  if not public.is_next_admin() then
    raise exception 'only NEXT administrators can change report status' using errcode = '42501';
  end if;
  if p_status not in ('under review','resolved','dismissed') then
    raise exception 'invalid report status' using errcode = '22023';
  end if;
  select * into r from public.next_wf_reports where reference_code = upper(p_ref);
  if not found then raise exception 'report not found' using errcode = 'P0002'; end if;
  update public.next_wf_reports set status = p_status where id = r.id;
  return true;
end $$;
revoke all on function public.wf_set_report_status(text, text) from public;
grant execute on function public.wf_set_report_status(text, text) to authenticated;

-- 7.11 profile upsert — verification can NEVER be set by a client
create or replace function public.wf_save_profile(
  p_display_name text default null, p_headline text default null, p_bio text default null,
  p_availability text default null, p_locations text[] default null,
  p_arrangements text[] default null, p_employment_types text[] default null,
  p_categories text[] default null, p_skills jsonb default null, p_experience jsonb default null,
  p_owner_kind text default null, p_owner_name text default null, p_registration_note text default null
) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  u := public.wf_assert_active_user();
  insert into public.next_wf_profiles (
    user_id, display_name, headline, bio, availability, locations, arrangements,
    employment_types, categories, skills, experience, owner_kind, owner_name,
    registration_note, verification)
  values (
    u, p_display_name, p_headline, p_bio, p_availability, coalesce(p_locations, '{}'),
    coalesce(p_arrangements, '{}'), coalesce(p_employment_types, '{}'),
    coalesce(p_categories, '{}'), coalesce(p_skills, '[]'::jsonb), coalesce(p_experience, '[]'::jsonb),
    p_owner_kind, p_owner_name, p_registration_note, 'unverified')
  on conflict (user_id) do update set
    display_name = coalesce(excluded.display_name, next_wf_profiles.display_name),
    headline = coalesce(excluded.headline, next_wf_profiles.headline),
    bio = coalesce(excluded.bio, next_wf_profiles.bio),
    availability = coalesce(excluded.availability, next_wf_profiles.availability),
    locations = coalesce(excluded.locations, next_wf_profiles.locations),
    arrangements = coalesce(excluded.arrangements, next_wf_profiles.arrangements),
    employment_types = coalesce(excluded.employment_types, next_wf_profiles.employment_types),
    categories = coalesce(excluded.categories, next_wf_profiles.categories),
    skills = coalesce(excluded.skills, next_wf_profiles.skills),
    experience = coalesce(excluded.experience, next_wf_profiles.experience),
    owner_kind = coalesce(excluded.owner_kind, next_wf_profiles.owner_kind),
    owner_name = coalesce(excluded.owner_name, next_wf_profiles.owner_name),
    registration_note = coalesce(excluded.registration_note, next_wf_profiles.registration_note),
    -- verification is deliberately NOT updatable here: a client can never
    -- mark itself verified (or change any review decision).
    updated_at = now();
  return true;
end $$;
revoke all on function public.wf_save_profile(text,text,text,text,text[],text[],text[],text[],jsonb,jsonb,text,text,text) from public;
grant execute on function public.wf_save_profile(text,text,text,text,text[],text[],text[],text[],jsonb,jsonb,text,text,text) to authenticated;

-- 7.12 request verification — the ONLY client-reachable verification change,
-- and it can only ever move unverified -> pending (never -> verified)
create or replace function public.wf_request_verification()
returns text language plpgsql security definer set search_path = '' as $$
declare u uuid; cur text;
begin
  u := public.wf_assert_active_user();
  select verification into cur from public.next_wf_profiles where user_id = u;
  if not found then
    insert into public.next_wf_profiles (user_id, verification) values (u, 'unverified')
      on conflict (user_id) do nothing;
    cur := 'unverified';
  end if;
  if cur = 'unverified' then
    update public.next_wf_profiles set verification = 'pending', updated_at = now() where user_id = u;
    return 'pending';
  end if;
  return cur;  -- already pending/rejected/suspended: unchanged
end $$;
revoke all on function public.wf_request_verification() from public;
grant execute on function public.wf_request_verification() to authenticated;

-- 7.13 mark own notification read
create or replace function public.wf_mark_notification_read(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  u := public.wf_assert_active_user();
  update public.next_wf_notifications set read_at = now()
   where id = p_id and recipient_user_id = u;
  return found;
end $$;
revoke all on function public.wf_mark_notification_read(uuid) from public;
grant execute on function public.wf_mark_notification_read(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 8) Least-privilege table grants: authenticated gets SELECT ONLY on tables;
--    ALL writes go through the SECURITY DEFINER functions above. anon gets
--    nothing. History and notification tables additionally have no UPDATE /
--    DELETE grant at all (append-only by construction).
-- ----------------------------------------------------------------------------
revoke all on public.next_wf_profiles from anon, authenticated;
revoke all on public.next_wf_projects from anon, authenticated;
revoke all on public.next_wf_applications from anon, authenticated;
revoke all on public.next_wf_application_history from anon, authenticated;
revoke all on public.next_wf_offers from anon, authenticated;
revoke all on public.next_wf_engagements from anon, authenticated;
revoke all on public.next_wf_milestones from anon, authenticated;
revoke all on public.next_wf_milestone_history from anon, authenticated;
revoke all on public.next_wf_reports from anon, authenticated;
revoke all on public.next_wf_notifications from anon, authenticated;

grant select on public.next_wf_profiles to authenticated;
grant select on public.next_wf_projects to authenticated;
grant select on public.next_wf_applications to authenticated;
grant select on public.next_wf_application_history to authenticated;
grant select on public.next_wf_offers to authenticated;
grant select on public.next_wf_engagements to authenticated;
grant select on public.next_wf_milestones to authenticated;
grant select on public.next_wf_milestone_history to authenticated;
grant select on public.next_wf_reports to authenticated;
grant select on public.next_wf_notifications to authenticated;
-- NOTE: deliberately NO insert/update/delete grant on any next_wf_* table.
-- The append-only history tables therefore cannot be modified by any client.

-- ----------------------------------------------------------------------------
-- 9) Safe public views (owned by the migration owner → bypass base-table RLS,
--    but expose ONLY safe columns; no reporter identity, no private profile
--    fields, no internal uuids of other users beyond the public user_id handle)
-- ----------------------------------------------------------------------------
create or replace view public.next_wf_public_profiles as
  select user_id, display_name, headline, verification
  from public.next_wf_profiles;
revoke all on public.next_wf_public_profiles from anon, authenticated;
grant select on public.next_wf_public_profiles to authenticated;
comment on view public.next_wf_public_profiles is
  'Public-safe worker directory: display name, headline and verification status only. Never includes bio, locations, registration_note, skills or experience details.';

create or replace view public.next_wf_report_summary as
  select target_type, target_ref, status, count(*)::bigint as report_count
  from public.next_wf_reports group by target_type, target_ref, status;
revoke all on public.next_wf_report_summary from anon, authenticated;
grant select on public.next_wf_report_summary to authenticated;
comment on view public.next_wf_report_summary is
  'Aggregate trust-report counts WITHOUT any reporter identity (privacy by construction).';

-- ----------------------------------------------------------------------------
-- 10) Realtime publication (guarded, 0008/0026 pattern) — read-only channels;
--     clients still pass through RLS on every event.
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['next_wf_projects','next_wf_applications','next_wf_application_history','next_wf_offers','next_wf_engagements','next_wf_milestones','next_wf_milestone_history','next_wf_notifications']
  loop
    if not exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ============================================================================
-- END OF MIGRATION 0030 — PENDING OWNER APPLICATION.
-- Post-application verification (read-only):
--   supabase/verification/0030_workforce_cloud_verification.sql
-- Rollback (owner-only): docs/0030-ROLLBACK-INSTRUCTIONS.md
-- ============================================================================
