-- ============================================================================
-- NEXT v15.0.0 — CONSOLIDATED POST-APPLICATION VERIFICATION for migration
--   supabase/migrations/0029_next_health_requests_learning_lessons.sql
-- *** READ-ONLY (SELECTs only). Produces ONE consolidated result table. ***
-- *** Run AFTER 0029 was applied, in the SQL Editor of the dedicated
-- *** next-nigeria project only (ref uvzreyitzqmncfqdkzwy).
-- *** Never run in a WELLCOME / WELLCOME HYBRID / WELLCOME TRANS project.
-- *** The agent does not execute SQL; the owner runs this manually.
--
-- Output columns: component | check_name | expected | actual | status
--   status = PASS / FAIL / NOT VERIFIED (live behaviour SQL cannot prove).
-- ============================================================================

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
order by component, check_name;
