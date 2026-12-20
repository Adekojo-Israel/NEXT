-- NEXT v2.0: shared community feedback and public incident updates.
-- Run ONLY in the dedicated NEXT Supabase project, after migrations 0001 and 0002.
-- Staff publishing is restricted to active NEXT administrators until a separately
-- audited staff-role provisioning workflow is introduced.

create table if not exists public.community_feedback (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.community_reports(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  signal text not null check (signal in ('Still happening','Improving','Resolved','Worsened')),
  comment text not null default '' check (char_length(comment) <= 400),
  created_at timestamptz not null default now()
);

create table if not exists public.report_moderation (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.community_reports(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id),
  decision text not null check (decision in ('Pending','Approved','Changes requested','Rejected')),
  reviewer_note text not null default '' check (char_length(reviewer_note) <= 1000),
  public_communication_approved boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.public_incident_updates (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.community_reports(id) on delete cascade,
  author_id uuid not null references auth.users(id),
  update_type text not null check (update_type in ('Progress update','Information request','Resolution update')),
  message text not null check (char_length(message) between 5 and 1200),
  created_at timestamptz not null default now()
);

create index if not exists community_feedback_report_created_idx on public.community_feedback(report_id,created_at desc);
create index if not exists report_moderation_report_created_idx on public.report_moderation(report_id,created_at desc);
create index if not exists public_incident_updates_report_created_idx on public.public_incident_updates(report_id,created_at desc);

alter table public.community_feedback enable row level security;
alter table public.report_moderation enable row level security;
alter table public.public_incident_updates enable row level security;

-- Signed-in users can submit feedback only as themselves against a report they can read.
drop policy if exists "NEXT users submit own community feedback" on public.community_feedback;
create policy "NEXT users submit own community feedback" on public.community_feedback
for insert to authenticated with check (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.community_reports r where r.id = report_id
  )
);
drop policy if exists "Feedback visible to report owner or admin" on public.community_feedback;
create policy "Feedback visible to report owner or admin" on public.community_feedback
for select to authenticated using (
  exists (select 1 from public.community_reports r where r.id = report_id
    and (r.owner_id = (select auth.uid()) or public.is_next_admin()))
);

-- Moderation decisions are private and administrator-only.
drop policy if exists "NEXT admins read moderation decisions" on public.report_moderation;
create policy "NEXT admins read moderation decisions" on public.report_moderation
for select to authenticated using (public.is_next_admin());
drop policy if exists "NEXT admins create moderation decisions" on public.report_moderation;
create policy "NEXT admins create moderation decisions" on public.report_moderation
for insert to authenticated with check (public.is_next_admin() and reviewer_id = (select auth.uid()));

-- Public updates are readable only for general-location reports.
drop policy if exists "Public can read updates for general reports" on public.public_incident_updates;
create policy "Public can read updates for general reports" on public.public_incident_updates
for select to anon, authenticated using (exists (
  select 1 from public.community_reports r where r.id = report_id
  and r.location_privacy = 'general'
));
drop policy if exists "NEXT admins publish incident updates" on public.public_incident_updates;
create policy "NEXT admins publish incident updates" on public.public_incident_updates
for insert to authenticated with check (
  public.is_next_admin() and author_id = (select auth.uid()) and exists (
    select 1 from public.report_moderation m
    where m.report_id = public_incident_updates.report_id
      and m.decision = 'Approved' and m.public_communication_approved = true
  )
);

revoke all on public.community_feedback, public.report_moderation, public.public_incident_updates from anon, authenticated;
grant select, insert on public.community_feedback to authenticated;
grant select, insert on public.report_moderation to authenticated;
grant select on public.public_incident_updates to anon, authenticated;
grant insert on public.public_incident_updates to authenticated;
