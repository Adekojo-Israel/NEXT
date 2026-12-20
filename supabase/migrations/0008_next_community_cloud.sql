-- NEXT v7.5 Community Cloud
-- Run once, and ONLY in the dedicated NEXT Supabase project (next-nigeria).
-- Do not run against any WELLCOME project.

create table if not exists public.next_community_groups (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  name text not null check (char_length(name) between 3 and 100),
  area_label text not null default 'Community-led',
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.next_community_memberships (
  group_id uuid not null references public.next_community_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.next_community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid references public.next_community_groups(id) on delete set null,
  post_type text not null default 'Update' check (post_type in ('Update','Question','Offer','Announcement')),
  message text not null check (char_length(message) between 8 and 600),
  area_label text not null default '' check (char_length(area_label) <= 80),
  moderation_status text not null default 'visible' check (moderation_status in ('visible','hidden','removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.next_community_events (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid references public.next_community_groups(id) on delete set null,
  title text not null check (char_length(title) between 5 and 120),
  description text not null check (char_length(description) between 10 and 1200),
  area_label text not null check (char_length(area_label) between 2 and 120),
  starts_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','cancelled','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint next_community_event_future check (starts_at > created_at)
);

create table if not exists public.next_community_event_rsvps (
  event_id uuid not null references public.next_community_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  response text not null check (response in ('Going','Interested','Unable to attend')),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists next_community_posts_created_idx on public.next_community_posts(created_at desc) where moderation_status = 'visible';
create index if not exists next_community_posts_group_idx on public.next_community_posts(group_id, created_at desc);
create index if not exists next_community_events_start_idx on public.next_community_events(starts_at) where status = 'scheduled';
create index if not exists next_community_members_user_idx on public.next_community_memberships(user_id);

insert into public.next_community_groups (slug,name,area_label,description) values
 ('clean-green','Clean & Green Neighbourhoods','Lagos-wide','Coordinate clean-up days, waste awareness and safer public spaces.'),
 ('learning-circle','Community Learning Circle','Community-led','Share study support, reading sessions and learning opportunities.'),
 ('neighbourhood-watch','Neighbourhood Watch Updates','Local communities','Share safety awareness and responsible public-safety notices.')
on conflict (slug) do update set name=excluded.name, area_label=excluded.area_label, description=excluded.description;

alter table public.next_community_groups enable row level security;
alter table public.next_community_memberships enable row level security;
alter table public.next_community_posts enable row level security;
alter table public.next_community_events enable row level security;
alter table public.next_community_event_rsvps enable row level security;

-- All cloud community access requires a signed-in user with an active NEXT profile.
drop policy if exists "NEXT active users read community groups" on public.next_community_groups;
create policy "NEXT active users read community groups" on public.next_community_groups
for select to authenticated using (is_active and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active'
));
drop policy if exists "NEXT admins manage community groups" on public.next_community_groups;
create policy "NEXT admins manage community groups" on public.next_community_groups
for all to authenticated using (public.is_next_admin()) with check (public.is_next_admin());

drop policy if exists "NEXT active users read memberships" on public.next_community_memberships;
create policy "NEXT active users read memberships" on public.next_community_memberships
for select to authenticated using (user_id = (select auth.uid()) or public.is_next_admin());
drop policy if exists "Users join groups as themselves" on public.next_community_memberships;
create policy "Users join groups as themselves" on public.next_community_memberships
for insert to authenticated with check (user_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active'
) and exists (select 1 from public.next_community_groups g where g.id = group_id and g.is_active));
drop policy if exists "Users leave groups as themselves" on public.next_community_memberships;
create policy "Users leave groups as themselves" on public.next_community_memberships
for delete to authenticated using (user_id = (select auth.uid()) or public.is_next_admin());

drop policy if exists "NEXT active users read visible community posts" on public.next_community_posts;
create policy "NEXT active users read visible community posts" on public.next_community_posts
for select to authenticated using (moderation_status = 'visible' and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active'
));
drop policy if exists "Active users create own community posts" on public.next_community_posts;
create policy "Active users create own community posts" on public.next_community_posts
for insert to authenticated with check (author_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active'
) and (group_id is null or exists (
  select 1 from public.next_community_memberships m where m.group_id = next_community_posts.group_id and m.user_id = (select auth.uid())
)));
drop policy if exists "Authors delete own community posts" on public.next_community_posts;
create policy "Authors delete own community posts" on public.next_community_posts
for delete to authenticated using (author_id = (select auth.uid()) or public.is_next_admin());

drop policy if exists "NEXT active users read scheduled community events" on public.next_community_events;
create policy "NEXT active users read scheduled community events" on public.next_community_events
for select to authenticated using (status = 'scheduled' and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active'
));
drop policy if exists "Active users create community events" on public.next_community_events;
create policy "Active users create community events" on public.next_community_events
for insert to authenticated with check (organiser_id = (select auth.uid()) and starts_at > now() and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active'
) and (group_id is null or exists (
  select 1 from public.next_community_memberships m where m.group_id = next_community_events.group_id and m.user_id = (select auth.uid())
)));
drop policy if exists "Organisers update own events" on public.next_community_events;
create policy "Organisers update own events" on public.next_community_events
for update to authenticated using (organiser_id = (select auth.uid()) or public.is_next_admin())
with check (organiser_id = (select auth.uid()) or public.is_next_admin());

drop policy if exists "NEXT active users read event RSVPs" on public.next_community_event_rsvps;
create policy "NEXT active users read event RSVPs" on public.next_community_event_rsvps
for select to authenticated using (user_id = (select auth.uid()) or public.is_next_admin());
drop policy if exists "Users RSVP as themselves" on public.next_community_event_rsvps;
create policy "Users RSVP as themselves" on public.next_community_event_rsvps
for insert to authenticated with check (user_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active'
) and exists (select 1 from public.next_community_events e where e.id = event_id and e.status = 'scheduled'));
drop policy if exists "Users update own event RSVP" on public.next_community_event_rsvps;
create policy "Users update own event RSVP" on public.next_community_event_rsvps
for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Users remove own event RSVP" on public.next_community_event_rsvps;
create policy "Users remove own event RSVP" on public.next_community_event_rsvps
for delete to authenticated using (user_id = (select auth.uid()) or public.is_next_admin());

revoke all on public.next_community_groups, public.next_community_memberships, public.next_community_posts, public.next_community_events, public.next_community_event_rsvps from anon;
grant select, insert, update, delete on public.next_community_groups to authenticated;
grant select on public.next_community_memberships, public.next_community_posts, public.next_community_events, public.next_community_event_rsvps to authenticated;
grant insert, delete on public.next_community_memberships to authenticated;
grant insert, delete on public.next_community_posts to authenticated;
grant insert, update on public.next_community_events to authenticated;
grant insert, update, delete on public.next_community_event_rsvps to authenticated;

-- Enable Supabase Realtime for cross-session refreshes, without duplicating publication entries.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['next_community_memberships','next_community_posts','next_community_events','next_community_event_rsvps'] loop
      if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
