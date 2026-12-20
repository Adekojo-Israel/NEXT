-- ============================================================================
-- NEXT v14.36.0 — Social community feed: post media, reactions, comments.
-- *** PENDING USER APPLICATION — NOT YET APPLIED. ***
-- Run EXACTLY ONCE in the dedicated `next-nigeria` Supabase project ONLY,
-- after migrations 0001–0023 have been applied and verified. Never run it in
-- a WELLCOME project (WELLCOME, WELLCOME HYBRID, WELLCOME TRANS).
-- Do not rerun blindly after a partial execution — inspect the schema first.
--
-- SECURITY FIX (v14.36.0 release candidate): storage.objects SELECT for the
-- next-community-media bucket is tied to the next_post_media metadata row and
-- its parent next_community_posts row, enforcing the EXACT post-visibility
-- predicate established by migration 0009 (public / author / group-member;
-- moderation_status='visible' AND published_at IS NOT NULL; active profile).
-- An earlier draft of this file allowed any active authenticated user to read
-- ANY object in the bucket — that would have exposed media of private or
-- group-restricted posts. The bucket stays PRIVATE (public=false); signed URLs
-- are only created by clients for media rows they can already read via the
-- RLS-protected next_post_media SELECT (see src/cloud.js listFeedExtras).
--
-- Purpose: give next_community_posts genuine media, like and comment support
-- for the v14.36.0 social feed, WITHOUT touching the private report-evidence
-- bucket (next-report-evidence stays owner/admin-only and is NOT reused for
-- community post media).
--
-- Prechecks (read-only, run first):
--   select table_name from information_schema.tables where table_schema='public'
--     and table_name in ('next_post_media','next_post_reactions','next_post_comments');
--   select name, public from storage.buckets where name='next-community-media';
--   select policyname from pg_policies where schemaname='storage' and tablename='objects'
--     and policyname like '%community post media%';
--   select policyname from pg_policies where schemaname='public'
--     and tablename in ('next_post_media','next_post_reactions','next_post_comments');
-- All of these should return zero rows before applying.
--
-- Verification after applying (read-only):
--   select tablename, relrowsecurity, relforcerowsecurity from pg_class
--     where relname in ('next_post_media','next_post_reactions','next_post_comments');
--   select policyname, cmd, qual from pg_policies
--     where schemaname='storage' and tablename='objects' and policyname like '%community post media%';
--     -- the SELECT policy's qual MUST contain: bucket_id = 'next-community-media',
--     -- next_post_media.storage_path = storage.objects.name, moderation_status = 'visible',
--     -- published_at IS NOT NULL, visibility branches and the memberships EXISTS subquery.
--   select name, public from storage.buckets where name='next-community-media';  -- public must be false
--   select grantee, privilege_type from information_schema.role_table_grants
--     where table_name in ('next_post_media','next_post_reactions','next_post_comments');
--     -- grantee must be 'authenticated' only, never 'anon'
--   select policyname from storage.policies where bucket_id='next-community-media';
--   select tablename from pg_publication_tables where pubname='supabase_realtime'
--     and tablename in ('next_post_media','next_post_reactions','next_post_comments');
--
-- Live behavioural verification (run MANUALLY by the project owner with two
-- test accounts — the agent never runs SQL against the live database):
--   1. active user + public post image          -> download/signed URL works
--   2. group member + group post image         -> works
--   3. non-member + same group post image       -> 403 denied
--   4. unrelated user + private (author-only) post image -> 403 denied
--   5. anyone (incl. author) + unpublished (published_at NULL) or
--      moderation_status hidden/removed post image -> 403 denied
--   6. post author + own visible published post image -> works
--   7. object in the bucket with no matching next_post_media row
--      (or a path that does not match storage_path)   -> 403 denied
--   8. suspended/pending profile                 -> 403 denied
--   9. anonymous (anon key)                      -> 403 denied
-- ============================================================================

-- 1) Post media metadata ------------------------------------------------------
create table if not exists public.next_post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.next_community_posts(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null check (char_length(storage_path) between 10 and 500),
  -- the object path must live under the owner's own folder (<owner_id>/<post_id>/<file>)
  check (starts_with(storage_path, owner_id::text || '/')),
  media_type text not null check (media_type in ('image/jpeg','image/png','image/webp')),
  caption text check (caption is null or char_length(caption) <= 250),
  position integer not null default 0 check (position between 0 and 2),  -- up to 3 photos per post
  created_at timestamptz not null default now(),
  unique (post_id, position)
);
comment on table public.next_post_media is
  'Community post photos. Objects live in the private next-community-media bucket under <owner_id>/<post_id>/…; storage SELECT is authorised only through this row and the parent post''s 0009 visibility rules. The private next-report-evidence bucket is intentionally NOT used here.';
create index if not exists next_post_media_post_idx on public.next_post_media(post_id, position);
create index if not exists next_post_media_path_idx on public.next_post_media(storage_path);

alter table public.next_post_media enable row level security;
alter table public.next_post_media force row level security;

-- Read: same predicate as 0009 "NEXT active users read visible community posts"
drop policy if exists "NEXT active users read media of visible posts" on public.next_post_media;
create policy "NEXT active users read media of visible posts" on public.next_post_media
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_posts post
    where post.id = next_post_media.post_id
      and post.moderation_status = 'visible'
      and post.published_at is not null
      and (
        post.visibility = 'public'
        or post.author_id = (select auth.uid())
        or (post.visibility = 'group' and post.group_id is not null and exists (
          select 1 from public.next_community_memberships m
          where m.group_id = post.group_id and m.user_id = (select auth.uid())
        ))
      )
  )
);
drop policy if exists "Authors add media to own posts" on public.next_post_media;
create policy "Authors add media to own posts" on public.next_post_media
for insert to authenticated with check (
  owner_id = (select auth.uid())
  and starts_with(next_post_media.storage_path, (select auth.uid())::text || '/')
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (select 1 from public.next_community_posts post where post.id = next_post_media.post_id and post.author_id = (select auth.uid()))
  and (select count(*) from public.next_post_media m where m.post_id = next_post_media.post_id) < 3
);
drop policy if exists "Authors or admins delete post media" on public.next_post_media;
create policy "Authors or admins delete post media" on public.next_post_media
for delete to authenticated using (owner_id = (select auth.uid()) or public.is_next_admin());

-- 2) Post reactions (likes) ---------------------------------------------------
create table if not exists public.next_post_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.next_community_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null default 'like' check (reaction = 'like'),
  created_at timestamptz not null default now(),
  unique (post_id, user_id)   -- one like per user per post
);
comment on table public.next_post_reactions is
  'Community post likes. Citizen engagement signals only — not official decisions. Readable where the parent post is visible (0009 rules).';
create index if not exists next_post_reactions_post_idx on public.next_post_reactions(post_id);

alter table public.next_post_reactions enable row level security;
alter table public.next_post_reactions force row level security;

drop policy if exists "NEXT active users read reactions of visible posts" on public.next_post_reactions;
create policy "NEXT active users read reactions of visible posts" on public.next_post_reactions
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_posts post
    where post.id = next_post_reactions.post_id and post.moderation_status = 'visible' and post.published_at is not null
      and (
        post.visibility = 'public' or post.author_id = (select auth.uid())
        or (post.visibility = 'group' and post.group_id is not null and exists (
          select 1 from public.next_community_memberships m where m.group_id = post.group_id and m.user_id = (select auth.uid())
        ))
      )
  )
);
drop policy if exists "Active users like visible posts once" on public.next_post_reactions;
create policy "Active users like visible posts once" on public.next_post_reactions
for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_posts post
    where post.id = next_post_reactions.post_id and post.moderation_status = 'visible' and post.published_at is not null
      and (
        post.visibility = 'public' or post.author_id = (select auth.uid())
        or (post.visibility = 'group' and post.group_id is not null and exists (
          select 1 from public.next_community_memberships m where m.group_id = post.group_id and m.user_id = (select auth.uid())
        ))
      )
  )
);
drop policy if exists "Users remove their own reaction" on public.next_post_reactions;
create policy "Users remove their own reaction" on public.next_post_reactions
for delete to authenticated using (user_id = (select auth.uid()));

-- 3) Post comments ------------------------------------------------------------
create table if not exists public.next_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.next_community_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.next_post_comments is
  'Community post comments. author_id is stored for moderation and accountability even when the post is anonymous. Readable where the parent post is visible (0009 rules).';
create index if not exists next_post_comments_post_idx on public.next_post_comments(post_id, created_at);

alter table public.next_post_comments enable row level security;
alter table public.next_post_comments force row level security;

drop policy if exists "NEXT active users read comments of visible posts" on public.next_post_comments;
create policy "NEXT active users read comments of visible posts" on public.next_post_comments
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_posts post
    where post.id = next_post_comments.post_id and post.moderation_status = 'visible' and post.published_at is not null
      and (
        post.visibility = 'public' or post.author_id = (select auth.uid())
        or (post.visibility = 'group' and post.group_id is not null and exists (
          select 1 from public.next_community_memberships m where m.group_id = post.group_id and m.user_id = (select auth.uid())
        ))
      )
  )
);
drop policy if exists "Active users comment on visible posts" on public.next_post_comments;
create policy "Active users comment on visible posts" on public.next_post_comments
for insert to authenticated with check (
  author_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_posts post
    where post.id = next_post_comments.post_id and post.moderation_status = 'visible' and post.published_at is not null
      and (
        post.visibility = 'public' or post.author_id = (select auth.uid())
        or (post.visibility = 'group' and post.group_id is not null and exists (
          select 1 from public.next_community_memberships m where m.group_id = post.group_id and m.user_id = (select auth.uid())
        ))
      )
  )
);
drop policy if exists "Authors edit own recent comments" on public.next_post_comments;
create policy "Authors edit own recent comments" on public.next_post_comments
for update to authenticated using (author_id = (select auth.uid()) and created_at > now() - interval '15 minutes')
with check (author_id = (select auth.uid()));
drop policy if exists "Authors or admins delete comments" on public.next_post_comments;
create policy "Authors or admins delete comments" on public.next_post_comments
for delete to authenticated using (author_id = (select auth.uid()) or public.is_next_admin());

-- 4) Least-privilege grants (authenticated only; never anon) -------------------
revoke all on public.next_post_media, public.next_post_reactions, public.next_post_comments from anon, authenticated;
grant select, insert, delete on public.next_post_media to authenticated;
grant select, insert, delete on public.next_post_reactions to authenticated;
grant select, insert, update, delete on public.next_post_comments to authenticated;

-- 5) Community post media bucket (SEPARATE from next-report-evidence) -----------
-- PRIVATE bucket (public = false). Objects are owner-scoped (<owner_id>/<post_id>/<file>).
-- READ (SELECT) on storage.objects is authorised ONLY through the matching
-- next_post_media row and its parent post's 0009 visibility predicate:
--   public post -> any active authenticated user;
--   group post  -> active members of that group (plus the author);
--   private post-> the author only;
--   unpublished / hidden / removed posts -> nobody (consistent with 0009,
--   which denies even the author the post row itself in those states).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('next-community-media', 'next-community-media', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "Active users read community post media" on storage.objects;
create policy "Active users read media of posts they can read" on storage.objects
for select to authenticated using (
  bucket_id = 'next-community-media'
  and exists (
    select 1
    from public.next_post_media m
    join public.next_community_posts post on post.id = m.post_id
    where m.storage_path = storage.objects.name        -- object path must match the metadata row exactly
      and post.moderation_status = 'visible'
      and post.published_at is not null
      and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
      and (
        post.visibility = 'public'
        or post.author_id = (select auth.uid())
        or (post.visibility = 'group' and post.group_id is not null and exists (
          select 1 from public.next_community_memberships mem
          where mem.group_id = post.group_id and mem.user_id = (select auth.uid())
        ))
      )
  )
);
drop policy if exists "Owners upload community post media" on storage.objects;
create policy "Owners upload community post media" on storage.objects
for insert to authenticated with check (
  bucket_id = 'next-community-media'
  -- storage.foldername(name) returns the FOLDER segments only (filename excluded):
  -- for <owner_id>/<post_id>/<file> it is {<owner_id>, <post_id>}, i.e. length 2
  -- (three TOTAL path segments including the filename).
  and array_length(storage.foldername(name), 1) = 2                       -- exactly <owner_id>/<post_id>/ then a filename
  and storage.filename(name) <> ''                                          -- a real filename must follow the two folders
  and (storage.foldername(name))[1] = (select auth.uid())::text           -- first folder = authenticated owner's UID
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (                                                        -- second folder = post id, and the post must be theirs
    select 1 from public.next_community_posts post
    where post.id::text = (storage.foldername(name))[2]
      and post.author_id = (select auth.uid())
  )
);
drop policy if exists "Owners delete own community post media" on storage.objects;
create policy "Owners or admins delete community post media" on storage.objects
for delete to authenticated using (
  bucket_id = 'next-community-media'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text             -- owner-scoped delete (preserved)
    or public.is_next_admin()                                              -- mirrors table-level admin moderation
  )
);

-- 6) Realtime (guarded — only if the publication exists) -----------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'next_post_media') then
      alter publication supabase_realtime add table public.next_post_media;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'next_post_reactions') then
      alter publication supabase_realtime add table public.next_post_reactions;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'next_post_comments') then
      alter publication supabase_realtime add table public.next_post_comments;
    end if;
  end if;
end $$;
