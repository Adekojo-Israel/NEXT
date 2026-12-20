# Applying migration 0027 (`0027_next_proposal_evidence.sql`) — manual instructions

**Status: PENDING USER APPLICATION.** Not applied, not executed, not verified
live. The agent never runs SQL and never touches a live database. Until this
migration is applied, the Community Voice proposal detail shows an honest
"migration 0027 pending user application" note in the evidence panel and
disables evidence uploads.

**Target project (only this one):** `next-nigeria` — project ref
`uvzreyitzqmncfqdkzwy`, `https://uvzreyitzqmncfqdkzwy.supabase.co`.
**Never** run in WELLCOME / WELLCOME HYBRID / WELLCOME TRANS.
**Do not rerun or edit applied migrations 0001–0026.**
0027 is forward-only: one new private bucket + one new metadata table + storage
policies for that bucket only. It does not modify `next-report-evidence`,
`report_evidence`, or any existing table/policy/grant.

## What 0027 does
- Private bucket `next-proposal-evidence` (5 MB, JPEG/PNG/WebP; paths
  `<uid>/<proposal-uuid>/<file>`; owner-folder upload, owner-or-admin read,
  owner delete — mirrors 0001's `next-report-evidence`).
- `public.next_proposal_evidence` metadata table (proposal_id FK cascade,
  owner_id, unique storage_path, media_type, caption ≤500, created_at).
- RLS enabled+forced; SELECT for active users where the parent proposal is
  visible (0022 rule); INSERT only by the proposal owner (0001 rule); DELETE
  owner or NEXT admin; **no UPDATE policy/grant** (immutable metadata).
- Grants to `authenticated` only (select/insert/delete); nothing to `anon`;
  guarded Realtime publication.

## Steps
1. Dashboard → confirm project ref `uvzreyitzqmncfqdkzwy` → SQL Editor →
   New query.
2. Precheck (read-only, expect: no table, no bucket, dependency present):
   ```sql
   select table_name from information_schema.tables where table_schema='public'
     and table_name='next_proposal_evidence';
   select id, public from storage.buckets where id in ('next-proposal-evidence','next-report-evidence');
   select count(*) from pg_policies where schemaname='storage' and tablename='objects'
     and policyname ilike '%proposal evidence%';
   select to_regclass('public.next_community_proposals') as proposals_table;  -- expect non-null
   ```
3. New query → paste the **entire** `supabase/migrations/0027_...sql` → Run
   **once**. If it errors, do not re-run blindly — inspect with the prechecks.
4. New query → run `supabase/verification/0027_proposal_evidence_verification.sql`
   (read-only). All expectations are stated per query: bucket private with
   5 MB / mime allowlist; exactly 3 storage policies on the new bucket (and
   the report-evidence bucket policies untouched); table RLS t/t; policy set
   (SELECT 1 / INSERT 1 / DELETE 1 / **no UPDATE**); owner-only INSERT;
   proposal-visibility SELECT; owner-or-admin DELETE; grants (no anon, no
   UPDATE); effective `has_table_privilege` matrix; realtime entry;
   0025/0026 regression checks; WELLCOME guard 0 rows.
5. Live behavioural check (manual, **one transaction, full ROLLBACK at the
   end**; a statement error aborts the transaction until ROLLBACK TO
   SAVEPOINT, so each expected denial gets its own savepoint):
   ```sql
   begin;
   set local role authenticated;
   set local request.jwt.claims = '{"sub":"<proposal-owner-uid>","role":"authenticated"}';
   -- (a) owner inserts metadata for own proposal (path under own uid folder):
   insert into public.next_proposal_evidence
     (proposal_id, owner_id, storage_path, media_type, caption)
   values ((select id from public.next_community_proposals where reference_code='CV-XXXX-XXXX' limit 1),
           auth.uid(), auth.uid()::text || '/<proposal-uuid>/test.jpg', 'image/jpeg', 'Site photo')
   returning id;                                   -- expect: 1 row inserted
   -- (b) non-owner insert into someone else's proposal — denied by RLS:
   savepoint sp_nonowner;
   insert into public.next_proposal_evidence
     (proposal_id, owner_id, storage_path, media_type)
   values ((select id from public.next_community_proposals where owner_id <> auth.uid() limit 1),
           auth.uid(), auth.uid()::text || '/x/y.jpg', 'image/jpeg');
                                               -- expect: 0 rows / RLS violation
   rollback to savepoint sp_nonowner;
   -- (c) UPDATE on metadata is impossible (no UPDATE grant/policy):
   savepoint sp_upd;
   update public.next_proposal_evidence set caption='rewritten';  -- expect: ERROR 42501
   rollback to savepoint sp_upd;
   -- (d) owner DELETE own row — allowed:
   delete from public.next_proposal_evidence where owner_id = auth.uid();  -- expect: rows deleted
   rollback;
   ```
   Also verify as `anon` (rolled back): SELECT on `next_proposal_evidence` and
   upload to the bucket are denied. Browser-side: the proposal detail evidence
   panel uploads via signed flow — up to 3 images, 5 MB each — and shows them
   in the gallery with the shared lightbox.
6. Only after steps 4 and 5 pass may 0027 be marked **applied + verified** in
   CHANGELOG/QA-REPORT. Until then it stays PENDING.

## Application note
`src/community-voice.js` renders the proposal evidence panel (gallery +
upload + delete) using `NEXTCloud.listProposalEvidence` /
`uploadProposalEvidence` / `deleteProposalEvidence`. Reads never select
`owner_id` or return `storage_path` — only short-lived signed URLs
(`createSignedUrl(..., 300)`), and public bucket URLs are blocklisted, exactly
like the report evidence flow. The shared lightbox is reused via
`window.NEXT_OPEN_MEDIA_VIEWER`.
