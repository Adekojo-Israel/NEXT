# Applying migration 0024 (`0024_next_community_feed.sql`) — manual instructions

**Status: PENDING USER APPLICATION.** Nobody has applied this migration yet. The
agent never executes SQL and never connects to a live database — the project
owner performs every step below manually.

**Target project (only this one):** `next-nigeria` — project ref
`uvzreyitzqmncfqdkzwy`, dashboard URL `https://uvzreyitzqmncfqdkzwy.supabase.co`.
**Never** run any of this in a WELLCOME, WELLCOME HYBRID or WELLCOME TRANS project.
Migrations 0001–0023 are already applied and verified in `next-nigeria` — do
not rerun them.

## Step 0 — Confirm the project
1. Open the Supabase dashboard and select the project whose ref is
   `uvzreyitzqmncfqdkzwy` (URL host matches). The SQL Editor title bar shows
   the project name/ref — verify it is `next-nigeria`.
2. Open **SQL Editor → New query**.
3. Paste `supabase/verification/0024_pre_application_inspection.sql` in full
   and **Run**. It is read-only (SELECTs only).
4. Check the verdict:
   - Section 0.2 (WELLCOME guard) = **0 rows**
   - Section 0.3 (NEXT fingerprint: `profiles`, `next_reports`,
     `next_community_posts`, `next_proposal_votes`, `next_proposal_report_links`,
     `next-report-evidence` bucket, `is_next_admin()`) = **rows present**
   - Section 0.4 dependency columns (`visibility`, `is_anonymous`,
     `published_at`, `moderation_status`, … on `next_community_posts`) = **all listed**
   - Sections 1.1–1.9 (any 0024 object already existing) = **0 rows**
   - Section 2.1 data counts recorded (to compare after applying)
   If anything else: **STOP**, do not apply, investigate.

## Step 1 — Apply the migration
1. In a **new** SQL Editor query, paste the **entire contents** of
   `supabase/migrations/0024_next_community_feed.sql` (do not paste it in
   pieces; do not modify it) and **Run**.
2. 0024 is idempotent by construction (`create … if not exists`,
   `drop policy if exists` + `create policy`, guarded realtime block,
   `on conflict do nothing` on the bucket insert), but run it **exactly once**.
3. If the run errors, **do not re-run blindly** — re-run the pre-application
   inspection to see what was created, fix the cause, then continue.

## Step 2 — Post-application verification (read-only)
1. In a new SQL Editor query, paste the entire
   `supabase/verification/0024_post_application_verification.sql` and **Run**.
2. Confirm every section matches its documented expectation (3 tables +
   columns + CHECKs, 4 indexes, RLS enabled **and forced** on all 3 tables,
   exactly the 10 named policies with the 0009 predicate, authenticated-only
   grants with **0 anon grants**, the private `next-community-media` bucket
   with `public=false`, the 3 storage policies with the corrected
   `array_length(storage.foldername(name),1) = 2` INSERT check, 3 realtime
   publication entries, `next-report-evidence` bucket/policies/objects
   unchanged, data counts equal to the pre-application counts, 0 WELLCOME
   objects).
3. Record the output (screenshot or export) as the verification evidence.

## Step 3 — Two-account live test matrix
Create two test accounts (A = author, B = another active member; make B a
member of group G, and keep a third account C outside G). Sign each in via
the app (anon key only). Then, for each row, record PASS/FAIL + evidence:

| # | Actor | Action | Expected |
|---|-------|--------|----------|
| 1 | A | Create a **public** post with 1 photo via the Community composer | Post appears; photo uploads to `next-community-media` under `<A-uid>/<post-id>/…` |
| 2 | B | Open A's public post; click the photo | Lightbox opens; signed URL (300 s) loads the image |
| 3 | A | Create a **group** post with photo in G | Upload succeeds |
| 4 | B (member of G) | Open the group post photo | Signed URL loads (allowed) |
| 5 | C (not in G) | Try to open the group post photo (signed URL / direct object URL) | **403 denied**; post itself not listed |
| 6 | C | Try to open A's **private** post photo | **403 denied** |
| 7 | A | Open own private post photo | Loads (author allowed) |
| 8 | B or C | Create a post, then have an admin hide it (`moderation_status='hidden'`) or leave `published_at` NULL (scheduled) | Media **denied to everyone incl. author** via storage; post row hidden per 0009 |
| 9 | A | Like A's own and B's public posts; unlike | `next_post_reactions` rows appear/disappear; counts update |
| 10 | C | Like a group post they cannot see | **Denied** (no row) |
| 11 | A, B | Comment on the public post | `next_post_comments` rows appear; comment list renders |
| 12 | C | Comment on a post they cannot see | **Denied** |
| 13 | A | Delete own post with photo | Post, media rows and storage object removed (cascade + owner delete) |
| 14 | B | Try to delete A's post | **Denied** |
| 15 | A | Try to upload a 4th photo to one post | **Denied** (max 3, table + position CHECK) |
| 16 | A | Try to upload into another user's folder (`<B-uid>/...`) | **Denied** (INSERT policy folder[1]=own uid) |
| 17 | A | Try to upload a non-image or >5 MB file | **Denied** (bucket mime/size limits) |
| 18 | anon (signed out) | Any storage/ table access with the anon key | **Denied** (policies are `to authenticated`; grants exclude anon) |
| 19 | B | Reload the feed | Realtime updates show new posts/likes/comments without refresh |
| 20 | A | Create a signed URL, wait past 300 s, reload | Old signed URL expires (TTL works) |

Only after all rows PASS may 0024 be marked **applied + verified** in the
CHANGELOG/QA report. Any FAIL: stop using feed media/likes/comments, keep the
UI's "migration 0024 pending" behaviour honest, and investigate.

## Rollback (only if verification fails and you must)
0024 is purely additive. To roll back manually (SQL Editor, run as owner):
```sql
-- remove realtime entries (if publication exists)
do $$ begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime drop table public.next_post_media;
    alter publication supabase_realtime drop table public.next_post_reactions;
    alter publication supabase_realtime drop table public.next_post_comments;
  end if;
end $$;
drop policy if exists "Active users read media of posts they can read" on storage.objects;
drop policy if exists "Owners upload community post media" on storage.objects;
drop policy if exists "Owners or admins delete community post media" on storage.objects;
-- delete objects first, then bucket, then tables (drops policies/grants with them)
delete from storage.objects where bucket_id='next-community-media';
delete from storage.buckets where name='next-community-media';
drop table if exists public.next_post_media;
drop table if exists public.next_post_reactions;
drop table if exists public.next_post_comments;
```
**Warning:** the rollback deletes community post media/comments/likes — only
use it before real users depend on them, and never in a WELLCOME project.

## Exact next action
> In the Supabase dashboard for project **uvzreyitzqmncfqdkzwy** only: SQL
> Editor → run `supabase/verification/0024_pre_application_inspection.sql` →
> confirm the verdict (all guards green, zero pre-existing 0024 objects) →
> new query → paste and run `supabase/migrations/0024_next_community_feed.sql`
> once → new query → run `supabase/verification/0024_post_application_verification.sql`
> → run the 20-row live test matrix above with accounts A/B/C → record evidence
> → only then update CHANGELOG/QA-REPORT to "0024 applied + verified".
