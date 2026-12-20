-- ============================================================================
-- NEXT v16.2.3 — POST-APPLICATION VERIFICATION for migration
--   supabase/migrations/0030_next_workforce_cloud.sql
-- *** READ-ONLY (SELECTs / catalog queries / SET ROLE read probes only). ***
-- *** Run in the SQL Editor of the dedicated NEXT project only
-- *** (ref uvzreyitzqmncfqdkzwy). NEVER in a WELLCOME* project.
-- *** The agent never executes SQL; the owner runs this manually.
--
-- *** APPLIED RECORD (v16.2.3): the project owner applied migration 0030 manually in
-- *** the Supabase SQL Editor of uvzreyitzqmncfqdkzwy on 2026-12-20; reported result
-- *** "Success. No rows returned." Post-application object check (owner-run):
-- *** 10 next_wf_* tables, 2 views, 20 wf_* functions, 1 pgcrypto generator
-- *** (extensions.gen_random_bytes). See §33 for the live inventory queries and the
-- *** 20-function reconciliation. DO NOT RERUN the migration.
--
-- Every query is ASSERTION-STYLE: the EXPECTED result is stated in the comment.
-- Any mismatch = STOP and investigate before using the feature.
--
-- Behavioural error expectations (SQLSTATEs) that CANNOT be shown by pure
-- SELECTs are documented in section 16 as a manual savepoint script with the
-- expected SQLSTATE for each statement.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tables exist; RLS enabled AND forced on all ten (expect 10 rows, all t/t)
-- ----------------------------------------------------------------------------
select c.relname,
  c.relrowsecurity      as rls_enabled,   -- expect true
  c.relforcerowsecurity as rls_forced     -- expect true
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('next_wf_profiles','next_wf_projects','next_wf_applications',
      'next_wf_application_history','next_wf_offers','next_wf_engagements',
      'next_wf_milestones','next_wf_milestone_history','next_wf_reports',
      'next_wf_notifications')
  order by c.relname;
-- expect: 10 rows, every rls_enabled = t and rls_forced = t

-- ----------------------------------------------------------------------------
-- 2. Anonymous access denial (READ probe, still read-only): as role anon every
--    table must fail with SQLSTATE 42501 (permission denied) because SELECT was
--    revoked from anon. Expect: each statement raises 42501.
-- ----------------------------------------------------------------------------
set role anon;
-- select count(*) from public.next_wf_projects;            -- expect ERROR 42501
-- select count(*) from public.next_wf_applications;         -- expect ERROR 42501
-- select count(*) from public.next_wf_application_history;-- expect ERROR 42501
-- select count(*) from public.next_wf_offers;              -- expect ERROR 42501
-- select count(*) from public.next_wf_engagements;          -- expect ERROR 42501
-- select count(*) from public.next_wf_milestones;           -- expect ERROR 42501
-- select count(*) from public.next_wf_milestone_history;      -- expect ERROR 42501
-- select count(*) from public.next_wf_reports;               -- expect ERROR 42501
-- select count(*) from public.next_wf_notifications;        -- expect ERROR 42501
-- select count(*) from public.next_wf_profiles;              -- expect ERROR 42501
-- select count(*) from public.next_wf_public_profiles;      -- expect ERROR 42501
-- select count(*) from public.next_wf_report_summary;        -- expect ERROR 42501
reset role;

-- ----------------------------------------------------------------------------
-- 3. Grants: anon holds NOTHING; authenticated holds SELECT ONLY (no writes) on
--    tables. Expect: anon_rows = 0 everywhere; auth write privileges = 0.
-- ----------------------------------------------------------------------------
select grantee, table_name, string_agg(privilege_type, ',' order by privilege_type) as privs
  from information_schema.role_table_grants
  where table_schema = 'public' and table_name like 'next_wf_%'
  group by grantee, table_name order by table_name, grantee;
-- expect: grantee 'anon' appears for ZERO rows;
--         every 'authenticated' row has privs = 'SELECT' only (no INSERT/UPDATE/DELETE);
--         history + notifications tables: privs = 'SELECT' only (append-only).

-- no UPDATE/DELETE grant on the append-only history tables (expect 0 rows)
select table_name, privilege_type from information_schema.role_table_grants
  where grantee = 'authenticated' and table_name in
    ('next_wf_application_history','next_wf_milestone_history','next_wf_notifications')
    and privilege_type in ('UPDATE','DELETE','INSERT');
-- expect: 0 rows

-- ----------------------------------------------------------------------------
-- 4. Policies: only SELECT policies exist (writes are function-only).
--    Expect per table exactly: SELECT 1, INSERT 0, UPDATE 0, DELETE 0.
-- ----------------------------------------------------------------------------
select tablename, cmd, count(*) as n from pg_policies
  where schemaname = 'public' and tablename like 'next_wf_%'
  group by tablename, cmd order by tablename, cmd;
-- expect: for each of the 10 tables: SELECT 1; and NO other cmd rows.

-- ----------------------------------------------------------------------------
-- 5. Reapplication-safe partial unique index exists and covers ONLY active
--    statuses (expect 1 row, predicate mentions 'submitted' but not 'completed')
-- ----------------------------------------------------------------------------
select indexname, indexdef from pg_indexes
  where schemaname = 'public' and indexname = 'next_wf_applications_active_unique';
-- expect: 1 row; indexdef contains 'where' and 'submitted' and 'in progress',
--         and does NOT contain 'completed' (completed must not block re-apply
--         by index, and wf_apply separately refuses re-apply after completed)

-- ----------------------------------------------------------------------------
-- 6. Verification column can never be 'verified' from a client:
--    the CHECK constraint excludes it (expect the constraint text to list only
--    unverified/pending/rejected/suspended)
-- ----------------------------------------------------------------------------
select conname, pg_get_constraintdef(oid) as def from pg_constraint
  where conrelid = 'public.next_wf_profiles'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%verification%';
-- expect: def lists 'unverified','pending','rejected','suspended' and NOT 'verified'

-- ----------------------------------------------------------------------------
-- 7. Offer one-live-per-application partial unique index (expect 1 row)
-- ----------------------------------------------------------------------------
select indexname from pg_indexes
  where schemaname = 'public' and indexname = 'next_wf_offers_one_live_per_app';
-- expect: 1 row

-- ----------------------------------------------------------------------------
-- 8. Functions: migration 0030 creates EXACTLY 20 wf_* functions (20 distinct
--    names, ZERO overloads: 14 public RPCs + 6 internal helpers). Of these,
--    exactly 17 are SECURITY DEFINER with EMPTY search_path and exactly 3 are
--    SECURITY INVOKER —
--    wf_set_updated_at() (trigger), wf_gen_ref() and wf_assert_active_user() —
--    which are EXPECTED invokers, NOT security failures. ALL 20 (definer and
--    invoker alike) must carry the fixed EMPTY search_path. Internal helpers
--    must NOT be executable by authenticated (see section 9). (An earlier
--    expected count of 19 was a miscount — the migration creates 20; see
--    section 33.)
--
--    HOW POSTGRESQL REPRESENTS IT: pg_proc.proconfig is a text[] whose elements
--    are 'name=value' with the value in literal form. `set search_path = ''`
--    is stored as the element  search_path=""   (the empty string serialised
--    as a quoted empty literal — observed on this project as proconfig
--    {"search_path="""}). Therefore the ONLY accepted form is exactly
--    search_path="" ; an UNSET search_path (no proconfig element) is a FAILURE,
--    and any non-empty value (e.g. search_path=public) is a FAILURE.
-- ----------------------------------------------------------------------------
select
  count(*) as wf_functions_total,                                              -- expect 20
  count(*) filter (where p.prosecdef) as security_definer,                       -- expect 17
  count(*) filter (where not p.prosecdef) as security_invoker,                 -- expect 3
  string_agg(p.proname, ', ' order by p.proname) filter (where not p.prosecdef) as invoker_functions,
      -- expect exactly 'wf_assert_active_user, wf_gen_ref, wf_set_updated_at'
  count(*) filter (where not p.prosecdef and p.proname not in
      ('wf_set_updated_at','wf_gen_ref','wf_assert_active_user')) as unexpected_invokers,  -- expect 0
  count(*) filter (where not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) s(setting)
                                       where split_part(setting, '=', 1) = 'search_path'))
      as search_path_unset,                                                     -- expect 0 (unset = FAILURE)
  count(*) filter (where exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) s(setting)
                                       where split_part(setting, '=', 1) = 'search_path'
                                         and split_part(setting, '=', 2) <> '""'))
      as bad_search_path                                                        -- expect 0 (present but not exactly "" = FAILURE)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and left(p.proname, 3) = 'wf_';
-- expect: wf_functions_total = 20, security_definer = 17, security_invoker = 3,
--   invoker_functions = 'wf_assert_active_user, wf_gen_ref, wf_set_updated_at',
--   unexpected_invokers = 0, search_path_unset = 0, bad_search_path = 0.
-- The per-function listing (proname + prosecdef + auth_can_execute + proconfig)
-- is in section 33.

-- ----------------------------------------------------------------------------
-- 9. Function execute grants: public RPCs granted to authenticated; internal
--    helpers granted to NO ONE but the owner (expect internal = 0 rows in the
--    authenticated list)
-- ----------------------------------------------------------------------------
select p.proname,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_can_execute
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and left(p.proname, 3) = 'wf_'
  order by p.proname;
-- expect: auth_can_execute = t for wf_create_project, wf_update_project,
--         wf_set_project_status, wf_apply, wf_set_application_status,
--         wf_make_offer, wf_respond_to_offer, wf_add_milestone,
--         wf_set_milestone_status, wf_submit_report, wf_set_report_status,
--         wf_save_profile, wf_request_verification, wf_mark_notification_read;
--         auth_can_execute = f for wf_gen_ref, wf_assert_active_user, wf_notify,
--         wf_append_history, wf__transition, wf_set_updated_at

-- ----------------------------------------------------------------------------
-- 10. Safe views expose no private columns (expect exactly the safe column set)
-- ----------------------------------------------------------------------------
select table_name, string_agg(column_name, ',' order by ordinal_position) as cols
  from information_schema.columns
  where table_schema = 'public'
    and table_name in ('next_wf_public_profiles','next_wf_report_summary')
  group by table_name;
-- expect: next_wf_public_profiles -> user_id,display_name,headline,verification
--         next_wf_report_summary  -> target_type,target_ref,status,report_count
--         (reporter_id must NOT appear anywhere)
select column_name from information_schema.columns
  where table_schema='public' and table_name like 'next_wf_%' and column_name like '%reporter%';
-- expect: only next_wf_reports.reporter_id (the base table, RLS-protected);
--         no view column exposes it.

-- ----------------------------------------------------------------------------
-- 11. No existing object was altered: counts/policies of pre-0030 tables are
--     unchanged. Spot-check a few core tables still have RLS and policies
--     (expect relrowsecurity = t for the sampled tables; policy counts > 0)
-- ----------------------------------------------------------------------------
select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname='public' and c.relname in
    ('profiles','community_reports','next_notification_state','next_public_projects','next_incidents')
  order by 1;
-- expect: all t (unchanged)
select tablename, count(*) from pg_policies where schemaname='public'
  and tablename in ('profiles','community_reports','next_notification_state')
  group by tablename order by 1;
-- expect: same counts as before 0030 (0030 adds policies ONLY on next_wf_*)

-- no policy/table/function of ours touches a WELLCOME project (expect 0 rows)
select 'policy' as kind, policyname as name from pg_policies where policyname ilike '%wellcome%'
union all
select 'table', c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname ilike '%wellcome%'
union all
select 'function', p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname ilike '%wellcome%';
-- expect: 0 rows

-- ----------------------------------------------------------------------------
-- 12. Realtime publication includes the wf tables (expect 8 rows)
-- ----------------------------------------------------------------------------
select tablename from pg_publication_tables
  where pubname = 'supabase_realtime' and schemaname = 'public'
    and tablename like 'next_wf_%' order by 1;
-- expect: next_wf_applications, next_wf_application_history, next_wf_engagements,
--         next_wf_milestone_history, next_wf_milestones, next_wf_notifications,
--         next_wf_offers, next_wf_projects (8 rows)

-- ----------------------------------------------------------------------------
-- 13. Trigger wiring (expect 4 updated_at triggers)
-- ----------------------------------------------------------------------------
select tgname, tgrelid::regclass as tbl from pg_trigger
  where tgname = 'wf_updated_at_trigger' and not tgisinternal order by 2;
-- expect 4 rows: next_wf_applications, next_wf_milestones, next_wf_profiles, next_wf_projects

-- ============================================================================
-- 14–16. MANUAL BEHAVIOURAL SCRIPT (run by the owner inside ONE transaction that
-- ends in ROLLBACK, with three test accounts A=owner, B=applicant, C=unrelated
-- authenticated user; each expected error is wrapped in its own SAVEPOINT. This
-- section is COMMENTED because it performs writes — uncomment only for
-- verification, never in production data, and always end with ROLLBACK.
-- IDENTITY SWITCHING (v16.2.2): auth.uid() reads the "sub" claim of
-- request.jwt.claims. `SET ROLE authenticated` ALONE DOES NOT change
-- auth.uid() — it only changes the database role (grants), not the JWT subject.
-- To run a statement as a specific test user inside the transaction:
--   set local role authenticated;                                       -- grants only
--   set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-of-A>"}';  -- auth.uid()
-- Use A's uuid for owner steps (sub = "<UUID-of-A>"), B's for applicant steps
-- (sub = "<UUID-of-B>"), C's for unrelated-user steps (sub = "<UUID-of-C>").
-- See section 29 for full instructions.)
--
-- set role authenticated;  -- then, as user A:
--   select public.wf_create_project('Test','Other','A test project description','individual','Owner A');
--     -- expect: returns an 8-char reference (e.g. 'KQ2M9RT7'); ALL example refs in this file are exactly 8 chars
--   select public.wf_set_project_status('<ref>','published');  -- expect true
--   -- as user B:
--   select public.wf_apply('<ref>','I can help');              -- expect 8-char ref
--   savepoint s1;
--   select public.wf_apply('<ref>','again');                   -- expect ERROR 23505 (duplicate)
--   rollback to savepoint s1;
--   -- as user A (owner):
--   select public.wf_set_application_status('<appref>','under review');  -- expect true
--   savepoint s2;
--   select public.wf_set_application_status('<appref>','completed');    -- expect ERROR 42501 (illegal transition)
--   rollback to savepoint s2;
--   -- as user B (worker must NOT be able to make recruitment decisions):
--   savepoint s3;
--   select public.wf_set_application_status('<appref>','rejected');       -- expect ERROR 42501 (worker cannot reject)
--   rollback to savepoint s3;
--   -- owner isolation: as user C:
--   savepoint s4;
--   select public.wf_set_project_status('<ref>','closed');               -- expect ERROR 42501 (not owner)
--   select count(*) from public.next_wf_applications;                      -- as C: expect 0 rows (RLS hides others')
--   rollback to savepoint s4;
--   -- offer flow: owner shortlists then offers:
--   select public.wf_set_application_status('<appref>','shortlisted');   -- expect true
--   select public.wf_make_offer('<appref>','Two-week paid engagement');    -- expect true
--   -- worker accepts:
--   select public.wf_respond_to_offer('<appref>','accepted');              -- expect true
--   -- owner must NOT be able to accept:
--   savepoint s5;
--   select public.wf_respond_to_offer('<appref>','accepted');             -- expect ERROR 42501 (not the worker)
--   rollback to savepoint s5;
--   -- history append-only: as any authenticated user:
--   savepoint s6;
--   update public.next_wf_application_history set status='x';            -- expect ERROR 42501 (no UPDATE grant)
--   delete from public.next_wf_application_history;                        -- expect ERROR 42501 (no DELETE grant)
--   rollback to savepoint s6;
--   -- reapplication: owner rejects, worker re-applies (history preserved):
--   select public.wf_set_application_status('<appref>','rejected');      -- hmm: rejected is terminal; expect true from 'offer'? (offer->rejected allowed)
--   select public.wf_apply('<ref>','re-applying');                       -- expect NEW 8-char ref (old row kept)
--   select count(*) from public.next_wf_applications a join public.next_wf_projects p on p.id=a.project_id
--     where p.reference_code='<ref>';                                     -- expect 2 rows (history preserved)
--   -- closed project rejects applications:
--   select public.wf_set_project_status('<ref>','closed');                -- expect true
--   savepoint s7;
--   select public.wf_apply('<ref>','late');                               -- expect ERROR 42501 (project closed)
--   rollback to savepoint s7;
--   -- verification: as user B:
--   savepoint s8;
--   update public.next_wf_profiles set verification='verified' where user_id = auth.uid();  -- expect ERROR 42501 (no UPDATE grant)
--   select public.wf_request_verification();                              -- expect 'pending'
--   rollback to savepoint s8;
--   -- milestone ack restricted to owner:
--   select public.wf_add_milestone('<ref>','M1');                          -- owner: expect uuid
--   select public.wf_set_milestone_status('<mid>','in progress');          -- expect true
--   select public.wf_set_milestone_status('<mid>','done');                -- expect true
--   savepoint s9;
--   select public.wf_set_milestone_status('<mid>','acknowledged');        -- as worker B: expect ERROR 42501
--   rollback to savepoint s9;
--   -- as owner:
--   select public.wf_set_milestone_status('<mid>','acknowledged');        -- expect true
--   -- trust reports: reporter identity hidden from other users:
--   select public.wf_submit_report('listing','<ref>','Spam or duplicate listing','test');  -- expect 8-char ref
--   -- as user C: select * from public.next_wf_reports;                   -- expect 0 rows (RLS: not reporter, not admin)
--   -- as anon: set role anon; select count(*) from public.next_wf_reports;  -- expect ERROR 42501
--   rollback;  -- ALWAYS end with ROLLBACK: nothing above persists
-- ============================================================================

-- ============================================================================
-- v16.2.1 REGRESSION SECTIONS (17–25) — added after the static review of the
-- v16.2.0 ZIP. Sections 17–20 are read-only catalog assertions; 21–25 are the
-- manual behavioural savepoint script (ROLLBACK at the end) with expected
-- SQLSTATEs. The agent never executes any of this.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 17. Offer lifecycle maps now permit the required transitions (read-only text
--     inspection of the function source via LIKE with doubled quotes).
--     Expect: all six true.
select
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='wf__transition')
    like '%[''shortlisted'',''offer'']%' as owner_shortlisted_to_offer,          -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='wf__transition')
    like '%[''interview/assessment'',''offer'']%' as owner_interview_to_offer, -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='wf__transition')
    like '%[''offer'',''accepted'']%' as worker_offer_to_accepted,               -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='wf__transition')
    like '%[''offer'',''declined'']%' as worker_offer_to_declined,               -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='wf__transition')
    like '%[''offer'',''rejected'']%' as owner_offer_to_rejected,              -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='wf_set_application_status')
    like '%wf_make_offer, not by setting status directly%' as owner_cannot_set_offer_directly;  -- expect true

-- 18. Milestone privacy: SELECT policies must NOT reference published status;
--     they must reference next_wf_engagements and is_next_admin. Expect true x4.
-- ----------------------------------------------------------------------------
select
  (select count(*) from pg_policies where schemaname='public' and tablename='next_wf_milestones' and cmd='SELECT'
     and qual ilike '%next_wf_engagements%') = 1 as milestones_policy_engaged_worker,   -- expect true
  (select count(*) from pg_policies where schemaname='public' and tablename='next_wf_milestones' and cmd='SELECT'
     and qual ilike '%is_next_admin()%') = 1 as milestones_policy_admin,              -- expect true
  (select count(*) from pg_policies where schemaname='public' and tablename='next_wf_milestones' and cmd='SELECT'
     and qual ilike '%published%') = 0 as milestones_policy_no_published_read,     -- expect true (0 rows = pass)
  (select count(*) from pg_policies where schemaname='public' and tablename='next_wf_milestone_history' and cmd='SELECT'
     and qual ilike '%next_wf_engagements%') = 1 as milestone_history_policy_engaged_worker;  -- expect true

-- ----------------------------------------------------------------------------
-- 19. Application project_reference snapshot column exists and is populated by
--     wf_apply (read-only). Expect: 1 row for the column; wf_apply source
--     contains 'p.reference_code' in the insert. Expect true, true.
-- ----------------------------------------------------------------------------
select
  (select count(*) from information_schema.columns
     where table_schema='public' and table_name='next_wf_applications' and column_name='project_reference') = 1 as project_reference_column,  -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_apply') ~ 'project_reference' as apply_sets_project_reference;  -- expect true

-- ----------------------------------------------------------------------------
-- 20. Closure semantics + concurrency lock (read-only). Expect true x3:
--     closure loop must NOT include accepted/onboarding/in progress/completed;
--     wf_apply must take a per-project advisory lock.
-- ----------------------------------------------------------------------------
select
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_set_project_status')
    !~ 'accepted.*onboarding' as closure_preserves_accepted,          -- expect true (the cancelled list excludes them)
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_set_project_status')
    ~ 'withdrawn' as closure_withdraws_offers,                     -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_apply')
    ~ 'for update' as apply_locks_project_row;                    -- expect true (v16.2.2: project row lock; replaces the v16.2.1 advisory lock)

-- ============================================================================
-- 21–25. MANUAL BEHAVIOURAL REGRESSION SCRIPT (three test accounts A=owner,
-- B=worker/applicant, C=unrelated; run inside ONE transaction, every expected
-- error in its own SAVEPOINT, end with ROLLBACK). Switch identity per step with
-- `set local request.jwt.claims = '{"role":"authenticated","sub":"<uuid>"}'`
-- (section 29) — `set role authenticated` alone does NOT set auth.uid().
-- Expected SQLSTATE per statement.
-- ============================================================================
-- set role authenticated;  -- as A:
--   select public.wf_create_project('Regression','Other','A regression test project','individual','Owner A');  -- 8-char ref R
--   select public.wf_set_project_status('R','published');                       -- true
--   -- as B:
--   select public.wf_apply('R','note');                                          -- 8-char app ref A1
--   savepoint s; select public.wf_apply('R','again'); rollback to savepoint s;  -- expect ERROR 23505 (concurrent/serial duplicate)
--   -- as A (owner):
--   select public.wf_set_application_status('A1','under review');              -- true
--   select public.wf_set_application_status('A1','shortlisted');                -- true
--   savepoint s; select public.wf_set_application_status('A1','offer');           -- as owner: expect ERROR 42501 (must use wf_make_offer)
--   rollback to savepoint s;
--   select public.wf_make_offer('A1','Terms: 2 weeks paid');                   -- expect true  (22. Offer creation succeeds)
--   savepoint s; select public.wf_make_offer('A1','again');                        -- expect ERROR 23505 (one live offer)
--   rollback to savepoint s;
--   -- as C (unrelated user):
--   savepoint s; select public.wf_respond_to_offer('A1','accepted');               -- expect ERROR 42501 (only the intended worker)
--   rollback to savepoint s;
--   -- as B (worker):
--   savepoint s; select public.wf_set_application_status('A1','completed');      -- expect ERROR 42501 (illegal from offer)
--   rollback to savepoint s;
--   select public.wf_respond_to_offer('A1','accepted');                          -- expect true  (23. Offer acceptance succeeds)
--   select count(*) from public.next_wf_engagements e join public.next_wf_applications a on a.id=e.application_id
--     where a.reference_code='A1';                                                 -- expect 1  (24. engagement created exactly once)
--   savepoint s; select public.wf_respond_to_offer('A1','accepted');              -- expect ERROR 42501 (already decided; decision recorded once)
--   rollback to savepoint s;
--   -- decline path on a second application:
--   select public.wf_set_application_status('A1','cancelled');  -- owner cancels? (accepted->cancelled allowed) -- true
--   select public.wf_apply('R','re-apply after cancel');          -- expect NEW 8-char ref (reapplication preserved)
--   select public.wf_set_application_status('<A2>','shortlisted'); select public.wf_make_offer('<A2>','t2');
--   select public.wf_respond_to_offer('<A2>','declined');           -- expect true (decline succeeds); expect 0 new engagements for A2
--   -- milestone privacy (25.):
--   select public.wf_add_milestone('R','Secret milestone');      -- as A: uuid M
--   select public.wf_set_milestone_status('M','in progress');      -- as A: true
--   -- as C: select * from public.next_wf_milestones;             -- expect 0 rows (RLS)
--   -- as B (engaged worker on R): select * from public.next_wf_milestones;  -- expect 1 row
--   -- worker application list resolves project (25b): as B
--   select reference_code, project_reference, status from public.next_wf_applications where worker_id = auth.uid();
--     -- expect rows with 8-char reference_code AND 8-char project_reference (no uuid in either)
--   -- closure (25c): as A
--   select public.wf_set_project_status('R','closed');         -- expect true
--   select status from public.next_wf_applications where reference_code='A1';  -- expect 'cancelled' if it was pre-acceptance, or preserved accepted/in-progress work
--   select count(*) from public.next_wf_engagements where project_id = (select id from public.next_wf_projects where reference_code='R')
--     and status in ('onboarding','in progress');                  -- expect UNCHANGED (accepted work preserved)
--   -- closed project rejects new applications (25d): as C
--   savepoint s; select public.wf_apply('R','late');            -- expect ERROR 42501 (status closed)
--   rollback to savepoint s;
--   rollback;  -- ALWAYS ROLLBACK — nothing persists
-- ============================================================================

-- ============================================================================
-- v16.2.2 SECTIONS (26–31) — concurrency hardening of migration 0030.
-- 26–28 are READ-ONLY catalog assertions (LIKE-based on pg_proc.prosrc and
-- the real catalog columns). 29 gives the three-account identity-switching
-- instructions. 30–31 are the MANUAL concurrency regression script (commented;
-- run by the owner inside ONE transaction ending in ROLLBACK). The agent never
-- executes any of this; behavioural expectations are NOT VERIFIED until the
-- owner runs them against the database.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 26. Locking strategy (read-only). Expect all true:
--     every application-touching function takes the PROJECT row lock
--     (for update) before the APPLICATION row lock, and offers are locked
--     before a decision is written; the status update is conditional on the
--     expected previous status.
-- ----------------------------------------------------------------------------
select
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf__transition')
    like '%next_wf_projects p where p.id = v_proj_id for update%' as transition_locks_project_first,      -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf__transition')
    like '%next_wf_applications a where a.id = p_app_id for update%' as transition_locks_app_second,       -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf__transition')
    like '%where id = p_app_id and status = v_from%' as transition_update_conditional_on_prev_status,    -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_make_offer')
    like '%for update%' as make_offer_locks_rows,                                                        -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_make_offer')
    like '%status = ''sent'' order by created_at desc limit 1 for update%' as make_offer_locks_live_offer, -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_respond_to_offer')
    like '%where id = o.id and status = ''sent''%' as respond_decision_conditional_on_sent,               -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_respond_to_offer')
    like '%already been decided%' as respond_rejects_second_decision,                                    -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_apply')
    like '%for update%'
    and (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname='public' and p.proname='wf_apply')
        not like '%pg_advisory_xact_lock%' as apply_locks_project_row_no_advisory,    -- expect true (v16.2.2.1: the wf_apply prosrc subquery is repeated before the NOT LIKE so the expression has a left-hand side)
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_set_project_status')
    like '%for update%' as closure_locks_project_row,                                                    -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_update_project')
    like '%for update%' as update_project_locks_project_row,                                             -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf__transition')
    like '%[''offer'',''expired'']%' as system_map_offer_to_expired;                                     -- expect true

-- ----------------------------------------------------------------------------
-- 27. Openings enforcement at acceptance (read-only). Expect all true:
--     wf_respond_to_offer counts ACTIVE engagements under the project lock and
--     rejects acceptance when none remain; the offer/application move to
--     'expired' consistently and the worker is notified; wf_apply counts the
--     same engagements; the offers CHECK allows 'expired'; reducing openings
--     never cancels engagements.
-- ----------------------------------------------------------------------------
select
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_respond_to_offer')
    like '%status in (''onboarding'',''in progress'')%' as acceptance_counts_active_engagements,          -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_respond_to_offer')
    like '%v_active >= p.openings%' as acceptance_rejects_when_filled,                                   -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_respond_to_offer')
    like '%Offer cannot be accepted%' as acceptance_notifies_worker_position_filled,                     -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_respond_to_offer')
    like '%set status = ''expired''%' as acceptance_marks_offer_expired,                                 -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_apply')
    like '%from public.next_wf_engagements%' and like '%status in (''onboarding'',''in progress'')%' as apply_counts_same_active_engagements,  -- expect true
  (select pg_get_constraintdef(oid) from pg_constraint
     where conrelid = 'public.next_wf_offers'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%status%')
    like '%''expired''%' as offers_check_allows_expired,                                                 -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_update_project')
    like '%NEVER silently cancels existing engagements%' as openings_reduction_preserves_engagements;    -- expect true

-- ----------------------------------------------------------------------------
-- 28. Catalog-correctness self-check (read-only). Expect true, true, true:
--     this file only references REAL PostgreSQL catalog columns — pg_policies
--     exposes the USING expression as "qual" (there is no "using_expression"
--     column); and wf_gen_ref only ever returns 8-char references (all sample
--     refs in this file are exactly 8 characters).
-- ----------------------------------------------------------------------------
select
  (select count(*) from information_schema.columns
     where table_schema = 'pg_catalog' and table_name = 'pg_policies' and column_name = 'qual') = 1
    as pg_policies_has_qual_column,                                                                      -- expect true
  (select count(*) from information_schema.columns
     where table_schema = 'pg_catalog' and table_name = 'pg_policies' and column_name = 'using_expression') = 0
    as pg_policies_has_no_using_expression_column,                                                        -- expect true (v16.2.1 bug fixed in v16.2.2)
  (select prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='wf_gen_ref')
    like '%length(s) = 8%' as gen_ref_returns_exactly_8_chars;                                           -- expect true

-- ----------------------------------------------------------------------------
-- 29. THREE TEST ACCOUNTS + IDENTITY SWITCHING (owner instructions, read-only
--     query to pick the accounts).
--   A = project owner, B = applicant/worker, C = unrelated authenticated user.
--   auth.uid() = (request.jwt.claims ->> 'sub')::uuid. THEREFORE:
--     `SET ROLE authenticated` ALONE DOES NOT CHANGE auth.uid() — it only
--     switches the database role (table grants). The JWT subject must be set
--     explicitly per test user.
--   Inside the verification transaction, run each step as the right user with:
--     set local role authenticated;                                          -- grants only, NOT identity
--     set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID>"}'; -- auth.uid()
--   Per-account examples (replace the uuids picked by the query below):
--     as A (owner):    set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-of-A>"}';
--     as B (applicant): set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-of-B>"}';
--     as C (unrelated): set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-of-C>"}';
--   Every behavioural test below runs inside its own SAVEPOINT ... ROLLBACK TO
--   SAVEPOINT, and the WHOLE script ends with ROLLBACK, so nothing persists.
-- ----------------------------------------------------------------------------
select id, email, created_at from auth.users order by created_at;  -- owner: pick A/B/C uuids here (read-only)

-- ============================================================================
-- 30–31. MANUAL CONCURRENCY REGRESSION SCRIPT (v16.2.2) — commented out because
-- it performs writes. Run by the OWNER only, inside ONE transaction:
--   begin;
--   set local role authenticated;
--   set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-A>"}';
--   ... steps below, each expected error in its own savepoint ...
--   rollback;  -- ALWAYS: nothing persists
-- Identity per step: set local request.jwt.claims = '{"role":"authenticated","sub":"<uuid>"}'
-- (A=owner, B=applicant, C=unrelated). `set role authenticated` alone does NOT
-- set auth.uid(). EXPECTED results are listed per statement; they are NOT
-- VERIFIED until the owner executes this against the database. Tests that need
-- two SIMULTANEOUS sessions (true concurrency) cannot be proven in one SQL
-- editor session and are marked [2-SESSION].
-- ============================================================================
--   -- as A (owner): create + publish a project with openings = 1
--   select public.wf_create_project('Concurrency','Other','A concurrency regression project','individual','Owner A');  -- 8-char ref R
--   select public.wf_set_project_status('R','published');                                   -- expect true
--   -- as B (applicant):
--   set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-B>"}';
--   select public.wf_apply('R','note');                                                      -- expect 8-char app ref A1
--   savepoint s; select public.wf_apply('R','again'); rollback to savepoint s;               -- expect ERROR 23505 (duplicate; also [2-SESSION] under parallel applies)
--   -- as A: move to offer
--   set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-A>"}';
--   select public.wf_set_application_status('A1','under review');                            -- true
--   select public.wf_set_application_status('A1','shortlisted');                             -- true
--   select public.wf_make_offer('A1','Terms: paid, 2 weeks');                               -- expect true
--   savepoint s; select public.wf_make_offer('A1','again'); rollback to savepoint s;         -- expect ERROR 23505 (one live offer; [2-SESSION] concurrent make_offer also 23505)
--   -- as C (unrelated): must not answer the offer
--   set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-C>"}';
--   savepoint s; select public.wf_respond_to_offer('A1','accepted'); rollback to savepoint s; -- expect ERROR 42501
--   -- as B: accept — openings = 1, none active yet -> accepted
--   set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-B>"}';
--   select public.wf_respond_to_offer('A1','accepted');                                      -- expect true
--   select count(*) from public.next_wf_engagements e join public.next_wf_applications a on a.id=e.application_id where a.reference_code='A1';  -- expect 1 (exactly one engagement)
--   savepoint s; select public.wf_respond_to_offer('A1','accepted'); rollback to savepoint s; -- expect ERROR 42501 (offer already decided; [2-SESSION] second acceptance also 42501 — decision recorded once)
--   -- second applicant C on the same project (openings = 1, now filled):
--   set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-C>"}';
--   savepoint s; select public.wf_apply('R','C applies'); rollback to savepoint s;           -- expect ERROR 42501 (all 1 position filled)  [with openings=1 and one active engagement]
--   -- to test the acceptance-time openings check: create project R2 with openings = 1, two applicants B and C both offered; both accept concurrently [2-SESSION]:
--   --   first acceptance -> true + 1 engagement; second acceptance -> returns FALSE,
--   --   offer + application both 'expired', 0 additional engagements, worker notified
--   --   'Offer cannot be accepted' (position filled). NOT VERIFIABLE in a single session.
--   -- closure vs application race [2-SESSION]: while A closes R, B applies — exactly one
--   --   of the two wins; if closure committed first, apply gets ERROR 42501 (status closed);
--   --   if apply committed first, the new pre-acceptance application is cancelled by closure.
--   --   A project must never accept an application after closure has committed.
--   -- as A: close R
--   set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-A>"}';
--   select public.wf_set_project_status('R','closed');                                       -- expect true
--   select count(*) from public.next_wf_engagements where project_id=(select id from public.next_wf_projects where reference_code='R') and status in ('onboarding','in progress');  -- expect UNCHANGED (accepted work preserved)
--   -- as C: late application
--   set local request.jwt.claims = '{"role":"authenticated","sub":"<UUID-C>"}';
--   savepoint s; select public.wf_apply('R','late'); rollback to savepoint s;                -- expect ERROR 42501 (closed)
--   -- history append-only + no duplicate history/notification rows after any of the above:
--   select application_id, status, count(*) from public.next_wf_application_history group by 1,2 having count(*) > 1;  -- expect 0 rows (each transition recorded exactly once)
--   rollback;  -- ALWAYS ROLLBACK — nothing persists
-- ============================================================================

-- ============================================================================
-- v16.2.3 SECTIONS (32–33) — pgcrypto schema fix + APPLIED inventory.
-- 0030 was APPLIED by the owner on 2026-12-20 (SQL Editor, uvzreyitzqmncfqdkzwy,
-- "Success. No rows returned."). The agent never executes SQL. §32 verifies the
-- pgcrypto function lives in schema `extensions` (NOT public) and that the
-- migration source uses the extensions-qualified call. §33 is the live object
-- inventory with the 20-function reconciliation.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 32. Pgcrypto schema check (read-only). Expect: gen_random_bytes exists ONCE,
--     in schema 'extensions' with signature (integer); ZERO rows in 'public';
--     a read-only runtime probe returns exactly 8 bytes; wf_gen_ref source calls
--     extensions.gen_random_bytes(8) and never public.gen_random_bytes.
-- ----------------------------------------------------------------------------
select n.nspname as function_schema, p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.proname = 'gen_random_bytes'
  order by 1;
-- expect: exactly 1 row: function_schema='extensions', identity_args='integer'
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where p.proname = 'gen_random_bytes' and n.nspname = 'extensions') = 1 as gen_random_bytes_in_extensions,   -- expect true
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where p.proname = 'gen_random_bytes' and n.nspname = 'public') = 0 as gen_random_bytes_not_in_public,     -- expect true
  octet_length(extensions.gen_random_bytes(8)) = 8 as runtime_probe_returns_8_bytes,                           -- expect true (read-only)
  (select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'wf_gen_ref')
    like '%extensions.gen_random_bytes(8)%' as wf_gen_ref_uses_extensions_schema,                          -- expect true
  (select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'wf_gen_ref')
    not like '%public.gen_random_bytes%' as wf_gen_ref_has_no_public_schema_ref;                              -- expect true

-- ----------------------------------------------------------------------------
-- 33. APPLIED object inventory + 20-function reconciliation (live counts; the owner's
--     post-application check reported 10 tables / 2 views / 20 functions / 1 pgcrypto
--     generator — the counts below are the live expectations).
--     FUNCTION COUNT RECONCILIATION: migration 0030 creates EXACTLY 20 wf_* functions
--     with 20 DISTINCT names and ZERO overloads — 14 public RPCs (granted to
--     authenticated) + 6 internal helpers (revoked from every role):
--       RPCs (14): wf_create_project, wf_update_project, wf_set_project_status,
--         wf_apply, wf_set_application_status, wf_make_offer, wf_respond_to_offer,
--         wf_add_milestone, wf_set_milestone_status, wf_submit_report,
--         wf_set_report_status, wf_save_profile, wf_request_verification,
--         wf_mark_notification_read
--       helpers (6): wf__transition, wf_append_history, wf_notify,
--         wf_assert_active_user, wf_gen_ref, wf_set_updated_at
--     17 are SECURITY DEFINER; 3 invokers (wf_set_updated_at trigger, wf_gen_ref,
--     wf_assert_active_user). Therefore a live count of 20 is EXACTLY EXPECTED; an
--     earlier expectation of 19 was a miscount (one function missed in the tally).
--     No extra/overloaded signature exists — compare row-by-row with the list below.
-- ----------------------------------------------------------------------------
select count(*) as wf_tables from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname like 'next_wf_%' and c.relkind = 'r';
-- expect 10
select count(*) as wf_views from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname like 'next_wf_%' and c.relkind = 'v';
-- expect 2 (next_wf_public_profiles, next_wf_report_summary)
select count(*) as wf_functions from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and left(p.proname, 3) = 'wf_';
-- expect 20 (14 RPCs + 6 helpers; 0 overloads — distinct pronames = 20)
select p.proname, pg_get_function_identity_arguments(p.oid) as identity_args,
       p.prosecdef as security_definer,
       p.proconfig as function_config,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_can_execute
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and left(p.proname, 3) = 'wf_'
  order by p.proname;
-- expect 20 rows; compare each signature against the 20 listed in the §33 comment
-- above (the migration's full signature list). auth_can_execute = t for the 14
-- RPCs, f for the 6 helpers.
