-- NEXT v11.2.0 — READ-ONLY database/RLS inventory
-- Run ONLY in the dedicated NEXT Nigeria Supabase project (next-nigeria).
-- This script performs SELECTs only. It does not create, alter, grant, revoke,
-- insert, update, or delete anything. Review the output with your backend owner.

-- 1) Expected NEXT tables: existence, RLS flags, and policy count.
with expected(table_name) as (
  values
    ('profiles'), ('community_reports'), ('community_feedback'),
    ('report_moderation'), ('public_incident_updates'), ('report_status_history'),
    ('investigation_entries'), ('report_verification_records'),
    ('field_response_entries'), ('report_follows'), ('report_evidence'),
    ('next_pharmacies'), ('next_medicine_listings'), ('next_community_groups'),
    ('next_community_memberships'), ('next_community_join_requests'),
    ('next_community_posts'), ('next_community_events'), ('next_community_event_rsvps'),
    ('next_community_messages'), ('audit_events'), ('next_ai_memory'),
    ('next_ai_preferences')
)
select e.table_name,
       (c.oid is not null) as table_exists,
       coalesce(c.relrowsecurity, false) as rls_enabled,
       coalesce(c.relforcerowsecurity, false) as force_rls,
       count(p.policyname) as policy_count
from expected e
left join pg_namespace n on n.nspname = 'public'
left join pg_class c on c.relnamespace = n.oid and c.relname = e.table_name and c.relkind in ('r','p')
left join pg_policies p on p.schemaname = 'public' and p.tablename = e.table_name
group by e.table_name, c.oid, c.relrowsecurity, c.relforcerowsecurity
order by e.table_name;

-- 2) Policy definitions and role/command scope. Inspect USING and WITH CHECK;
-- a policy's existence alone does not prove that its logic is correct.
select schemaname, tablename, policyname, permissive, roles, cmd,
       qual as using_expression, with_check as check_expression
from pg_policies
where schemaname = 'public'
  and tablename in (
    'profiles','community_reports','community_feedback','report_moderation',
    'public_incident_updates','report_status_history','investigation_entries',
    'report_verification_records','field_response_entries','report_follows',
    'report_evidence','next_pharmacies','next_medicine_listings',
    'next_community_groups','next_community_memberships','next_community_join_requests',
    'next_community_posts','next_community_events','next_community_event_rsvps',
    'next_community_messages','audit_events','next_ai_memory','next_ai_preferences'
  )
order by tablename, policyname;

-- 3) Explicit table privileges for anon/authenticated. RLS and grants both matter.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon','authenticated')
  and table_name in (
    'profiles','community_reports','community_feedback','report_moderation',
    'public_incident_updates','report_status_history','investigation_entries',
    'report_verification_records','field_response_entries','report_follows',
    'report_evidence','next_pharmacies','next_medicine_listings',
    'next_community_groups','next_community_memberships','next_community_join_requests',
    'next_community_posts','next_community_events','next_community_event_rsvps',
    'next_community_messages','audit_events','next_ai_memory','next_ai_preferences'
  )
order by table_name, grantee, privilege_type;

-- 4) Storage bucket visibility inventory (metadata only; no object names/content).
select id as bucket_id, name as bucket_name, public as is_public
from storage.buckets
where id = 'next-report-evidence'
order by id;

-- IMPORTANT:
-- These inventories do not test effective access as anon or as two different users.
-- Follow with controlled two-account negative/positive tests using synthetic records.
-- Never disable RLS, expose service_role keys, or run unreviewed policy changes to
-- make a test pass. Do not run this script in any WELLCOME project.
