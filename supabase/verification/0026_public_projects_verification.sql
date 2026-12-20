-- ============================================================================
-- NEXT v14.37.0 — POST-APPLICATION VERIFICATION for migration
--   supabase/migrations/0026_next_public_projects.sql
-- *** READ-ONLY (SELECTs only). Run AFTER applying 0026 in the SQL Editor of
-- *** the dedicated next-nigeria project only (ref uvzreyitzqmncfqdkzwy).
-- *** Never run in a WELLCOME / WELLCOME HYBRID / WELLCOME TRANS project.
-- *** The agent does not execute SQL; the owner runs this manually.
--
-- Every query is ASSERTION-STYLE: each returns named boolean/count columns
-- whose EXPECTED value is stated in the comment. Any mismatch = STOP.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tables exist; RLS enabled AND forced on both (expect 2 rows, all true).
-- ----------------------------------------------------------------------------
select c.relname,
  c.relrowsecurity     as rls_enabled,   -- expect true
  c.relforcerowsecurity as rls_forced    -- expect true
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('next_public_projects','next_project_updates')
  order by c.relname;
-- expect: next_project_updates t/t, next_public_projects t/t

-- ----------------------------------------------------------------------------
-- 2. Policies (expect exactly the intended set; counts below).
-- ----------------------------------------------------------------------------
select tablename, cmd, count(*) as policies from pg_policies
  where schemaname = 'public'
    and tablename in ('next_public_projects','next_project_updates')
  group by tablename, cmd order by tablename, cmd;
-- expect: next_project_updates: DELETE 1, INSERT 1, SELECT 1 (NO UPDATE);
--         next_public_projects: DELETE 2, INSERT 1, SELECT 1, UPDATE 2
-- assertion form (expect true, true, true, true, true).
-- NOTE (v14.38.0): policy expressions are compared SEMANTICALLY, not by exact
-- formatting — pg stores the expression text as written (including line
-- breaks), so every policy-text match normalizes whitespace first with
-- regexp_replace(expr, '\s+', ' ', 'g'). The policies themselves are correct
-- and must NOT be rewritten to satisfy a formatting-sensitive assertion.
select
  (select count(*) from pg_policies where schemaname='public' and tablename='next_project_updates' and cmd='UPDATE') = 0
    as updates_has_no_update_policy,
  (select count(*) from pg_policies where schemaname='public' and tablename='next_public_projects' and cmd='UPDATE'
     and policyname='Owners edit own project details'
     and regexp_replace(with_check, '\s+', ' ', 'g') ilike '%status = (select p.status from public.next_public_projects p where p.id = next_public_projects.id)%') = 1
    as owner_update_pins_status,
  (select count(*) from pg_policies where schemaname='public' and tablename='next_public_projects' and cmd='UPDATE'
     and policyname='NEXT admins update projects' and regexp_replace(using_expression, '\s+', ' ', 'g') ilike '%is_next_admin()%') = 1
    as admin_update_policy_present,
  (select count(*) from pg_policies where schemaname='public' and tablename='next_project_updates' and cmd='INSERT'
     and regexp_replace(with_check, '\s+', ' ', 'g') ilike '%kind = ''update''%') = 1
    as client_inserts_pinned_to_kind_update,
  (select count(*) from pg_policies where schemaname='public' and tablename='next_public_projects' and cmd='INSERT'
     and regexp_replace(with_check, '\s+', ' ', 'g') ilike '%status = ''announced''%') = 1
    as insert_pinned_to_announced;
-- expect: true, true, true, true, true

-- ----------------------------------------------------------------------------
-- 3. Grants (expect: authenticated holds the intended privileges; anon none;
--    NO update grant on next_project_updates).
-- ----------------------------------------------------------------------------
select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
from information_schema.table_privileges
  where table_schema='public' and table_name in ('next_public_projects','next_project_updates')
  group by table_name, grantee order by table_name, grantee;
-- expect: next_project_updates authenticated: DELETE,INSERT,SELECT (no UPDATE);
--         next_public_projects authenticated: DELETE,INSERT,SELECT,UPDATE; anon: no rows
select
  (select count(*) from information_schema.table_privileges
     where table_schema='public' and table_name='next_project_updates'
       and privilege_type='UPDATE') = 0 as updates_no_update_grant,
  (select count(*) from information_schema.table_privileges
     where table_schema='public' and table_name in ('next_public_projects','next_project_updates')
       and grantee='anon') = 0 as anon_no_grants,
  (select count(*) from information_schema.table_privileges
     where table_schema='public' and table_name='next_public_projects'
       and grantee='authenticated' and privilege_type in ('SELECT','INSERT','UPDATE','DELETE')) = 4
    as projects_full_crud_for_authenticated;
-- expect: true, true, true

-- ----------------------------------------------------------------------------
-- 4. Triggers exist (expect 2 rows).
-- ----------------------------------------------------------------------------
select event_object_table as table_name, trigger_name from information_schema.triggers
  where event_object_schema='public'
    and event_object_table in ('next_public_projects','next_project_updates')
  order by 1,2;
-- expect: next_public_projects: next_project_status_change_trigger, next_project_updated_at_trigger

-- ----------------------------------------------------------------------------
-- 5. Realtime publication (expect 2 rows; guarded add — 0 if the publication
--    is absent is also acceptable, note it).
-- ----------------------------------------------------------------------------
select schemaname, tablename from pg_publication_tables
  where pubname='supabase_realtime' and schemaname='public'
    and tablename in ('next_public_projects','next_project_updates')
  order by tablename;
-- expect: next_project_updates, next_public_projects

-- ----------------------------------------------------------------------------
-- 6. Effective privileges (expect as stated).
-- ----------------------------------------------------------------------------
select
  has_table_privilege('authenticated','public.next_public_projects','SELECT')  as auth_select_projects,   -- true
  has_table_privilege('authenticated','public.next_public_projects','INSERT')  as auth_insert_projects,   -- true
  has_table_privilege('authenticated','public.next_public_projects','UPDATE')  as auth_update_projects,   -- true (RLS pins owner status)
  has_table_privilege('authenticated','public.next_project_updates','SELECT')  as auth_select_updates,    -- true
  has_table_privilege('authenticated','public.next_project_updates','INSERT')  as auth_insert_updates,    -- true
  has_table_privilege('authenticated','public.next_project_updates','UPDATE')  as auth_update_updates,    -- false (append-only)
  has_table_privilege('anon','public.next_public_projects','SELECT')           as anon_select_projects,    -- false
  has_table_privilege('anon','public.next_project_updates','SELECT')           as anon_select_updates,     -- false
  has_table_privilege('service_role','public.next_public_projects','UPDATE')   as service_role_keeps_update; -- true
-- expect: true, true, true, true, true, false, false, false, true

-- ----------------------------------------------------------------------------
-- 7. Existing feed/comment hardening from 0025 is still in place (expect true).
-- ----------------------------------------------------------------------------
select
  (select count(*) from information_schema.table_privileges
     where table_schema='public' and table_name='next_post_comments'
       and grantee='authenticated' and privilege_type='UPDATE') = 0
    as no_table_level_update_on_comments,
  (select count(*) from information_schema.column_privileges
     where table_schema='public' and table_name='next_post_comments'
       and grantee='authenticated' and privilege_type='UPDATE'
       and column_name in ('body','updated_at')) = 2
    as comment_update_only_body_updated_at,
  (select relrowsecurity and relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relname='next_post_comments') as comment_rls_still_forced;
-- expect: true, true, true

-- ----------------------------------------------------------------------------
-- 8. WELLCOME isolation guard (expect 0 rows total).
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
-- see docs/0026-APPLY-INSTRUCTIONS.md): as an active user, INSERT a project
-- succeeds with status 'announced'; an owner UPDATE that tries to set
-- status='completed' is denied by RLS; an UPDATE of title/progress succeeds;
-- an INSERT into next_project_updates with kind='status_change' is denied;
-- a normal update note succeeds; admin status change succeeds and appends a
-- status_change timeline row.
-- ============================================================================
