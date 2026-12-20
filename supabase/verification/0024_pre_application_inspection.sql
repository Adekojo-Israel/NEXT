-- ============================================================================
-- NEXT v14.36.0 — PRE-APPLICATION INSPECTION for migration
--   supabase/migrations/0024_next_community_feed.sql
-- *** READ-ONLY. Contains ONLY SELECT statements. Run it in the Supabase SQL
-- *** Editor of the DEDICATED next-nigeria project (project ref
-- *** uvzreyitzqmncfqdkzwy, https://uvzreyitzqmncfqdkzwy.supabase.co).
-- *** NEVER run this in a WELLCOME, WELLCOME HYBRID or WELLCOME TRANS project.
-- *** The agent does not execute SQL; the project owner runs this manually.
--
-- Purpose: prove the database is in the expected state BEFORE applying 0024 —
-- that 0001–0023 are applied, that NO object introduced by 0024 already
-- exists (or, if some do, exactly which, so you can decide), and that there
-- is no conflict that would make 0024 unsafe or non-idempotent.
--
-- Expected result: every "objects introduced by 0024" query returns ZERO
-- rows; every "0001–0023 present" query returns rows; the WELLCOME guard
-- returns ZERO rows. If anything else, STOP and investigate before applying.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- SECTION 0 — Project identity and safety guards (run FIRST)
-- ----------------------------------------------------------------------------
-- 0.1 Confirm you are in the right project. The SQL Editor title bar must show
--     project ref uvzreyitzqmncfqdkzwy. SQL cannot read the project ref, so
--     confirm it in the dashboard UI AND by the NEXT-specific objects below.
select current_database() as database, current_user as db_role;

-- 0.2 WELLCOME guard — must return ZERO rows. If ANY row appears, STOP:
--     you are in the wrong project.
select 'table' as kind, table_schema, table_name from information_schema.tables
  where table_schema in ('public','storage') and table_name ilike '%wellcome%'
union all
select 'policy', schemaname, policyname from pg_policies where policyname ilike '%wellcome%'
union all
select 'bucket', 'storage', name from storage.buckets where name ilike '%wellcome%'
union all
select 'function', n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where p.proname ilike '%wellcome%';

-- 0.3 NEXT project fingerprint — each query MUST return rows (proof that the
--     NEXT migrations 0001–0023 live here, i.e. this is next-nigeria):
select count(*) as profiles_table from information_schema.tables
  where table_schema='public' and table_name='profiles';
select count(*) as community_reports from information_schema.tables
  where table_schema='public' and table_name='community_reports';
select count(*) as community_posts from information_schema.tables
  where table_schema='public' and table_name='next_community_posts';
select count(*) as proposal_votes_0022 from information_schema.tables
  where table_schema='public' and table_name='next_proposal_votes';
select count(*) as proposal_links_0023 from information_schema.tables
  where table_schema='public' and table_name='next_proposal_report_links';
select count(*) as evidence_bucket from storage.buckets where name='next-report-evidence';
select count(*) as is_next_admin_fn from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='is_next_admin';

-- 0.4 Dependency columns added by 0008/0009/0010 — all MUST exist:
select column_name, data_type from information_schema.columns
  where table_schema='public' and table_name='next_community_posts'
    and column_name in ('author_id','group_id','post_type','message','area_label','moderation_status','visibility','is_anonymous','scheduled_at','published_at','background_style','created_at')
  order by column_name;
select column_name from information_schema.columns
  where table_schema='public' and table_name='next_community_memberships' order by column_name;
select column_name from information_schema.columns
  where table_schema='public' and table_name='profiles' and column_name in ('id','role','role_status','full_name')
  order by column_name;

-- ----------------------------------------------------------------------------
-- SECTION 1 — Objects introduced by 0024: ALL of these MUST return ZERO rows
-- (nothing from 0024 exists yet). Any row = a conflict to resolve first.
-- ----------------------------------------------------------------------------
-- 1.1 The three new tables
select table_name from information_schema.tables
  where table_schema='public' and table_name in
    ('next_post_media','next_post_reactions','next_post_comments');

-- 1.2 The four new indexes
select indexname, tablename from pg_indexes
  where schemaname='public' and indexname in
    ('next_post_media_post_idx','next_post_media_path_idx',
     'next_post_reactions_post_idx','next_post_comments_post_idx');

-- 1.3 The ten new table policies (names 0024 creates)
select tablename, policyname from pg_policies
  where schemaname='public' and tablename in
    ('next_post_media','next_post_reactions','next_post_comments');

-- 1.4 The storage bucket
select id, name, public, file_size_limit, allowed_mime_types from storage.buckets
  where name='next-community-media';
-- CONFLICT NOTE: if a row exists with public = true, 0024's
-- "on conflict (id) do nothing" will NOT fix it — set public=false manually
-- (update storage.buckets set public=false where name='next-community-media')
-- before/after applying, and treat the bucket as exposed until fixed.

-- 1.5 The three new storage.objects policies
select policyname, cmd, roles from pg_policies
  where schemaname='storage' and tablename='objects'
    and policyname in
      ('Active users read media of posts they can read',
       'Owners upload community post media',
       'Owners or admins delete community post media');
-- (0024 also drops the legacy name "Active users read community post media" /
--  "Owners delete own community post media" if present — list any leftovers:)
select policyname from pg_policies
  where schemaname='storage' and tablename='objects' and policyname ilike '%community post media%';

-- 1.6 Grants on the three tables (should not exist yet)
select table_name, grantee, privilege_type from information_schema.role_table_grants
  where table_schema='public' and table_name in
    ('next_post_media','next_post_reactions','next_post_comments');

-- 1.7 Realtime publication entries (0024 adds 3, guarded)
select schemaname, tablename from pg_publication_tables
  where pubname='supabase_realtime' and tablename in
    ('next_post_media','next_post_reactions','next_post_comments');

-- 1.8 Triggers on the three tables (0024 creates NONE — any row is a conflict)
select event_object_table, trigger_name from information_schema.triggers
  where event_object_schema='public' and event_object_table in
    ('next_post_media','next_post_reactions','next_post_comments');

-- 1.9 Functions created by 0024 (NONE — any row is unexpected)
select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and (p.proname ilike '%post_media%' or p.proname ilike '%feed%');

-- ----------------------------------------------------------------------------
-- SECTION 2 — Idempotency / conflict analysis of 0024 itself (informational)
-- ----------------------------------------------------------------------------
-- 0024 is written idempotently: create table/index IF NOT EXISTS, DROP POLICY
-- IF EXISTS + CREATE POLICY, ALTER TABLE ... ENABLE/FORCE RLS, REVOKE/GRANT,
-- bucket INSERT ... ON CONFLICT DO NOTHING, and a guarded realtime DO block.
-- So a re-run is safe ONLY IF sections 1.1–1.8 above return zero rows (or the
-- existing objects match 0024 exactly). Check the 0009 read policy exists
-- (0024's predicates copy it):
select policyname, cmd, qual from pg_policies
  where schemaname='public' and tablename='next_community_posts' and cmd='SELECT';

-- 2.1 Existing production data must be preserved — record counts BEFORE
-- applying (compare with the post-application script):
select 'next_community_posts' as tbl, count(*) from public.next_community_posts
union all select 'next_community_groups', count(*) from public.next_community_groups
union all select 'next_community_memberships', count(*) from public.next_community_memberships
union all select 'community_reports', count(*) from public.community_reports
union all select 'next_proposal_votes', count(*) from public.next_proposal_votes
union all select 'storage.objects next-report-evidence', count(*) from storage.objects where bucket_id='next-report-evidence';

-- 2.2 Existing report-evidence bucket + policies (must be exactly these after 0024 too):
select name, public, file_size_limit, allowed_mime_types from storage.buckets where name='next-report-evidence';
select policyname, cmd from pg_policies where schemaname='storage' and tablename='objects'
  and policyname in ('NEXT users upload own evidence','NEXT users read own evidence','NEXT users delete own evidence')
  order by policyname;

-- ============================================================================
-- VERDICT: apply 0024 ONLY IF section 0.2 = 0 rows, section 0.3 all > 0,
-- 0.4 shows all dependency columns, and sections 1.1–1.9 = 0 rows.
-- Then follow docs/0024-APPLY-INSTRUCTIONS.md and afterwards run
-- supabase/verification/0024_post_application_verification.sql.
-- ============================================================================
