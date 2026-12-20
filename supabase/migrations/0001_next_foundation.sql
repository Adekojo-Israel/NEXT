-- NEXT foundation schema. Run ONLY in a brand-new, dedicated NEXT Supabase project.
-- Never run this against WELLCOME, WELLCOME HYBRID, or WELLCOME TRANS.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'community_member'
    check (role in ('community_member','community_leader','student','teacher','health_professional','administrator')),
  requested_role text not null default 'community_member'
    check (requested_role in ('community_member','community_leader','student','teacher','health_professional')),
  role_status text not null default 'active'
    check (role_status in ('active','pending','rejected','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 4 and 160),
  category text not null,
  description text not null check (char_length(description) between 20 and 10000),
  state text not null,
  lga text not null,
  community text not null,
  landmark text,
  location_privacy text not null default 'general'
    check (location_privacy in ('general','exact','private')),
  latitude numeric(9,6),
  longitude numeric(9,6),
  status text not null default 'submitted'
    check (status in ('submitted','under_review','acknowledged','in_progress','resolved','rejected')),
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified','needs_review','verified','disputed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_latitude check (latitude is null or latitude between -90 and 90),
  constraint valid_longitude check (longitude is null or longitude between -180 and 180),
  constraint coordinates_pair check ((latitude is null) = (longitude is null))
);

create table if not exists public.report_evidence (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.community_reports(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null unique,
  media_type text not null check (media_type in ('image/jpeg','image/png','image/webp')),
  caption text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists community_reports_owner_idx on public.community_reports(owner_id);
create index if not exists community_reports_status_idx on public.community_reports(status);
create index if not exists community_reports_location_idx on public.community_reports(state,lga,community);
create index if not exists report_evidence_report_idx on public.report_evidence(report_id);

-- Create a least-privilege profile automatically for every confirmed/auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, requested_role, role, role_status)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name',''),
    case when new.raw_user_meta_data ->> 'requested_role' in
      ('community_member','community_leader','student','teacher','health_professional')
      then new.raw_user_meta_data ->> 'requested_role' else 'community_member' end,
    'community_member',
    case when coalesce(new.raw_user_meta_data ->> 'requested_role','community_member') = 'community_member'
      then 'active' else 'pending' end
  ) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_next on auth.users;
create trigger on_auth_user_created_next after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.is_next_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'administrator' and p.role_status = 'active'
  );
$$;
revoke all on function public.is_next_admin() from public;
grant execute on function public.is_next_admin() to authenticated;

alter table public.profiles enable row level security;
alter table public.community_reports enable row level security;
alter table public.report_evidence enable row level security;
alter table public.audit_events enable row level security;

-- Profiles: users can read their own profile; admins can read all. Users cannot promote themselves.
drop policy if exists "profile read own or admin" on public.profiles;
create policy "profile read own or admin" on public.profiles for select to authenticated
using (id = (select auth.uid()) or public.is_next_admin());
drop policy if exists "profile update own name only" on public.profiles;
create policy "profile update own name only" on public.profiles for update to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;

-- Reports: only authenticated users create reports. General-location reports are public;
-- exact/private location records are visible only to owner and approved NEXT administrators.
drop policy if exists "public can read general reports" on public.community_reports;
create policy "public can read general reports" on public.community_reports for select to anon, authenticated
using (location_privacy = 'general');
drop policy if exists "owner or admin can read restricted reports" on public.community_reports;
create policy "owner or admin can read restricted reports" on public.community_reports for select to authenticated
using (owner_id = (select auth.uid()) or public.is_next_admin());
drop policy if exists "active members create own reports" on public.community_reports;
create policy "active members create own reports" on public.community_reports for insert to authenticated
with check (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active'
  )
);
drop policy if exists "admins update reports" on public.community_reports;
create policy "admins update reports" on public.community_reports for update to authenticated
using (public.is_next_admin()) with check (public.is_next_admin());

-- Evidence metadata: owners and admins only. Storage bucket is private.
drop policy if exists "evidence metadata owner or admin read" on public.report_evidence;
create policy "evidence metadata owner or admin read" on public.report_evidence for select to authenticated
using (owner_id = (select auth.uid()) or public.is_next_admin());
drop policy if exists "evidence metadata owner insert" on public.report_evidence;
create policy "evidence metadata owner insert" on public.report_evidence for insert to authenticated
with check (owner_id = (select auth.uid()) and exists (
  select 1 from public.community_reports r where r.id = report_id and r.owner_id = (select auth.uid())
));

-- Audit log: admin read only; inserts are reserved for trusted server-side operations.
drop policy if exists "admins read audit events" on public.audit_events;
create policy "admins read audit events" on public.audit_events for select to authenticated
using (public.is_next_admin());

-- Private evidence bucket. Upload path convention: <auth.uid>/<report-uuid>/<filename>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('next-report-evidence','next-report-evidence',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "NEXT users upload own evidence" on storage.objects;
create policy "NEXT users upload own evidence" on storage.objects for insert to authenticated
with check (bucket_id = 'next-report-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "NEXT users read own evidence" on storage.objects;
create policy "NEXT users read own evidence" on storage.objects for select to authenticated
using (bucket_id = 'next-report-evidence' and (
  (storage.foldername(name))[1] = (select auth.uid())::text or public.is_next_admin()
));
drop policy if exists "NEXT users delete own evidence" on storage.objects;
create policy "NEXT users delete own evidence" on storage.objects for delete to authenticated
using (bucket_id = 'next-report-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- IMPORTANT: bootstrap the first administrator manually from SQL editor after creating that account.
-- Replace the email with the exact email used for the first NEXT admin account:
-- update public.profiles p set role='administrator', role_status='active'
-- from auth.users u where p.id=u.id and u.email='YOUR-ADMIN-EMAIL';
