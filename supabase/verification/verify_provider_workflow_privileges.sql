-- Read-only verification for NEXT provider workflow privileges.
-- Run in the dedicated NEXT Supabase SQL Editor after migrations 0018–0021.
select
  table_name,
  grantee,
  privilege_type,
  column_name
from information_schema.column_privileges
where table_schema = 'public'
  and table_name in ('next_provider_notifications','next_provider_referral_responses')
  and grantee in ('anon','authenticated')
order by table_name, grantee, privilege_type, column_name;

select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('next_provider_notifications','next_provider_referral_responses')
order by tablename, policyname;
