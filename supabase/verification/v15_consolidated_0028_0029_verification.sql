-- ============================================================================
-- NEXT v15.0.0 — v15-LEVEL CONSOLIDATED POST-APPLICATION VERIFICATION
-- Runs the corrected 0028 verification AND the 0029 verification as ONE
-- single result table (component | check_name | expected | actual | status).
--
-- *** READ-ONLY (SELECTs only). ***
-- *** Run AFTER 0028 and 0029 were applied, in the SQL Editor of the
-- *** dedicated next-nigeria project only (ref uvzreyitzqmncfqdkzwy).
-- *** Never run in a WELLCOME / WELLCOME HYBRID / WELLCOME TRANS project.
-- *** The agent does not execute SQL; the owner runs this manually.
--
-- status = PASS (actual = expected), FAIL (mismatch — STOP and inspect),
--          or NOT VERIFIED (live behaviour SQL alone cannot prove).
-- component values are prefixed '0028/…' and '0029/…'.
-- The two per-migration files remain the source of truth; this file is a
-- mechanical wrapper around them (generated from those exact files) so the
-- whole v15.0.0 surface verifies with ONE result grid.
-- Policy-expression checks use deparse-robust regexes (~*): PostgreSQL may
-- store 'auth.uid()' subselects deparsed as 'SELECT auth.uid() AS uid'.
-- ============================================================================

select '0028/' || component as component, check_name, expected, actual, status from (
with c(component, check_name, expected, actual) as (
  -- ---- 1. Tables exist ------------------------------------------------------
  select 'schema', 'table next_incidents exists', 'exists',
    coalesce((select 'exists' from information_schema.tables where table_schema='public' and table_name='next_incidents'), 'missing')
  union all
  select 'schema', 'table next_incident_reports exists', 'exists',
    coalesce((select 'exists' from information_schema.tables where table_schema='public' and table_name='next_incident_reports'), 'missing')
  union all
  select 'schema', 'table next_incident_updates exists', 'exists',
    coalesce((select 'exists' from information_schema.tables where table_schema='public' and table_name='next_incident_updates'), 'missing')
  union all
  select 'schema', 'table next_incident_follows exists', 'exists',
    coalesce((select 'exists' from information_schema.tables where table_schema='public' and table_name='next_incident_follows'), 'missing')
  -- ---- 2. RLS enabled AND forced on all four ----------------------------------
  union all
  select 'rls', 'next_incidents rls enabled+forced', 'true,true',
    (select c.relrowsecurity::text || ',' || c.relforcerowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='next_incidents')
  union all
  select 'rls', 'next_incident_reports rls enabled+forced', 'true,true',
    (select c.relrowsecurity::text || ',' || c.relforcerowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='next_incident_reports')
  union all
  select 'rls', 'next_incident_updates rls enabled+forced', 'true,true',
    (select c.relrowsecurity::text || ',' || c.relforcerowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='next_incident_updates')
  union all
  select 'rls', 'next_incident_follows rls enabled+forced', 'true,true',
    (select c.relrowsecurity::text || ',' || c.relforcerowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='next_incident_follows')
  -- ---- 3. Lifecycle constraint + status default ------------------------------
  union all
  select 'next_incidents', 'lifecycle check constraint present', 'true',
    (select (count(*) = 1)::text from pg_constraint con join pg_class c on c.oid=con.conrelid
      where c.relname='next_incidents' and con.contype='c'
        and pg_get_constraintdef(con.oid) ilike '%submitted%under_review%confirmed%in_progress%resolved%reopened%')
  union all
  select 'next_incidents', 'status default is submitted', '''submitted''::text',
    coalesce((select pg_get_expr(adbin,adrelid) from pg_attrdef d join pg_attribute a on a.attrelid=d.adrelid and a.attnum=d.adnum
      where d.adrelid='public.next_incidents'::regclass and a.attname='status'), 'none')
  -- ---- 4. Policy counts per table/cmd (final: incidents 3, links 3, updates 2, follows 3) ----
  union all
  select 'policies', 'next_incidents policy count (SELECT/INSERT/UPDATE)', '3',
    (select count(*)::text from pg_policies where schemaname='public' and tablename='next_incidents')
  union all
  select 'policies', 'next_incidents has NO delete policy', 'true',
    (select (count(*) = 0)::text from pg_policies where schemaname='public' and tablename='next_incidents' and cmd='DELETE')
  union all
  select 'policies', 'next_incident_reports policy count (SELECT/INSERT/DELETE)', '3',
    (select count(*)::text from pg_policies where schemaname='public' and tablename='next_incident_reports')
  union all
  select 'policies', 'next_incident_updates policy count (SELECT/INSERT only)', '2',
    (select count(*)::text from pg_policies where schemaname='public' and tablename='next_incident_updates')
  union all
  select 'policies', 'next_incident_updates has NO update policy (append-only)', 'true',
    (select (count(*) = 0)::text from pg_policies where schemaname='public' and tablename='next_incident_updates' and cmd='UPDATE')
  union all
  select 'policies', 'next_incident_updates has NO delete policy (append-only)', 'true',
    (select (count(*) = 0)::text from pg_policies where schemaname='public' and tablename='next_incident_updates' and cmd='DELETE')
  union all
  select 'policies', 'next_incident_follows policy count (SELECT/INSERT/DELETE)', '3',
    (select count(*)::text from pg_policies where schemaname='public' and tablename='next_incident_follows')
  -- ---- 5. Policy semantics (whitespace-normalized qual / with_check) ----------
  union all
  select 'policies', 'incident INSERT pins status = submitted (clients never send a decided status)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incidents' and cmd='INSERT'
      and coalesce(with_check,'') ~* 'status\s*=\s*''submitted''')
  union all
  select 'policies', 'incident INSERT requires a NEXT admin (is_next_admin())', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incidents' and cmd='INSERT'
      and coalesce(with_check,'') ~* 'is_next_admin\(\)')
  union all
  select 'policies', 'incident INSERT pins created_by = auth.uid() (deparse-robust: tolerates SELECT auth.uid() AS uid)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incidents' and cmd='INSERT'
      and coalesce(with_check,'') ~* 'created_by\s*=\s*\(?\s*(select\s+)?auth\.uid\(\)')
  union all
  select 'policies', 'incident UPDATE is admin-only with NO self-referencing subquery (42P17)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incidents' and cmd='UPDATE'
      and regexp_replace(with_check,'\s+',' ','g') ilike '%is_next_admin()%'
      and position('from public.next_incidents' in regexp_replace(coalesce(with_check,''),'\s+',' ','g')) = 0)
  union all
  select 'policies', 'no self-referencing policy on any of the 4 tables', 'true',
    (select (count(*) = 0)::text from pg_policies p where p.schemaname='public' and p.tablename like 'next_incident%'
      and (p.qual ilike '%from public.' || p.tablename || '%' or p.with_check ilike '%from public.' || p.tablename || '%'))
  union all
  select 'policies', 'update INSERT pins kind = update (timeline entries are always updates)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incident_updates' and cmd='INSERT'
      and coalesce(with_check,'') ~* 'kind\s*=\s*''update''')
  union all
  select 'policies', 'update INSERT requires a NEXT admin (is_next_admin())', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incident_updates' and cmd='INSERT'
      and coalesce(with_check,'') ~* 'is_next_admin\(\)')
  union all
  select 'policies', 'update INSERT pins author_id = auth.uid() (deparse-robust)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incident_updates' and cmd='INSERT'
      and coalesce(with_check,'') ~* 'author_id\s*=\s*\(?\s*(select\s+)?auth\.uid\(\)')
  union all
  select 'policies', 'link SELECT requires an active profile (role_status = active)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incident_reports' and cmd='SELECT'
      and coalesce(qual,'') ~* 'role_status\s*=\s*''active''')
  union all
  select 'policies', 'link SELECT requires linked report location_privacy = general', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incident_reports' and cmd='SELECT'
      and coalesce(qual,'') ~* 'location_privacy\s*=\s*''general''')
  union all
  select 'policies', 'link SELECT allows the report owner (owner_id = auth.uid(), deparse-robust)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incident_reports' and cmd='SELECT'
      and coalesce(qual,'') ~* 'owner_id\s*=\s*\(?\s*(select\s+)?auth\.uid\(\)')
  union all
  select 'policies', 'link SELECT allows NEXT admins (is_next_admin())', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incident_reports' and cmd='SELECT'
      and coalesce(qual,'') ~* 'is_next_admin\(\)')
  union all
  select 'policies', 'link INSERT/DELETE admin-only (link/unlink)', 'true',
    (select ((select count(*) from pg_policies where schemaname='public' and tablename='next_incident_reports' and cmd='INSERT'
        and regexp_replace(with_check,'\s+',' ','g') ilike '%is_next_admin()%') = 1
      and (select count(*) from pg_policies where schemaname='public' and tablename='next_incident_reports' and cmd='DELETE'
        and regexp_replace(qual,'\s+',' ','g') ilike '%is_next_admin()%') = 1)::text)
  union all
  select 'policies', 'follows SELECT is own-rows only (user_id = auth.uid(), deparse-robust)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incident_follows' and cmd='SELECT'
      and coalesce(qual,'') ~* 'user_id\s*=\s*\(?\s*(select\s+)?auth\.uid\(\)')
  union all
  select 'policies', 'follows INSERT pins user_id = auth.uid() (deparse-robust)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incident_follows' and cmd='INSERT'
      and coalesce(with_check,'') ~* 'user_id\s*=\s*\(?\s*(select\s+)?auth\.uid\(\)')
  union all
  select 'policies', 'follows DELETE is own-rows only (user_id = auth.uid(), deparse-robust)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_incident_follows' and cmd='DELETE'
      and coalesce(qual,'') ~* 'user_id\s*=\s*\(?\s*(select\s+)?auth\.uid\(\)')
  union all
  select 'grants', 'no anon grants on any next_incident% table', 'true',
    (select (count(*) = 0)::text from information_schema.table_privileges
      where table_schema='public' and table_name like 'next_incident%' and grantee='anon')
  union all
  select 'grants', 'next_incidents authenticated SELECT+INSERT, no table-level UPDATE/DELETE', '2,0,0',
    (select
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_incidents' and grantee='authenticated' and privilege_type in ('SELECT','INSERT'))::text || ',' ||
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_incidents' and grantee='authenticated' and privilege_type='UPDATE')::text || ',' ||
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_incidents' and grantee='authenticated' and privilege_type='DELETE')::text)
  union all
  select 'grants', 'next_incident_updates authenticated SELECT+INSERT, no UPDATE/DELETE', '2,0,0',
    (select
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_incident_updates' and grantee='authenticated' and privilege_type in ('SELECT','INSERT'))::text || ',' ||
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_incident_updates' and grantee='authenticated' and privilege_type='UPDATE')::text || ',' ||
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_incident_updates' and grantee='authenticated' and privilege_type='DELETE')::text)
  union all
  select 'grants', 'next_incident_reports authenticated SELECT/INSERT/DELETE', '3',
    (select count(*)::text from information_schema.table_privileges where table_schema='public' and table_name='next_incident_reports' and grantee='authenticated' and privilege_type in ('SELECT','INSERT','DELETE'))
  union all
  select 'grants', 'next_incident_follows authenticated SELECT/INSERT/DELETE', '3',
    (select count(*)::text from information_schema.table_privileges where table_schema='public' and table_name='next_incident_follows' and grantee='authenticated' and privilege_type in ('SELECT','INSERT','DELETE'))
  -- ---- 7. Column-level UPDATE grants (has_column_privilege) --------------------
  union all
  select 'column-grants', 'UPDATE granted on the 7 editable columns', 'true,true,true,true,true,true,true',
    (select string_agg(has_column_privilege('authenticated','public.next_incidents',col,'UPDATE')::text, ',' order by col) from unnest(array['title','description','category','state','lga','community','status']) as col)
  union all
  select 'column-grants', 'NO UPDATE on immutable columns (id,reference_code,created_by,created_at,updated_at,resolved_at)', 'false,false,false,false,false,false',
    (select string_agg(has_column_privilege('authenticated','public.next_incidents',col,'UPDATE')::text, ',' order by col) from unnest(array['id','reference_code','created_by','created_at','updated_at','resolved_at']) as col)
  union all
  select 'column-grants', 'column_privileges shows exactly 7 UPDATE rows', '7',
    (select count(*)::text from information_schema.column_privileges where table_schema='public' and table_name='next_incidents' and grantee='authenticated' and privilege_type='UPDATE')
  -- ---- 8. Triggers / SECURITY DEFINER functions --------------------------------
  union all
  select 'triggers', 'both triggers on next_incidents', '2',
    (select count(*)::text from pg_trigger where tgrelid='public.next_incidents'::regclass and not tgisinternal)
  union all
  select 'triggers', 'status_change recorder is security definer with auth.uid()', 'true',
    (select (p.prosecdef and position('auth.uid()' in pg_get_functiondef(p.oid)) > 0)::text from pg_proc p where p.proname='next_record_incident_status_change')
  union all
  select 'functions', 'updated_at trigger is security definer (column-grant safe)', 'true',
    (select p.prosecdef::text from pg_proc p where p.proname='set_next_incident_updated_at')
  union all
  select 'functions', 'both functions have fixed search_path', 'true',
    (select (count(*) = 2)::text from pg_proc p where p.proname in ('set_next_incident_updated_at','next_record_incident_status_change') and p.proconfig is not null)
  union all
  select 'functions', 'no EXECUTE for public on the two functions', 'true',
    (select (count(*) = 0)::text from information_schema.routine_privileges where routine_schema='public' and routine_name in ('set_next_incident_updated_at','next_record_incident_status_change') and grantee='public' and privilege_type='EXECUTE')
  -- ---- 9. Realtime publication: exactly 3 tables, follows excluded ------------
  union all
  select 'realtime', 'published next_incident% tables', '3',
    (select count(*)::text from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename like 'next_incident%')
  union all
  select 'realtime', 'next_incident_follows NOT published', 'true',
    (select (count(*) = 0)::text from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='next_incident_follows')
  -- ---- 10. Regression: 0001–0027 objects untouched ---------------------------
  union all
  select 'regression', 'evidence buckets still private (all 3 named buckets: next-report-evidence, next-community-media, next-proposal-evidence)', '3',
    (select count(*)::text from storage.buckets where id in ('next-report-evidence','next-community-media','next-proposal-evidence') and public=false)
  union all
  select 'regression', 'community_reports policies intact (>=4)', 'true',
    (select (count(*) >= 4)::text from pg_policies where schemaname='public' and tablename='community_reports')
  union all
  select 'regression', 'next_proposal_evidence RLS still forced', 'true,true',
    (select c.relrowsecurity::text || ',' || c.relforcerowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='next_proposal_evidence')
  union all
  select 'regression', 'project admin update policies intact', '2',
    (select count(*)::text from pg_policies where schemaname='public' and tablename='next_public_projects' and cmd='UPDATE')
  union all
  select 'regression', 'project updates still append-only (no UPDATE grant)', 'true',
    (select (count(*) = 0)::text from information_schema.table_privileges where table_schema='public' and table_name='next_project_updates' and grantee='authenticated' and privilege_type='UPDATE')
  union all
  select 'regression', 'report status history trigger intact', 'true',
    (select (count(*) = 1)::text from pg_trigger where tgrelid='public.community_reports'::regclass and tgname='next_report_status_history_trigger')
  -- ---- 11. WELLCOME isolation guard --------------------------------------------
  union all
  select 'isolation', 'no WELLCOME-named objects in this project', '0',
    (
      (select count(*) from information_schema.tables
       where table_schema = 'public' and table_name ilike '%wellcome%')
      +
      (select count(*) from pg_policies
       where policyname ilike '%wellcome%')
      +
      (select count(*) from storage.buckets
       where name ilike '%wellcome%')
      +
      (select count(*) from pg_trigger
       where tgname ilike '%wellcome%')
    )::text
  -- ---- 12. Live behaviour: NOT VERIFIED by SQL alone ---------------------------
  union all
  select 'live-behaviour', 'admin can create incident, link reports, post update, change status (trigger appends status_change)', 'NOT VERIFIED', 'NOT VERIFIED'
  union all
  select 'live-behaviour', 'non-admin writes denied 42501; timeline UPDATE/DELETE denied; incident DELETE denied; SET created_by denied; anon SELECT denied', 'NOT VERIFIED', 'NOT VERIFIED'
  union all
  select 'live-behaviour', 'repeated follow succeeds via 23505 without UPDATE privilege; unfollow works', 'NOT VERIFIED', 'NOT VERIFIED'
  union all
  select 'live-behaviour', 'private-location report not visible through incident links', 'NOT VERIFIED', 'NOT VERIFIED'
)
select component, check_name, expected, actual,
  case
    when expected = 'NOT VERIFIED' then 'NOT VERIFIED'
    when actual = expected then 'PASS'
    else 'FAIL'
  end as status
from c
) as v15_0028
union all
select '0029/' || component as component, check_name, expected, actual, status from (
with c(component, check_name, expected, actual) as (
  -- ---- 1. Tables exist ------------------------------------------------------
  select 'schema', 'table next_health_requests exists', 'exists',
    coalesce((select 'exists' from information_schema.tables where table_schema='public' and table_name='next_health_requests'), 'missing')
  union all
  select 'schema', 'table next_health_request_history exists', 'exists',
    coalesce((select 'exists' from information_schema.tables where table_schema='public' and table_name='next_health_request_history'), 'missing')
  union all
  select 'schema', 'table next_learning_lessons exists', 'exists',
    coalesce((select 'exists' from information_schema.tables where table_schema='public' and table_name='next_learning_lessons'), 'missing')
  -- ---- 2. RLS enabled AND forced --------------------------------------------
  union all
  select 'rls', 'next_health_requests rls enabled+forced', 'true,true',
    (select c.relrowsecurity::text || ',' || c.relforcerowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='next_health_requests')
  union all
  select 'rls', 'next_health_request_history rls enabled+forced', 'true,true',
    (select c.relrowsecurity::text || ',' || c.relforcerowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='next_health_request_history')
  union all
  select 'rls', 'next_learning_lessons rls enabled+forced', 'true,true',
    (select c.relrowsecurity::text || ',' || c.relforcerowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='next_learning_lessons')
  -- ---- 3. Policies ----------------------------------------------------------
  union all
  select 'policies', 'health_requests policy count (SELECT/INSERT/UPDATE x2 = 4, no DELETE)', '4',
    (select count(*)::text from pg_policies where schemaname='public' and tablename='next_health_requests')
  union all
  select 'policies', 'health_requests has NO delete policy', 'true',
    (select (count(*) = 0)::text from pg_policies where schemaname='public' and tablename='next_health_requests' and cmd='DELETE')
  union all
  select 'policies', 'health_requests read is owner-only (requester_id = auth.uid(), deparse-robust)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_health_requests' and cmd='SELECT'
      and coalesce(qual,'') ~* 'requester_id\s*=\s*\(?\s*(select\s+)?auth\.uid\(\)')
  union all
  select 'policies', 'health_requests read also allows NEXT admins (is_next_admin())', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_health_requests' and cmd='SELECT'
      and coalesce(qual,'') ~* 'is_next_admin\(\)')
  union all
  select 'policies', 'health_requests INSERT pins status = submitted', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_health_requests' and cmd='INSERT'
      and coalesce(with_check,'') ~* 'status\s*=\s*''submitted''')
  union all
  select 'policies', 'health_requests INSERT pins requester_id = auth.uid() (deparse-robust)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_health_requests' and cmd='INSERT'
      and coalesce(with_check,'') ~* 'requester_id\s*=\s*\(?\s*(select\s+)?auth\.uid\(\)')
  union all
  select 'policies', 'citizen UPDATE cannot advance lifecycle (new status limited to submitted/cancelled)', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_health_requests' and cmd='UPDATE'
      and coalesce(with_check,'') ~* 'status'
      and coalesce(with_check,'') ~* '''submitted'''
      and coalesce(with_check,'') ~* '''cancelled'''
      and position('from public.next_health_requests' in regexp_replace(coalesce(with_check,''),'\s+',' ','g')) = 0)
  union all
  select 'policies', 'admin UPDATE policy present, no self-reference', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_health_requests' and cmd='UPDATE'
      and policyname = 'NEXT admins update health requests'
      and position('from public.next_health_requests' in regexp_replace(coalesce(with_check,''),'\s+',' ','g')) = 0)
  union all
  select 'policies', 'history has SELECT only (no INSERT/UPDATE/DELETE policy)', '1',
    (select count(*)::text from pg_policies where schemaname='public' and tablename='next_health_request_history')
  union all
  select 'policies', 'history read is owner-or-admin via request join', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_health_request_history' and cmd='SELECT'
      and regexp_replace(qual,'\s+',' ','g') ilike '%next_health_requests%')
  union all
  select 'policies', 'lessons: published-read for anon+authenticated, admin all', '2',
    (select count(*)::text from pg_policies where schemaname='public' and tablename='next_learning_lessons')
  union all
  select 'policies', 'lessons published-read limited to is_published', 'true',
    (select (count(*) = 1)::text from pg_policies where schemaname='public' and tablename='next_learning_lessons'
      and regexp_replace(coalesce(qual,with_check),'\s+',' ','g') ilike '%is_published = true%')
  union all
  select 'policies', 'no self-referencing policy on any 0029 table', 'true',
    (select (count(*) = 0)::text from pg_policies p where p.schemaname='public' and p.tablename in ('next_health_requests','next_health_request_history','next_learning_lessons')
      and (p.qual ilike '%from public.' || p.tablename || '%' or p.with_check ilike '%from public.' || p.tablename || '%'))
  -- ---- 4. Grants -------------------------------------------------------------
  union all
  select 'grants', 'no anon grants on health tables', 'true',
    (select (count(*) = 0)::text from information_schema.table_privileges
      where table_schema='public' and table_name in ('next_health_requests','next_health_request_history') and grantee='anon')
  union all
  select 'grants', 'health_requests authenticated SELECT+INSERT, no DELETE', '2,0',
    (select
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_health_requests' and grantee='authenticated' and privilege_type in ('SELECT','INSERT'))::text || ',' ||
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_health_requests' and grantee='authenticated' and privilege_type='DELETE')::text)
  union all
  select 'grants', 'history: SELECT only for authenticated (trigger writes as owner)', '1,0,0,0',
    (select
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_health_request_history' and grantee='authenticated' and privilege_type='SELECT')::text || ',' ||
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_health_request_history' and grantee='authenticated' and privilege_type='INSERT')::text || ',' ||
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_health_request_history' and grantee='authenticated' and privilege_type='UPDATE')::text || ',' ||
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_health_request_history' and grantee='authenticated' and privilege_type='DELETE')::text)
  union all
  select 'grants', 'lessons: anon SELECT, authenticated SELECT/INSERT/UPDATE/DELETE', '1,4',
    (select
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_learning_lessons' and grantee='anon')::text || ',' ||
      (select count(*) from information_schema.table_privileges where table_schema='public' and table_name='next_learning_lessons' and grantee='authenticated')::text)
  -- ---- 5. Column-level UPDATE grants on health requests -------------------------
  union all
  select 'column-grants', 'UPDATE granted on the 6 editable columns', 'true,true,true,true,true,true',
    (select string_agg(has_column_privilege('authenticated','public.next_health_requests',col,'UPDATE')::text, ',' order by col) from unnest(array['service_category','facility_key','lga','urgency','details','status']) as col)
  union all
  select 'column-grants', 'NO UPDATE on immutable columns', 'false,false,false,false,false',
    (select string_agg(has_column_privilege('authenticated','public.next_health_requests',col,'UPDATE')::text, ',' order by col) from unnest(array['id','reference_code','requester_id','created_at','updated_at']) as col)
  -- ---- 6. Triggers / functions ------------------------------------------------
  union all
  select 'triggers', 'health request triggers (updated_at + status_change)', '2',
    (select count(*)::text from pg_trigger where tgrelid='public.next_health_requests'::regclass and not tgisinternal)
  union all
  select 'triggers', 'status_change recorder is security definer + auth.uid()', 'true',
    (select (p.prosecdef and position('auth.uid()' in pg_get_functiondef(p.oid)) > 0)::text from pg_proc p where p.proname='next_record_health_request_status_change')
  union all
  select 'functions', 'all three 0029 functions have fixed search_path and no public EXECUTE', 'true',
    (select ((select count(*) from pg_proc p where p.proname in ('set_next_health_request_updated_at','next_record_health_request_status_change','set_next_learning_lesson_updated_at') and p.proconfig is not null) = 3
      and (select count(*) from information_schema.routine_privileges where routine_schema='public' and routine_name in ('set_next_health_request_updated_at','next_record_health_request_status_change','set_next_learning_lesson_updated_at') and grantee='public' and privilege_type='EXECUTE') = 0)::text)
  -- ---- 7. Realtime: only the lesson table published ------------------------------
  union all
  select 'realtime', 'published 0029 tables', '1',
    (select count(*)::text from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename = 'next_learning_lessons')
  union all
  select 'realtime', 'health request tables NOT published (sensitive)', 'true',
    (select (count(*) = 0)::text from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename like 'next_health%')
  -- ---- 8. Regression: 0001–0028 untouched ---------------------------------------
  union all
  select 'regression', 'evidence buckets still private', '3',
    (select count(*)::text from storage.buckets where id in ('next-report-evidence','next-community-media','next-proposal-evidence') and public=false)
  union all
  select 'regression', '0028 incident tables still present with RLS forced', '4',
    (select count(*)::text from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname like 'next_incident%' and c.relrowsecurity and c.relforcerowsecurity)
  union all
  select 'regression', 'community_reports policies intact (>=4)', 'true',
    (select (count(*) >= 4)::text from pg_policies where schemaname='public' and tablename='community_reports')
  -- ---- 9. Isolation ------------------------------------------------------------
  union all
  select 'isolation', 'no WELLCOME-named objects in this project', '0',
    (
      (select count(*) from information_schema.tables
       where table_schema = 'public' and table_name ilike '%wellcome%')
      +
      (select count(*) from pg_policies
       where policyname ilike '%wellcome%')
      +
      (select count(*) from storage.buckets
       where name ilike '%wellcome%')
      +
      (select count(*) from pg_trigger
       where tgname ilike '%wellcome%')
    )::text
  -- ---- 10. Live behaviour: NOT VERIFIED by SQL alone ----------------------------
  union all
  select 'live-behaviour', 'citizen creates request (pinned submitted); admin advances status; trigger appends history row', 'NOT VERIFIED', 'NOT VERIFIED'
  union all
  select 'live-behaviour', 'other citizens CANNOT read a health request (owner/admin only); anon denied', 'NOT VERIFIED', 'NOT VERIFIED'
  union all
  select 'live-behaviour', 'citizen cannot set status beyond submitted/cancelled; cannot UPDATE immutable columns (42501); no DELETE', 'NOT VERIFIED', 'NOT VERIFIED'
  union all
  select 'live-behaviour', 'anon sees only published lessons; non-admin cannot write lessons', 'NOT VERIFIED', 'NOT VERIFIED'
)
select component, check_name, expected, actual,
  case
    when expected = 'NOT VERIFIED' then 'NOT VERIFIED'
    when actual = expected then 'PASS'
    else 'FAIL'
  end as status
from c
) as v15_0029
order by component, check_name;
