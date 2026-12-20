# 0030 — Apply instructions (owner-only) — NEXT v16.2.0 Workforce cloud

> **OPERATIONAL STATUS (current): `0030` = APPLIED. DO NOT RERUN.**
> Applied exactly once by the project owner on **2026-12-20** in the Supabase SQL
> Editor of `uvzreyitzqmncfqdkzwy` ("Success. No rows returned."). Everything below
> marked **[HISTORICAL — pre-application context]** is kept only for the audit
> trail; it describes the state *before* that application and is NOT an instruction to
> apply anything now.

**STATUS: APPLIED (owner-executed).** The project owner applied
`supabase/migrations/0030_next_workforce_cloud.sql` manually in the Supabase SQL
Editor of the dedicated NEXT project (`uvzreyitzqmncfqdkzwy`) on **2026-12-20**;
reported result: **"Success. No rows returned."** Post-application object check
(owner-run): **10 `next_wf_*` tables, 2 views, 20 `wf_*` functions, 1 pgcrypto
generator (`extensions.gen_random_bytes`)** — see verification §33 for the live
queries and the 20-function reconciliation (the migration creates exactly 20 distinct
`wf_*` functions, zero overloads: 14 public RPCs + 6 internal helpers, so 20 is the
expected count; an earlier tally of 19 was a miscount). **DO NOT RERUN** — the file
is apply-once. The agent never executes SQL; the record above is the owner's reported
execution, not an agent action.

**v16.2.3 pgcrypto note:** on this project pgcrypto 1.3 is installed in schema
`extensions`, so the generator is `extensions.gen_random_bytes(integer)` — there is
NO `public.gen_random_bytes`. The migration source uses the schema-qualified call
`extensions.gen_random_bytes(8)` (v16.2.3 synchronises the packaged file to the
applied version; this is the ONLY line that differs from the pre-application package —
no DDL, function body, policy or grant was changed after application). Verification
§32 checks the function schema and an 8-byte runtime probe.

## Migration numbering (resolved discrepancy) **[HISTORICAL — pre-application context]**
`supabase/migrations/` contained **30 files**, but the numeric prefixes ran
0001–0029 with **duplicates at 0010 and 0014 and no 0012** — so "30 migrations"
(count of files) ≠ "through 0030" (max prefix was **0029**). At packaging time no
`0030*` file existed, therefore the next forward-only migration was numbered
**`0030_next_workforce_cloud.sql`** — that file now exists and is **APPLIED**
(see the operational status above; DO NOT RERUN).
Live `supabase_migrations.schema_migrations` inspection was **BLOCKED** for the
agent (no authorised owner credentials). Before applying, the owner confirmed in
the SQL Editor **[HISTORICAL — done before the 2026-12-20 application]**:

```sql
select version from supabase_migrations.schema_migrations order by version desc limit 8;
-- expect max version <= 0029 and no 0030 row
```

## Pre-application read-only inspection **[HISTORICAL — pre-application context; the
## owner ran these before the 2026-12-20 application and they returned as expected]**
## (dedicated project only — ref `uvzreyitzqmncfqdkzwy`, never a WELLCOME* project)
## (v16.2.3: the owner already ran these BEFORE applying — all returned 0 rows /
## 1 row as expected: no next_wf_* objects, no wf_* functions, profiles + is_next_admin present.)

```sql
select table_name from information_schema.tables where table_schema='public'
  and table_name like 'next_wf_%';            -- expect 0 rows BEFORE apply; 12 rows AFTER (10 tables + 2 views)
select policyname from pg_policies where schemaname='public'
  and tablename like 'next_wf_%';              -- expect 0 rows
select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and proname like 'wf\_%';  -- expect 0 rows BEFORE apply; 20 rows AFTER (see verification §33)
-- dependencies exist:
select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname in ('profiles');  -- expect >=1 (profiles)
select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and proname='is_next_admin';    -- expect 1 row
```

## Apply — DONE **[this section is now historical record, not an instruction]**
(owner, **2026-12-20**, "Success. No rows returned." — **DO NOT RERUN**)
`supabase/migrations/0030_next_workforce_cloud.sql` was run **exactly once** in the
SQL Editor of the dedicated project. The file is additive only: it creates new
`next_wf_*` tables, views, functions and policies; it does not alter any
existing table, policy, function or migration. Post-application counts (owner-run):
10 tables + 2 views + 20 wf_* functions + 1 pgcrypto generator in `extensions`.

## Post-application verification (read-only)
Run `supabase/verification/0030_workforce_cloud_verification.sql` and check every
EXPECTED comment. Section 14–16 contains the manual two-account behavioural
script (savepoints + ROLLBACK) with expected SQLSTATEs (42501 / 23505 / P0002).

## Cross-account smoke (BLOCKED until test credentials are supplied)
With two authorised test accounts (A=owner, B=worker): A creates + publishes a
project; B discovers it in Opportunities, applies; A reviews → shortlists →
offers; B accepts → starts work; milestones → completion; both see the same
statuses and each receives in-app `next_wf_notifications`. The agent cannot run
this without credentials — it remains **BLOCKED**, not simulated.

## Rollback
See `docs/0030-ROLLBACK-INSTRUCTIONS.md` (destructive to the NEW objects only;
requires explicit owner approval; never touches 0001–0029 objects).
