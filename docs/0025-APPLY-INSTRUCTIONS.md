# Applying migration 0025 (`0025_next_post_comments_update_columns.sql`) — manual instructions

**Status: APPLIED — CORE PERMISSION VERIFICATION PASSED.** The owner executed migration 0025 exactly once in the
dedicated project; Supabase returned "Success. No rows returned", and a
subsequent read-only verification passed the core permission checks (see
"Post-application record" below). Do **not** rerun, modify, or reapply 0025.
The agent never runs SQL and never touches a live database.

**Target project (only this one):** `next-nigeria` — project ref
`uvzreyitzqmncfqdkzwy`, `https://uvzreyitzqmncfqdkzwy.supabase.co`.
**Never** run in WELLCOME / WELLCOME HYBRID / WELLCOME TRANS.
**Do not edit or rerun 0024** — it is already applied once and verified.
0025 is forward-only and changes only column-level UPDATE privileges on
`public.next_post_comments`.

## What 0025 does
- `revoke update on public.next_post_comments from authenticated, anon, public` (table-level);
- `revoke update (id, post_id, author_id, body, created_at, updated_at) on public.next_post_comments from authenticated, anon, public` — **column-level revokes are explicit** because a table-level REVOKE does not remove existing column-level ACL entries in PostgreSQL; this guarantees no excessive column UPDATE survives;
- `grant update (body, updated_at) on public.next_post_comments to authenticated` — the only UPDATE grant that remains;
- re-asserts `enable`/`force row level security` (no policy changes).

It does **not** touch the RLS policies (the 15-minute author-only
`"Authors edit own recent comments"` UPDATE policy stays intact), does not
change SELECT/INSERT/DELETE grants, does not touch any other table, bucket,
or the report-evidence bucket, and does not affect service_role/backend
privileges.

## Steps
1. Dashboard → confirm project ref `uvzreyitzqmncfqdkzwy` → SQL Editor →
   New query.
2. Precheck (read-only, expect: table exists, RLS t/t, table-level UPDATE
   still present for `authenticated`):
   ```sql
   select relname, relrowsecurity, relforcerowsecurity from pg_class
     where relname='next_post_comments';
   select policyname, cmd from pg_policies where tablename='next_post_comments';
   select distinct privilege_type from information_schema.table_privileges
     where grantee='authenticated' and table_name='next_post_comments';
   ```
3. ~~New query → paste the **entire** `supabase/migrations/0025_...sql` → Run
   **once**.~~ **DONE — applied once by the owner (Supabase: "Success. No rows
   returned"). Do NOT run again.** (For reference only: the script is wrapped
   in begin/commit; if it had errored, inspect with the prechecks first.)
4. New query → run `supabase/verification/0025_post_comment_update_columns_verification.sql`
   (read-only; safe to run any time). **Core checks already passed** — see
   "Post-application record". All expectations are stated per query:
   - §1/§1b UPDATE column privileges for `authenticated` = exactly `body`,
     `updated_at` (`auth_upd_body`/`auth_upd_updated_at` true,
     `auth_upd_id`/`auth_upd_post_id`/`auth_upd_author_id`/`auth_upd_created_at` false);
   - §2 no table-level UPDATE (0 rows);
   - §3 PUBLIC ACL (grantee OID 0) — no UPDATE on table or any column;
   - §4 recursive inheritance: authenticated table-level/identity-column
     leaks = 0; anon table-level/any-column leaks = 0;
   - §5 effective `has_column_privilege` for authenticated/anon as above;
   - §6 RLS enabled+forced and the 15-minute author-only UPDATE policy intact;
   - §7 all comment policies listed; §8 SELECT/INSERT/DELETE preserved, anon = 0;
   - §9 service_role/postgres unaffected; §10 WELLCOME guard = 0 rows.
4b. Effective-privilege review (read-only, assertion-style — every query
   returns named booleans/counts with the EXPECTED value in its comment):
   - §3 PUBLIC is inspected as the ACL grantee **OID 0** via
     `aclexplode(coalesce(relacl, acldefault('r', relowner)))` /
     `aclexplode(att.attacl)` (never via
     `has_column_privilege('PUBLIC',…)`): no UPDATE entry on the table or on
     any column — only UPDATE is asserted; unrelated PUBLIC ACL entries of
     other privilege types are intentionally not checked;
   - §4 **recursive** `pg_auth_members` walk (nested memberships, tracked
     per root role) for `authenticated` and `anon`: authenticated — no
     ancestor holds table-level or identity-column UPDATE; anon — no
     ancestor holds table-level or ANY-column (incl. body/updated_at)
     UPDATE (all leak counts = 0);
   - §5 `has_column_privilege` per column — authenticated: body/updated_at
     true, id/post_id/author_id/created_at false; anon: all false. (Note
     `has_table_privilege(...,'UPDATE')` is true if ANY column grants UPDATE —
     expected true for authenticated via body/updated_at; §2 proves no
     table-level UPDATE exists.);
   - §6 RLS enabled+forced and the 15-minute author-only UPDATE policy
     intact (assertion form);
   - §8 SELECT/INSERT/DELETE preserved, anon holds nothing;
   - §9 `service_role` still has UPDATE and `postgres` is still superuser;
   - §10 WELLCOME guard = 0 rows.

5. Live behavioural check (manual, **one transaction, full ROLLBACK at the
   end**). A statement error such as 42501 aborts the transaction until
   ROLLBACK (or ROLLBACK TO SAVEPOINT), so **each expected-denial UPDATE is
   wrapped in its own SAVEPOINT** and the transaction continues after each
   expected error:
   ```sql
   begin;
   set local role authenticated;
   set local request.jwt.claims = '{"sub":"<comment-author-uid>","role":"authenticated"}';
   -- pick one of that author's comments created < 15 min ago:
   -- (a) allowed: author edits body/updated_at within 15 minutes
   update public.next_post_comments
     set body='edited', updated_at=now()
     where id='<comment-id>';                    -- expect: UPDATE 1
   -- (b) denied columns — each inside its own savepoint so the 42501 error
   --     does not abort the whole transaction:
   savepoint sp_id;
   update public.next_post_comments set id=gen_random_uuid()
     where id='<comment-id>';                    -- expect: ERROR 42501 (insufficient_privilege)
   rollback to savepoint sp_id;
   savepoint sp_post_id;
   update public.next_post_comments set post_id=gen_random_uuid()
     where id='<comment-id>';                    -- expect: ERROR 42501
   rollback to savepoint sp_post_id;
   savepoint sp_author_id;
   update public.next_post_comments set author_id=gen_random_uuid()
     where id='<comment-id>';                    -- expect: ERROR 42501
   rollback to savepoint sp_author_id;
   savepoint sp_created_at;
   update public.next_post_comments set created_at=now()
     where id='<comment-id>';                    -- expect: ERROR 42501
   rollback to savepoint sp_created_at;
   -- (c) RLS denial after 15 minutes (not an error — zero rows matched):
   update public.next_post_comments set body='late edit', updated_at=now()
     where id='<comment-id-older-than-15-min>';  -- expect: UPDATE 0 (RLS policy denies)
   rollback;
   ```
   This independently demonstrates: body+updated_at update succeeds for the
   author within 15 minutes (UPDATE 1); changing id, post_id, author_id and
   created_at is each denied with 42501; editing after 15 minutes is denied
   by RLS (UPDATE 0). Also confirm the app's comment edit flow
   (`NEXTCloud.editPostComment`, which writes only `body` + `updated_at`)
   still works end-to-end.
6. 0025 is now **APPLIED — CORE PERMISSION VERIFICATION PASSED** (steps 2–3 done; core of step 4 passed).
   Step 5 (live behavioural test) is still **NOT RUN** — no live behavioural
   test is claimed as passed. 0025 must never be rerun or reapplied.

## Application note
`src/cloud.js` exposes `editPostComment(commentId, body)` which issues
`.update({ body, updated_at })` — exactly the two columns the new grant
allows — so comment editing keeps working after 0025. Comment creation
(insert), deletion and the feed read paths are unchanged.

## Post-application record (owner execution evidence — 2026-12-14)

- **Application:** migration 0025 was executed **once** by the owner in the
  SQL Editor of the dedicated project `uvzreyitzqmncfqdkzwy`. Supabase
  returned: **"Success. No rows returned"**.
- **Read-only verification (owner-reported results) — PASSED:**
  - RLS enabled and forced = **true**
  - `authenticated` UPDATE `body` = **true**
  - `authenticated` UPDATE `updated_at` = **true**
  - `authenticated` UPDATE `id` = **false**
  - `authenticated` UPDATE `post_id` = **false**
  - `authenticated` UPDATE `author_id` = **false**
  - `authenticated` UPDATE `created_at` = **false**
  - `anon` UPDATE (table) = **false**
  - no direct table-level UPDATE = **true**
  - original UPDATE policy (`"Authors edit own recent comments"`, 15-minute
    author-only) intact = **true**
- **Still NOT RUN (untested — not claimed as passed):** the full
  `0025_post_comment_update_columns_verification.sql` §1–§10 as one
  end-to-end execution (the checks above passed individually; sections not
  individually reported include PUBLIC ACL §3, recursive inheritance §4,
  SELECT/INSERT/DELETE preservation §8, service_role/postgres §9, WELLCOME
  guard §10), and the step-5 live behavioural savepoint test (42501 denials
  on id/post_id/author_id/created_at, UPDATE 1 on body/updated_at, UPDATE 0
  after 15 minutes).
- The packaged migration file keeps its original pre-application header
  comment; the file itself was applied as packaged (sha256
  `844933784e039ad311dd32f819c132eb6706135f41c749fd603a3939780156a5`) and must
  not be edited or rerun.
