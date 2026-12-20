-- ============================================================================
-- NEXT v14.36.0 — POST-APPLICATION VERIFICATION for migration
--   supabase/migrations/0025_next_post_comments_update_columns.sql
-- *** READ-ONLY (SELECTs only). Run AFTER applying 0025 in the SQL Editor of
-- *** the dedicated next-nigeria project only (ref uvzreyitzqmncfqdkzwy).
-- *** Never run in a WELLCOME / WELLCOME HYBRID / WELLCOME TRANS project.
-- *** The agent does not execute SQL; the owner runs this manually.
--
-- Every query below is ASSERTION-STYLE: each returns named boolean/count
-- columns whose EXPECTED value is stated in the comment. A check passes only
-- if the returned value equals the expected value. Any mismatch = STOP.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Direct column-level UPDATE grants for authenticated:
--    expect EXACTLY 2 rows (body, updated_at) and none on the four
--    identity/timestamp columns.
-- ----------------------------------------------------------------------------
select column_name from information_schema.column_privileges
  where grantee='authenticated' and table_schema='public'
    and table_name='next_post_comments' and privilege_type='UPDATE'
  order by column_name;                                     -- expect: body, updated_at

-- 1b. Assertion form (expect all booleans as stated):
select
  (select count(*) from information_schema.column_privileges
     where grantee='authenticated' and table_schema='public'
       and table_name='next_post_comments' and privilege_type='UPDATE') = 2
    as auth_column_update_count_is_2,
  (select count(*) from information_schema.column_privileges
     where grantee='authenticated' and table_schema='public'
       and table_name='next_post_comments' and privilege_type='UPDATE'
       and column_name in ('body','updated_at')) = 2
    as auth_update_only_body_updated_at,
  (select count(*) from information_schema.column_privileges
     where grantee='authenticated' and table_schema='public'
       and table_name='next_post_comments' and privilege_type='UPDATE'
       and column_name in ('id','post_id','author_id','created_at')) = 0
    as auth_no_update_on_identity_columns;
-- expect: true, true, true

-- ----------------------------------------------------------------------------
-- 2. NO table-level UPDATE for authenticated / anon / PUBLIC (direct grants).
--    expect 0 rows from the listing; assertion form below.
-- ----------------------------------------------------------------------------
select grantee, privilege_type from information_schema.table_privileges
  where table_schema='public' and table_name='next_post_comments'
    and privilege_type='UPDATE';                            -- expect 0 rows
select
  (select count(*) from information_schema.table_privileges
     where table_schema='public' and table_name='next_post_comments'
       and privilege_type='UPDATE'
       and grantee in ('authenticated','anon','PUBLIC')) = 0
    as no_table_level_update_for_client_roles;            -- expect true

-- ----------------------------------------------------------------------------
-- 3. PUBLIC ACL inspection (PUBLIC = grantee OID 0 in relacl/attacl — NOT
--    queried via has_column_privilege('PUBLIC',...)). aclexplode() exposes
--    every ACL entry; filter grantee = 0.
--    Expect: no UPDATE entry for PUBLIC on the table or on ANY column.
--    ONLY UPDATE is asserted: 0025 revokes UPDATE from PUBLIC and does not
--    revoke unrelated SELECT/INSERT/DELETE privileges, so no "no ACL entries
--    at all" assertion is made — unrelated PUBLIC entries cannot fail this.
-- ----------------------------------------------------------------------------
-- NOTE: coalesce(relacl, acldefault('r', relowner)) expands the DEFAULT ACL
-- when relacl IS NULL (aclexplode(NULL) would silently return no rows); for
-- tables the default ACL grants PUBLIC nothing, so expectations hold either way,
-- but the explicit form is version-correct.
select 'table' as level, a.privilege_type from pg_class c,
  aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
  where c.oid = 'public.next_post_comments'::regclass
    and a.grantee = 0 and a.privilege_type = 'UPDATE';    -- expect 0 rows
select attname, a.privilege_type from pg_attribute att,
  aclexplode(att.attacl) a
  where att.attrelid = 'public.next_post_comments'::regclass
    and att.attnum > 0 and not att.attisdropped
    and a.grantee = 0 and a.privilege_type = 'UPDATE';    -- expect 0 rows
-- assertion form (expect true):
select
  (select count(*) from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
     where c.oid='public.next_post_comments'::regclass
       and a.grantee=0 and a.privilege_type='UPDATE') = 0 as public_no_table_update,
  (select count(*) from pg_attribute att, aclexplode(att.attacl) a
     where att.attrelid='public.next_post_comments'::regclass
       and att.attnum>0 and not att.attisdropped
       and a.grantee=0 and a.privilege_type='UPDATE') = 0 as public_no_column_update;
-- expect: true, true
-- (column ACLs: a NULL attacl means the column inherits the TABLE acl, which the
--  relacl query above already covers; explicit column ACLs are checked here.)
-- Only UPDATE is asserted for PUBLIC (see header note): the two UPDATE
-- assertions above (public_no_table_update, public_no_column_update) are the
-- complete PUBLIC check.

-- ----------------------------------------------------------------------------
-- 4. RECURSIVE role-inheritance check for authenticated and anon.
--    DIRECTION: pg_auth_members(roleid, member) means "member is a member of
--    roleid", so climbing from member -> roleid walks UP to ancestor roles
--    whose privileges the member inherits. The CTE is seeded with the two
--    roles themselves (so their own direct grants are included) and recursed
--    over nested memberships, tracking which root role each ancestor was
--    reached from. The check is deliberately CONSERVATIVE: it follows every
--    membership edge regardless of NOINHERIT/inherit_option, so on PG16+ it
--    may list a non-inheriting membership as a potential leak (false
--    positive, safe direction). The AUTHORITATIVE effective checks are in
--    section 5: has_table_privilege / has_column_privilege apply the running
--    server version's actual inheritance semantics (incl. inherit_option on
--    PG16+).
--    PER-ROLE EXPECTATIONS:
--      * authenticated: inherited TABLE-LEVEL UPDATE = 0 and inherited
--        identity-column (id/post_id/author_id/created_at) UPDATE = 0.
--        (body/updated_at column UPDATE for authenticated itself is intended
--        and therefore not counted as a leak for this root.)
--      * anon: inherited TABLE-LEVEL UPDATE = 0 and inherited UPDATE on
--        EVERY column (incl. body/updated_at) = 0 — anon is intended to hold
--        no UPDATE at all.
--    NOTE: migration 0025 REMOVES direct grants from authenticated/anon/
--    PUBLIC only; it does NOT remove grants held by ancestor roles — an
--    inherited privilege is DETECTED here and, if found, must be fixed by
--    revoking from that ancestor role. 0025 does not claim to prevent
--    inherited privileges.
--    expect: all leak counts = 0 (0 rows in the listing form)
-- ----------------------------------------------------------------------------
-- 4a. listing form (expect 0 rows):
with recursive role_tree as (
  select r.rolname as root_role, r.rolname as role_name, 0 as depth
    from pg_roles r
    where r.rolname in ('authenticated','anon')
  union
  select rt.root_role, mr.roleid::regrole::text, rt.depth + 1
    from role_tree rt
    join pg_auth_members mr on mr.member::regrole::text = rt.role_name
),
leaks as (
  select rt.root_role, rt.role_name,
    exists (select 1 from information_schema.table_privileges tp
             where tp.grantee = rt.role_name and tp.table_schema='public'
               and tp.table_name='next_post_comments' and tp.privilege_type='UPDATE')
      as inherited_table_update,
    exists (select 1 from information_schema.column_privileges cp
             where cp.grantee = rt.role_name and cp.table_schema='public'
               and cp.table_name='next_post_comments' and cp.privilege_type='UPDATE')
      as inherited_any_column_update,
    exists (select 1 from information_schema.column_privileges cp
             where cp.grantee = rt.role_name and cp.table_schema='public'
               and cp.table_name='next_post_comments' and cp.privilege_type='UPDATE'
               and cp.column_name in ('id','post_id','author_id','created_at'))
      as inherited_identity_column_update
  from role_tree rt
)
select distinct root_role, role_name as ancestor_role,
  inherited_table_update, inherited_any_column_update, inherited_identity_column_update
from leaks
where (root_role = 'authenticated' and (inherited_table_update or inherited_identity_column_update))
   or (root_role = 'anon' and (inherited_table_update or inherited_any_column_update));
-- expect: 0 rows
-- 4b. assertion form (expect 0, 0, 0, 0):
with recursive role_tree as (
  select r.rolname as root_role, r.rolname as role_name, 0 as depth
    from pg_roles r
    where r.rolname in ('authenticated','anon')
  union
  select rt.root_role, mr.roleid::regrole::text, rt.depth + 1
    from role_tree rt
    join pg_auth_members mr on mr.member::regrole::text = rt.role_name
),
leaks as (
  select rt.root_role, rt.role_name,
    exists (select 1 from information_schema.table_privileges tp
             where tp.grantee = rt.role_name and tp.table_schema='public'
               and tp.table_name='next_post_comments' and tp.privilege_type='UPDATE')
      as inherited_table_update,
    exists (select 1 from information_schema.column_privileges cp
             where cp.grantee = rt.role_name and cp.table_schema='public'
               and cp.table_name='next_post_comments' and cp.privilege_type='UPDATE')
      as inherited_any_column_update,
    exists (select 1 from information_schema.column_privileges cp
             where cp.grantee = rt.role_name and cp.table_schema='public'
               and cp.table_name='next_post_comments' and cp.privilege_type='UPDATE'
               and cp.column_name in ('id','post_id','author_id','created_at'))
      as inherited_identity_column_update
  from role_tree rt
)
select
  count(*) filter (where root_role = 'authenticated'
      and (inherited_table_update or inherited_identity_column_update))
    as auth_inherited_leak_count,                    -- expect 0 (table-level or identity-column UPDATE inherited by authenticated)
  count(*) filter (where root_role = 'anon'
      and (inherited_table_update or inherited_any_column_update))
    as anon_inherited_leak_count,                    -- expect 0 (table-level or ANY column UPDATE incl. body/updated_at inherited by anon)
  count(*) filter (where (root_role = 'authenticated' and (inherited_table_update or inherited_identity_column_update))
      or (root_role = 'anon' and (inherited_table_update or inherited_any_column_update)))
    as inheritance_leak_count,                      -- expect 0 (total)
  count(*) filter (where inherited_table_update)
    as inherited_table_level_update_count            -- expect 0 (table-level UPDATE held by ANY ancestor of either role)
from leaks;
-- expect: 0, 0, 0, 0
-- 4c. (informational: full ancestor list per root role)
with recursive role_tree as (
  select r.rolname as root_role, r.rolname as role_name, 0 as depth
    from pg_roles r
    where r.rolname in ('authenticated','anon')
  union
  select rt.root_role, mr.roleid::regrole::text, rt.depth + 1
    from role_tree rt
    join pg_auth_members mr on mr.member::regrole::text = rt.role_name
)
select distinct root_role, role_name, max(depth) as depth
from role_tree group by root_role, role_name order by root_role, role_name;

-- ----------------------------------------------------------------------------
-- 5. EFFECTIVE per-column privileges via has_column_privilege.
--    authenticated (expect true,true,false,false,false,false):
-- ----------------------------------------------------------------------------
select
  has_column_privilege('authenticated','public.next_post_comments','body','UPDATE')       as auth_upd_body,        -- true
  has_column_privilege('authenticated','public.next_post_comments','updated_at','UPDATE') as auth_upd_updated_at,-- true
  has_column_privilege('authenticated','public.next_post_comments','id','UPDATE')         as auth_upd_id,         -- false
  has_column_privilege('authenticated','public.next_post_comments','post_id','UPDATE')    as auth_upd_post_id,    -- false
  has_column_privilege('authenticated','public.next_post_comments','author_id','UPDATE')   as auth_upd_author_id,  -- false
  has_column_privilege('authenticated','public.next_post_comments','created_at','UPDATE') as auth_upd_created_at; -- false
-- anon (expect all false):
select
  has_table_privilege('anon','public.next_post_comments','UPDATE') as anon_eff_update,      -- false
  has_column_privilege('anon','public.next_post_comments','body','UPDATE')       as anon_upd_body,        -- false
  has_column_privilege('anon','public.next_post_comments','updated_at','UPDATE') as anon_upd_updated_at,-- false
  has_column_privilege('anon','public.next_post_comments','id','UPDATE')         as anon_upd_id,         -- false
  has_column_privilege('anon','public.next_post_comments','post_id','UPDATE')    as anon_upd_post_id,    -- false
  has_column_privilege('anon','public.next_post_comments','author_id','UPDATE')  as anon_upd_author_id,  -- false
  has_column_privilege('anon','public.next_post_comments','created_at','UPDATE') as anon_upd_created_at;-- false
-- note: has_table_privilege(...,'UPDATE') is true if ANY column grants UPDATE;
-- for authenticated that is expected true (body/updated_at only) — the direct
-- table-level listing in §2 (0 rows) proves there is no table-level UPDATE.
select has_table_privilege('authenticated','public.next_post_comments','UPDATE') as auth_eff_update_any_column; -- true (via columns only)

-- ----------------------------------------------------------------------------
-- 6. RLS still enabled AND forced; the 15-minute author-only UPDATE policy
--    is intact (expect t/t and 1 row whose qual/with_check contain the
--    15-minute interval and author_id = auth.uid()).
-- ----------------------------------------------------------------------------
select relname,
  relrowsecurity  as rls_enabled,   -- expect true
  relforcerowsecurity as rls_forced  -- expect true
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and relname='next_post_comments';
select policyname, cmd, roles, qual, with_check from pg_policies
  where schemaname='public' and tablename='next_post_comments' and cmd='UPDATE';
-- expect exactly 1 row: "Authors edit own recent comments", roles={authenticated},
-- qual contains "created_at > now() - interval '15 minutes'" and
-- "author_id = (select auth.uid())", with_check contains "author_id = (select auth.uid())"
-- assertion form (expect true, true, true):
select
  (select count(*) from pg_policies where schemaname='public' and tablename='next_post_comments' and cmd='UPDATE'
     and policyname='Authors edit own recent comments') = 1 as update_policy_present,
  (select count(*) from pg_policies where schemaname='public' and tablename='next_post_comments' and cmd='UPDATE'
     and qual ilike '%15 minutes%' and qual ilike '%author_id = (select auth.uid())%'
     and with_check ilike '%author_id = (select auth.uid())%') = 1 as policy_qual_withcheck_intact,
  (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relname='next_post_comments'
       and c.relrowsecurity and c.relforcerowsecurity) = 1 as rls_enabled_and_forced;
-- expect: true, true, true

-- ----------------------------------------------------------------------------
-- 7. All other comment policies intact (expect SELECT/INSERT/DELETE rows too).
-- ----------------------------------------------------------------------------
select policyname, cmd from pg_policies
  where schemaname='public' and tablename='next_post_comments'
  order by cmd, policyname;

-- ----------------------------------------------------------------------------
-- 8. SELECT / INSERT / DELETE grants from 0024 preserved for authenticated;
--    anon holds nothing (expect DELETE/INSERT/SELECT counts=1 each, anon=0).
-- ----------------------------------------------------------------------------
select grantee, privilege_type, count(*) from information_schema.table_privileges
  where table_schema='public' and table_name='next_post_comments'
  group by grantee, privilege_type order by grantee, privilege_type;
-- expect authenticated: DELETE, INSERT, SELECT (no UPDATE); anon: no rows
select
  (select count(*) from information_schema.table_privileges
     where grantee='authenticated' and table_schema='public'
       and table_name='next_post_comments' and privilege_type in ('SELECT','INSERT','DELETE')) = 3
    as other_grants_preserved,                                     -- expect true
  (select count(*) from information_schema.table_privileges
     where grantee='anon' and table_schema='public' and table_name='next_post_comments') = 0
    as anon_no_table_privileges,                                  -- expect true
  (select count(*) from information_schema.column_privileges
     where grantee='anon' and table_schema='public' and table_name='next_post_comments') = 0
    as anon_no_column_privileges;                                 -- expect true

-- ----------------------------------------------------------------------------
-- 9. Administrative roles unaffected by 0025 (expect true, true).
-- ----------------------------------------------------------------------------
select
  has_table_privilege('service_role','public.next_post_comments','UPDATE') as service_role_keeps_update, -- true (bypasses RLS by design)
  (select rolsuper from pg_roles where rolname='postgres') as postgres_is_superuser;                            -- true

-- ----------------------------------------------------------------------------
-- 10. WELLCOME isolation guard (expect 0 rows total).
-- ----------------------------------------------------------------------------
select 'table' as kind, table_name from information_schema.tables
  where table_schema in ('public','storage') and table_name ilike '%wellcome%'
union all
select 'policy', policyname from pg_policies where policyname ilike '%wellcome%'
union all
select 'bucket', name from storage.buckets where name ilike '%wellcome%';
-- expect: 0 rows

-- ============================================================================
-- Live behavioural checks (manual, one transaction ended by a full ROLLBACK —
-- see docs/0025-APPLY-INSTRUCTIONS.md; each expected 42501 denial is wrapped
-- in its own SAVEPOINT / ROLLBACK TO SAVEPOINT): as the comment author within
-- 15 minutes, UPDATE body/updated_at succeeds; UPDATE id | post_id |
-- author_id | created_at fails with 42501; after 15 minutes even body is
-- denied by RLS.
-- ============================================================================
