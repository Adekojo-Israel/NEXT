-- ============================================================================
-- NEXT v14.36.0 — POST-APPLICATION VERIFICATION for migration
--   supabase/migrations/0024_next_community_feed.sql
-- *** READ-ONLY. Contains ONLY SELECT statements. Run AFTER applying 0024 in
-- *** the Supabase SQL Editor of the DEDICATED next-nigeria project only
-- *** (project ref uvzreyitzqmncfqdkzwy). Never run in a WELLCOME project.
-- *** The agent does not execute SQL; the project owner runs this manually and
-- *** records the results. Live behavioural tests are a separate checklist:
-- *** docs/0024-APPLY-INSTRUCTIONS.md (two-account live test matrix).
--
-- Expected: every section returns the documented rows. Any mismatch = STOP,
-- do not use the feed media/likes/comments features until resolved.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The three new community-feed tables exist with the expected columns
-- ----------------------------------------------------------------------------
select table_name, column_name, data_type, is_nullable
  from information_schema.columns
  where table_schema='public' and table_name in
    ('next_post_media','next_post_reactions','next_post_comments')
  order by table_name, ordinal_position;
-- Expect next_post_media: id, post_id, owner_id, storage_path, media_type,
--   caption, position, created_at  (+ the starts_with(storage_path, owner_id||'/') CHECK)
-- Expect next_post_reactions: id, post_id, user_id, reaction, created_at (+ unique post_id,user_id)
-- Expect next_post_comments: id, post_id, author_id, body, created_at, updated_at

-- 1b. Constraints on next_post_media (expect the media_type CHECK, the
--     position CHECK, the path-prefix CHECK and the unique (post_id, position)):
select conname, pg_get_constraintdef(oid) from pg_constraint
  where conrelid = 'public.next_post_media'::regclass order by conname;

-- 1c. Indexes (expect 4):
select indexname, tablename from pg_indexes where schemaname='public' and indexname in
  ('next_post_media_post_idx','next_post_media_path_idx',
   'next_post_reactions_post_idx','next_post_comments_post_idx');

-- ----------------------------------------------------------------------------
-- 2. RLS enabled AND forced on all three tables
-- ----------------------------------------------------------------------------
select c.relname as table, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname in
    ('next_post_media','next_post_reactions','next_post_comments');
-- Expect: 3 rows, rls_enabled = true, rls_forced = true for each.

-- ----------------------------------------------------------------------------
-- 3. Exact policies on the three tables (expect 10 rows with these names/cmds)
-- ----------------------------------------------------------------------------
select tablename, policyname, cmd, roles, qual from pg_policies
  where schemaname='public' and tablename in
    ('next_post_media','next_post_reactions','next_post_comments')
  order by tablename, policyname;
-- Expect:
--  next_post_media:    SELECT "NEXT active users read media of visible posts",
--                      INSERT "Authors add media to own posts",
--                      DELETE "Authors or admins delete post media"
--  next_post_reactions: SELECT "NEXT active users read reactions of visible posts",
--                      INSERT "Active users like visible posts once",
--                      DELETE "Users remove their own reaction"
--  next_post_comments: SELECT "NEXT active users read comments of visible posts",
--                      INSERT "Active users comment on visible posts",
--                      UPDATE "Authors edit own recent comments",
--                      DELETE "Authors or admins delete comments"
-- All roles = {authenticated}. Each SELECT/INSERT qual must contain
-- moderation_status = 'visible', published_at is not null, and the
-- visibility = 'public' / author_id / group-member branches (0009 predicate).

-- 3b. Spot-check the media SELECT qual contains the full 0009 predicate:
select policyname, qual from pg_policies
  where schemaname='public' and tablename='next_post_media' and cmd='SELECT';
-- Must contain: role_status='active', moderation_status='visible',
-- published_at is not null, visibility='public', author_id=(select auth.uid()),
-- visibility='group' + next_community_memberships EXISTS.

-- ----------------------------------------------------------------------------
-- 4. Grants: authenticated only, never anon (expect exactly these rows)
-- ----------------------------------------------------------------------------
select table_name, grantee, privilege_type from information_schema.role_table_grants
  where table_schema='public' and table_name in
    ('next_post_media','next_post_reactions','next_post_comments')
  order by table_name, grantee, privilege_type;
-- Expect: next_post_media {select,insert,delete} x authenticated;
--         next_post_reactions {select,insert,delete} x authenticated;
--         next_post_comments {select,insert,update,delete} x authenticated;
-- and ZERO rows with grantee='anon' (also check:)
select count(*) as anon_grants from information_schema.role_table_grants
  where table_schema='public' and grantee='anon' and table_name in
    ('next_post_media','next_post_reactions','next_post_comments');  -- expect 0

-- ----------------------------------------------------------------------------
-- 5. Private next-community-media bucket (expect exactly 1 row, public=false)
-- ----------------------------------------------------------------------------
select id, name, public, file_size_limit, allowed_mime_types from storage.buckets
  where name='next-community-media';
-- Expect: public = false, file_size_limit = 5242880,
-- allowed_mime_types = {image/jpeg,image/png,image/webp}.

-- 5b. The three storage.objects policies with their full definitions:
select policyname, cmd, roles, qual, with_check from pg_policies
  where schemaname='storage' and tablename='objects'
    and policyname in
      ('Active users read media of posts they can read',
       'Owners upload community post media',
       'Owners or admins delete community post media')
  order by policyname;
-- SELECT qual MUST contain: bucket_id = 'next-community-media',
--   m.storage_path = storage.objects.name, join to next_community_posts,
--   moderation_status='visible', published_at is not null, active profile,
--   visibility='public' / author / group-member branches.
-- INSERT with_check MUST contain: array_length(storage.foldername(name),1) = 2
--   (foldername EXCLUDES the filename), storage.filename(name) <> '',
--   foldername[1] = auth.uid()::text, active profile, post.id::text =
--   foldername[2] with post.author_id = auth.uid().
-- DELETE using MUST contain: foldername[1] = auth.uid()::text OR is_next_admin().
-- Also confirm the legacy 0024-draft policy name is gone:
select count(*) as legacy_policy from pg_policies
  where schemaname='storage' and tablename='objects'
    and policyname = 'Active users read community post media';  -- expect 0

-- ----------------------------------------------------------------------------
-- 6. Realtime publication entries (expect 3 rows)
-- ----------------------------------------------------------------------------
select pubname, schemaname, tablename from pg_publication_tables
  where pubname='supabase_realtime' and tablename in
    ('next_post_media','next_post_reactions','next_post_comments');

-- ----------------------------------------------------------------------------
-- 7. Existing report-evidence bucket and policies UNCHANGED (0024 must not
--    touch them). Compare with the pre-application script output:
-- ----------------------------------------------------------------------------
select name, public, file_size_limit, allowed_mime_types from storage.buckets
  where name='next-report-evidence';  -- expect public=false, 5242880, same mimes as before
select policyname, cmd, qual from pg_policies
  where schemaname='storage' and tablename='objects'
    and policyname in ('NEXT users upload own evidence','NEXT users read own evidence','NEXT users delete own evidence')
  order by policyname;  -- expect the same 3 policies with the same definitions as before
select count(*) as evidence_objects from storage.objects where bucket_id='next-report-evidence';

-- 7b. No 0024 statement touched next-report-evidence — confirm no new policies
--     on that bucket and no new objects in it beyond pre-application count:
select bucket_id, count(*) from storage.objects group by bucket_id order by bucket_id;

-- ----------------------------------------------------------------------------
-- 8. Existing production data preserved (compare with pre-application counts)
-- ----------------------------------------------------------------------------
select 'next_community_posts' as tbl, count(*) from public.next_community_posts
union all select 'next_community_groups', count(*) from public.next_community_groups
union all select 'next_community_memberships', count(*) from public.next_community_memberships
union all select 'community_reports', count(*) from public.community_reports
union all select 'next_proposal_votes', count(*) from public.next_proposal_votes
union all select 'storage.objects next-report-evidence', count(*) from storage.objects where bucket_id='next-report-evidence';
-- Every count must EQUAL the pre-application count (0024 only adds new tables).

-- 8b. Migrations 0001–0023 untouched: spot-check key objects still present:
select count(*) from information_schema.tables where table_schema='public'
  and table_name in ('profiles','community_reports','next_community_posts','next_community_groups',
                     'next_community_memberships','next_proposal_votes','next_proposal_report_links');
select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='next_community_posts';  -- RLS still on

-- 8c. No WELLCOME objects (must be 0 rows):
select 'table' as kind, table_name from information_schema.tables
  where table_schema in ('public','storage') and table_name ilike '%wellcome%'
union all
select 'policy', policyname from pg_policies where policyname ilike '%wellcome%'
union all
select 'bucket', name from storage.buckets where name ilike '%wellcome%';  -- expect 0 rows total

-- ============================================================================
-- After this script passes, run the two-account live test matrix in
-- docs/0024-APPLY-INSTRUCTIONS.md (upload, signed URL, visibility, denied
-- access, delete, likes, comments). Only then mark 0024 "applied+verified".
-- ============================================================================
