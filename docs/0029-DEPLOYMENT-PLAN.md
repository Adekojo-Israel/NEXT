# NEXT v15.0.0 — consolidated SQL deployment plan (migration 0029)

**Project boundary:** dedicated NEXT Supabase project only — `next-nigeria`,
ref `uvzreyitzqmncfqdkzwy` (`https://uvzreyitzqmncfqdkzwy.supabase.co`).
**Never** run any of this in WELLCOME, WELLCOME HYBRID or WELLCOME TRANS.
The agent never executes SQL; the owner applies files manually in the SQL Editor.

## Current state (owner-reported / recorded, not agent-verified)
- Migrations 0001–0028 are applied. 0028 (community incidents) was executed by
  the owner in the SQL Editor; owner-supplied live results recorded RLS
  enabled+forced on all four `next_incident*` tables and all six existing-system
  protection checks TRUE. The agent did not run or verify these.
- The v14.40.0 verification file had a missing statement-terminating semicolon
  (after the `col_resolvedat_update` expression). **Fixed in v15.0.0**:
  `supabase/verification/0028_incidents_verification.sql` is now a single
  consolidated statement returning ONE result table (component, check_name,
  expected, actual, PASS/FAIL/NOT VERIFIED). Re-run it to re-verify 0028.

## Files to execute, IN THIS ORDER (each exactly once)

| # | File | Purpose | Status |
|---|------|---------|--------|
| 1 | `supabase/migrations/0029_next_health_requests_learning_lessons.sql` | Creates `next_health_requests`, `next_health_request_history`, `next_learning_lessons` + RLS/policies/triggers/grants/realtime | **PENDING USER APPLICATION** |
| 2 | `supabase/verification/0029_health_learning_verification.sql` | ONE consolidated read-only verification table for 0029 | run after #1 |
| 3 | `supabase/verification/0028_incidents_verification.sql` (corrected, consolidated) | re-verify 0028 in one table | read-only, any time after 0028 |

Do NOT rerun or edit migrations 0001–0028. Do not rerun 0029 once applied.

## Prechecks (read-only, expect no rows / deps present)
```sql
select table_name from information_schema.tables where table_schema='public'
  and table_name in ('next_health_requests','next_health_request_history','next_learning_lessons');
select proname from pg_proc where proname in
  ('set_next_health_request_updated_at','next_record_health_request_status_change','set_next_learning_lesson_updated_at');
select to_regclass('public.is_next_admin') as admin_fn, to_regclass('auth.users') as users;
```

## Apply + verify
1. SQL Editor → confirm project ref `uvzreyitzqmncfqdkzwy` → paste file #1 → Run once.
2. New query → run file #2 → every row must be PASS except the four
   `live-behaviour` rows, which are NOT VERIFIED by SQL alone.
3. New query → run file #3 → every row PASS except its `live-behaviour` rows
   (NOT VERIFIED).
4. Live behavioural matrix (manual, ONE transaction, full ROLLBACK at the end;
   each expected denial in its own SAVEPOINT — same pattern as
   `docs/0028-APPLY-INSTRUCTIONS.md`):
   - citizen inserts a health request → status pinned `submitted`;
   - citizen tries `update … set status='resolved'` → 42501 (policy limits new
     status to submitted/cancelled); citizen tries `set requester_id=…` → 42501
     (column-level grant); `delete` → 42501 (no DELETE grant);
   - a DIFFERENT citizen selects the request → 0 rows (owner/admin only);
   - anon select → 42501;
   - admin changes status → trigger appends a `next_health_request_history` row
     with the real `auth.uid()`; history has no UPDATE/DELETE grant (42501);
   - anon selects lessons → only `is_published = true` rows; non-admin lesson
     insert → 42501;
   - `rollback;`

## Rollback (WARNING: partially irreversible — see below)
0029 is additive (only `create … if not exists` new objects). Safe rollback **only
before any rows are used**:
```sql
begin;
drop trigger if exists next_health_request_status_change_trigger on public.next_health_requests;
drop trigger if exists next_health_request_updated_at_trigger on public.next_health_requests;
drop trigger if exists next_learning_lesson_updated_at_trigger on public.next_learning_lessons;
drop function if exists public.next_record_health_request_status_change();
drop function if exists public.set_next_health_request_updated_at();
drop function if exists public.set_next_learning_lesson_updated_at();
drop table if exists public.next_health_request_history;
drop table if exists public.next_health_requests;
drop table if exists public.next_learning_lessons;
-- remove lesson table from realtime if present:
alter publication supabase_realtime drop table public.next_learning_lessons;
rollback;  -- rehearse first; commit only after review
```
**Irreversible warning:** `drop table` permanently deletes any citizen health
requests and history already stored — those contain potentially sensitive
health-related information. Prefer disabling access (revoke grants) over
dropping if data exists. Never drop anything in WELLCOME projects.

## New-object inventory (for the SQL deployment inventory)
- Tables: `next_health_requests`, `next_health_request_history`, `next_learning_lessons`
- Functions (security definer, fixed search_path, EXECUTE revoked from public):
  `set_next_health_request_updated_at`, `next_record_health_request_status_change`,
  `set_next_learning_lesson_updated_at`
- Triggers: `next_health_request_updated_at_trigger`, `next_health_request_status_change_trigger`,
  `next_learning_lesson_updated_at_trigger`
- Realtime: `next_learning_lessons` only (health tables deliberately NOT published — sensitive)
- Grants: health tables authenticated-only (SELECT/INSERT on requests + column-level
  UPDATE on 6 editable columns; history SELECT only); lessons anon SELECT +
  authenticated SELECT/INSERT/UPDATE/DELETE (RLS pins writes to admins, reads to published)

---

## 6. One-shot v15 verification (optional)

After both 0028 and 0029 are applied, the whole v15.0.0 surface can be verified
with ONE result grid by running:

    supabase/verification/v15_consolidated_0028_0029_verification.sql

It is a mechanical, read-only wrapper around the corrected
`0028_incidents_verification.sql` and `0029_health_learning_verification.sql`
(component values are prefixed `0028/…` and `0029/…`). Running the two
per-migration files separately is equally valid — the wrapper just saves one
result pane. Status values: PASS / FAIL / NOT VERIFIED.
