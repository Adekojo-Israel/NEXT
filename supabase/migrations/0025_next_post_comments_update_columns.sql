-- ============================================================================
-- NEXT v14.36.0 — security correction: column-level UPDATE on post comments.
-- *** PENDING USER APPLICATION — NOT YET APPLIED. ***
-- Forward-only follow-up to 0024. Do NOT edit or rerun 0024 (already applied
-- once and verified). Do NOT rerun 0022/0023. Run EXACTLY ONCE in the
-- dedicated `next-nigeria` Supabase project only (project ref
-- uvzreyitzqmncfqdkzwy, https://uvzreyitzqmncfqdkzwy.supabase.co).
-- Never run in a WELLCOME, WELLCOME HYBRID or WELLCOME TRANS project.
-- The agent never executes SQL; the owner applies this manually.
--
-- Problem: migration 0024 granted the `authenticated` role table-level
-- UPDATE on public.next_post_comments ("grant select, insert, update, delete
-- ... to authenticated"), permitting attempted writes to ALL six columns
-- (id, post_id, author_id, body, created_at, updated_at). The RLS UPDATE
-- policy ("Authors edit own recent comments": author within 15 minutes,
-- author_id must remain auth.uid()) blocks foreign rows, but the table-level
-- grant still allows an author to attempt changing a comment's identity
-- (id), post association (post_id), authorship (author_id) or creation
-- timestamp (created_at) on their own recent comment.
--
-- Fix (narrowly scoped, privilege reduction only — no policy change, no RLS
-- change, no data change):
--   * REVOKE table-level UPDATE from authenticated, anon AND PUBLIC;
--   * REVOKE column-level UPDATE on ALL six columns from authenticated,
--     anon AND PUBLIC — revoking the table-level grant does NOT remove
--     pre-existing column-level grants in PostgreSQL, so they are revoked
--     explicitly to guarantee no excessive column UPDATE survives;
--   * GRANT UPDATE on ONLY the two mutable columns (body, updated_at) to
--     authenticated.
-- SELECT / INSERT / DELETE grants from 0024 are untouched; RLS policies
-- (incl. the 15-minute author-only UPDATE policy) are untouched; RLS stays
-- enabled and forced; service_role / postgres are not named by any
-- statement and keep full administrative access (service_role bypasses RLS
-- by design).
--
-- Prechecks (read-only, run first — should confirm 0024 is applied):
--   select relname, relrowsecurity, relforcerowsecurity from pg_class
--     where relname = 'next_post_comments';                    -- expect t/t
--   select policyname, cmd from pg_policies where tablename='next_post_comments';
--   select grantee, privilege_type from information_schema.table_privileges
--     where table_name='next_post_comments';   -- UPDATE present for authenticated BEFORE
--   select grantee, column_name, privilege_type from information_schema.column_privileges
--     where table_name='next_post_comments' and privilege_type='UPDATE';  -- inspect BEFORE
--
-- Verification after applying (read-only, assertion-style):
--   supabase/verification/0025_post_comment_update_columns_verification.sql
-- plus the live behavioural checks in docs/0025-APPLY-INSTRUCTIONS.md
-- (one transaction ended by a full ROLLBACK; each expected 42501 denial is
--  wrapped in its own SAVEPOINT / ROLLBACK TO SAVEPOINT so the test continues).
-- ============================================================================

begin;

-- 1) Remove ALL table-level UPDATE for the client-facing roles.
revoke update on public.next_post_comments from authenticated;
revoke update on public.next_post_comments from anon;     -- defensive; anon has no grants from 0024
revoke update on public.next_post_comments from public;   -- defensive; PUBLIC must hold no table-level UPDATE

-- 2) Remove ALL column-level UPDATE for the client-facing roles.
--    Table-level REVOKE does not cascade to column-level ACL entries, so
--    every column is revoked explicitly (no-op for columns never granted).
revoke update (id, post_id, author_id, body, created_at, updated_at)
  on public.next_post_comments from authenticated;
revoke update (id, post_id, author_id, body, created_at, updated_at)
  on public.next_post_comments from anon;
revoke update (id, post_id, author_id, body, created_at, updated_at)
  on public.next_post_comments from public;

-- 3) Grant the intended narrow privilege: only the two mutable columns.
grant update (body, updated_at) on public.next_post_comments to authenticated;

-- 4) Defensive re-assertion that nothing else changed (no-ops if already true):
alter table public.next_post_comments enable row level security;
alter table public.next_post_comments force row level security;

commit;

-- Post-apply expectations (all asserted by the verification script):
--   * no table-level UPDATE for authenticated / anon / PUBLIC (direct listings + ACL);
--   * no column-level UPDATE on id/post_id/author_id/created_at for any of them;
--   * PUBLIC (grantee OID 0 in relacl/attacl via aclexplode) has no UPDATE anywhere;
--   * authenticated has UPDATE on body and updated_at ONLY (has_column_privilege);
--   * recursive pg_auth_members check: authenticated inherits no table-level
--     or identity-column UPDATE; anon inherits no table-level or ANY-column
--     UPDATE — ancestor-role grants are DETECTED, not removed, by 0025;
--   * anon effective UPDATE = false on table and every column;
--   * service_role still has UPDATE and postgres is still superuser;
--   * pg_policies still has "Authors edit own recent comments" FOR UPDATE with the
--     15-minute author-only qual/with_check; pg_class still t/t for RLS;
--   * SELECT/INSERT/DELETE grants from 0024 preserved.
