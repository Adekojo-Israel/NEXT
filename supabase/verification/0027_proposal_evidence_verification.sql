-- ============================================================================
-- NEXT v14.39.0 — POST-APPLICATION VERIFICATION for migration
--   supabase/migrations/0027_next_proposal_evidence.sql
-- *** READ-ONLY (SELECTs only). Run AFTER applying 0027 in the SQL Editor of
-- *** the dedicated next-nigeria project only (ref uvzreyitzqmncfqdkzwy).
-- *** Never run in a WELLCOME / WELLCOME HYBRID / WELLCOME TRANS project.
-- *** The agent does not execute SQL; the owner runs this manually.
--
-- Every query is ASSERTION-STYLE: each returns named boolean/count columns
-- whose EXPECTED value is stated in the comment. Any mismatch = STOP.
-- Policy expressions are compared SEMANTICALLY (whitespace-normalized), not
-- by exact formatting (v14.38.0 lesson from 0026).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Bucket exists and is PRIVATE with the intended limits (expect true x4).
-- ----------------------------------------------------------------------------
select
  (select count(*) from storage.buckets where id='next-proposal-evidence') = 1 as bucket_exists,
  (select public from storage.buckets where id='next-proposal-evidence') = false as bucket_private,          -- expect true
  (select file_size_limit from storage.buckets where id='next-proposal-evidence') = 5242880 as size_limit_5mb, -- expect true
  (select allowed_mime_types from storage.buckets where id='next-proposal-evidence')
    = array['image/jpeg','image/png','image/webp']::text[] as mime_allowlist;                                  -- expect true
-- expect: true, true, true, true

-- ----------------------------------------------------------------------------
-- 2. Storage policies on the new bucket (expect 3 rows; names + semantics).
-- ----------------------------------------------------------------------------
select policyname, cmd from pg_policies
  where schemaname='storage' and tablename='objects' and policyname ilike '%proposal evidence%'
  order by policyname;
-- expect 3 rows: delete / insert / select "…proposal evidence…"
select
  (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
     and policyname ilike '%proposal evidence%' and cmd='INSERT'
     and regexp_replace(with_check,'\s+',' ','g') ilike '%bucket_id = ''next-proposal-evidence''%foldername(name))[1] = (select auth.uid())%') = 1
    as upload_owner_folder_pinned,
  (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
     and policyname ilike '%proposal evidence%' and cmd='SELECT'
     and regexp_replace(using_expression,'\s+',' ','g') ilike '%is_next_admin()%') = 1
    as read_owner_or_admin,
  (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
     and policyname ilike '%report evidence%') = 3
    as report_evidence_bucket_policies_untouched;   -- expect true (0001 policies still exactly 3)
-- expect: true, true, true

-- ----------------------------------------------------------------------------
-- 3. Table exists; RLS enabled AND forced (expect t/t).
-- ----------------------------------------------------------------------------
select c.relname, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced  -- expect true, true
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname='public' and c.relname='next_proposal_evidence';

-- ----------------------------------------------------------------------------
-- 4. Table policies (expect: SELECT 1, INSERT 1, DELETE 1, NO UPDATE).
-- ----------------------------------------------------------------------------
select cmd, count(*) from pg_policies
  where schemaname='public' and tablename='next_proposal_evidence'
  group by cmd order by cmd;
-- expect: DELETE 1, INSERT 1, SELECT 1 (no UPDATE row)
select
  (select count(*) from pg_policies where schemaname='public' and tablename='next_proposal_evidence' and cmd='UPDATE') = 0
    as no_update_policy,
  (select count(*) from pg_policies where schemaname='public' and tablename='next_proposal_evidence' and cmd='INSERT'
     and regexp_replace(with_check,'\s+',' ','g') ilike '%pr.owner_id = (select auth.uid())%') = 1
    as insert_owner_only,
  (select count(*) from pg_policies where schemaname='public' and tablename='next_proposal_evidence' and cmd='SELECT'
     and regexp_replace(using_expression,'\s+',' ','g') ilike '%pr.status <> ''draft''%') = 1
    as select_mirrors_proposal_visibility,
  (select count(*) from pg_policies where schemaname='public' and tablename='next_proposal_evidence' and cmd='DELETE'
     and regexp_replace(using_expression,'\s+',' ','g') ilike '%is_next_admin()%') = 1
    as delete_owner_or_admin;
-- expect: true, true, true, true

-- ----------------------------------------------------------------------------
-- 5. Grants (expect true x3): authenticated select/insert/delete only,
--    no anon, no UPDATE.
-- ----------------------------------------------------------------------------
select
  (select count(*) from information_schema.table_privileges
     where table_schema='public' and table_name='next_proposal_evidence'
       and grantee='authenticated' and privilege_type in ('SELECT','INSERT','DELETE')) = 3
    as auth_select_insert_delete,
  (select count(*) from information_schema.table_privileges
     where table_schema='public' and table_name='next_proposal_evidence' and privilege_type='UPDATE') = 0
    as no_update_grant,
  (select count(*) from information_schema.table_privileges
     where table_schema='public' and table_name='next_proposal_evidence' and grantee='anon') = 0
    as anon_no_grants;
-- expect: true, true, true

-- ----------------------------------------------------------------------------
-- 6. Effective privileges (expect as stated).
-- ----------------------------------------------------------------------------
select
  has_table_privilege('authenticated','public.next_proposal_evidence','SELECT') as auth_select,   -- true
  has_table_privilege('authenticated','public.next_proposal_evidence','INSERT') as auth_insert,   -- true
  has_table_privilege('authenticated','public.next_proposal_evidence','DELETE') as auth_delete,   -- true
  has_table_privilege('authenticated','public.next_proposal_evidence','UPDATE') as auth_update,   -- false (immutable)
  has_table_privilege('anon','public.next_proposal_evidence','SELECT') as anon_select,            -- false
  has_table_privilege('service_role','public.next_proposal_evidence','DELETE') as service_role_delete; -- true
-- expect: true, true, true, false, false, true

-- ----------------------------------------------------------------------------
-- 7. Realtime publication (expect 1 row).
-- ----------------------------------------------------------------------------
select tablename from pg_publication_tables
  where pubname='supabase_realtime' and schemaname='public' and tablename='next_proposal_evidence';
-- expect: next_proposal_evidence

-- ----------------------------------------------------------------------------
-- 8. Regression: 0025/0026 hardening still in place; report bucket untouched
--    (expect true x5).
-- ----------------------------------------------------------------------------
select
  (select count(*) from information_schema.table_privileges
     where table_schema='public' and table_name='next_post_comments'
       and grantee='authenticated' and privilege_type='UPDATE') = 0 as comments_no_table_update,
  (select count(*) from information_schema.column_privileges
     where table_schema='public' and table_name='next_post_comments'
       and grantee='authenticated' and privilege_type='UPDATE'
       and column_name in ('body','updated_at')) = 2 as comments_body_updated_at_only,
  (select count(*) from pg_policies where schemaname='public' and tablename='next_project_updates' and cmd='UPDATE') = 0
    as project_updates_still_append_only,
  (select count(*) from storage.buckets where id='next-report-evidence' and public = false) = 1
    as report_bucket_still_private,
  (select relrowsecurity and relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relname='next_community_proposals') as proposals_rls_still_forced;
-- expect: true, true, true, true, true

-- ----------------------------------------------------------------------------
-- 9. WELLCOME isolation guard (expect 0 rows total).
-- ----------------------------------------------------------------------------
select 'table' as kind, table_name from information_schema.tables
  where table_schema in ('public','storage') and table_name ilike '%wellcome%'
union all
select 'policy', policyname from pg_policies where policyname ilike '%wellcome%'
union all
select 'bucket', name from storage.buckets where name ilike '%wellcome%';
-- expect: 0 rows

-- ============================================================================
-- Live behavioural checks (manual, one transaction ended by a full ROLLBACK,
-- each expected error wrapped in its own SAVEPOINT / ROLLBACK TO SAVEPOINT —
-- see docs/0027-APPLY-INSTRUCTIONS.md): as the proposal owner within a rolled-
-- back transaction, INSERT metadata with owner folder path succeeds; a non-
-- owner INSERT is denied by RLS; UPDATE on the metadata table is denied with
-- 42501 (no UPDATE grant); DELETE own row allowed; anon SELECT denied.
-- ============================================================================
