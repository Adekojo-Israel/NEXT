# 0030 — Rollback instructions (owner-only, APPROVAL REQUIRED — NOT EXECUTED)

Rollback of migration `0030_next_workforce_cloud.sql` is **destructive to the
new `next_wf_*` objects only**. It never touches migrations 0001–0029 or any
existing table/policy/function. Rehearse on a scratch project first. The agent
never executes SQL; the owner runs this manually, only with explicit approval,
and only after exporting any data worth keeping.

```sql
-- run in the dedicated project uvzreyitzqmncfqdkzwy only
begin;

-- 1) realtime: remove wf tables from the publication (ignore errors if absent)
do $$
declare t text;
begin
  foreach t in array array['next_wf_projects','next_wf_applications',
    'next_wf_application_history','next_wf_offers','next_wf_engagements',
    'next_wf_milestones','next_wf_milestone_history','next_wf_notifications']
  loop
    begin
      execute format('alter publication supabase_realtime drop table public.%I', t);
    exception when others then null;
    end;
  end loop;
end $$;

-- 2) views first (they depend on the tables)
drop view if exists public.next_wf_report_summary;
drop view if exists public.next_wf_public_profiles;

-- 3) public RPC functions (grants drop with the functions)
drop function if exists public.wf_create_project(text,text,text,text,text,text,text,text,boolean,text,text,text,int,date,date,date,text,text,text[],text[]);
drop function if exists public.wf_update_project(text,text,text,text,text,text,text,boolean,text,text,text,int,date,date,date,text,text,text[],text[]);
drop function if exists public.wf_set_project_status(text,text);
drop function if exists public.wf_apply(text,text);
drop function if exists public.wf_set_application_status(text,text,text);
drop function if exists public.wf_make_offer(text,text,text,text,text);
drop function if exists public.wf_respond_to_offer(text,text);
drop function if exists public.wf_add_milestone(text,text,date);
drop function if exists public.wf_set_milestone_status(uuid,text,text);
drop function if exists public.wf_submit_report(text,text,text,text);
drop function if exists public.wf_set_report_status(text,text);
drop function if exists public.wf_save_profile(text,text,text,text,text[],text[],text[],text[],jsonb,jsonb,text,text,text);
drop function if exists public.wf_request_verification();
drop function if exists public.wf_mark_notification_read(uuid);

-- 4) internal helpers
drop function if exists public.wf__transition(uuid,text,text,text);
drop function if exists public.wf_append_history(uuid,text,text,text);
drop function if exists public.wf_notify(uuid,text,text,text,text,text);
drop function if exists public.wf_assert_active_user();
drop function if exists public.wf_gen_ref();
drop function if exists public.wf_set_updated_at();

-- 5) tables (cascade removes their triggers, indexes, policies, constraints)
drop table if exists public.next_wf_notifications cascade;
drop table if exists public.next_wf_reports cascade;
drop table if exists public.next_wf_milestone_history cascade;
drop table if exists public.next_wf_milestones cascade;
drop table if exists public.next_wf_engagements cascade;
drop table if exists public.next_wf_offers cascade;
drop table if exists public.next_wf_application_history cascade;
drop table if exists public.next_wf_applications cascade;
drop table if exists public.next_wf_projects cascade;
drop table if exists public.next_wf_profiles cascade;

-- 6) confirm clean: expect 0 rows
select table_name from information_schema.tables where table_schema='public' and table_name like 'next_wf_%';
select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname like 'wf\_%';

commit;   -- or rollback; to abort
```

**Data loss warning:** rollback deletes all workforce cloud data (projects,
applications, histories, offers, engagements, milestones, reports,
notifications, profiles) created since 0030. Export first if needed. Existing
Community/Health/Civic/Learn/notification data is untouched by this rollback.
