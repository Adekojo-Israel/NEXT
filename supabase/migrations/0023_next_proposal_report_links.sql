-- ============================================================================
-- NEXT v14.33.0 — Community Voice ↔ community reports: proposal/report links.
-- Run EXACTLY ONCE in the dedicated `next-nigeria` Supabase project ONLY,
-- after migrations 0001–0022 have been applied and verified. This file is
-- intended for ONE-TIME application: do not rerun blindly (especially after a
-- partial execution) — inspect the schema first. Never run it in a WELLCOME
-- project (WELLCOME, WELLCOME HYBRID, WELLCOME TRANS).
--
-- Purpose: connect Community Voice proposals to related community reports so a
-- community can organise around a real problem, attach existing report evidence,
-- and follow progress chronologically — WITHOUT duplicating the existing
-- report/evidence/verification/status workflows. All of those stay on
-- community_reports, report_evidence, report_status_history,
-- report_verification_records and public_incident_updates; this migration
-- only adds the many-to-many link between proposals and reports.
--
-- Privacy rules preserved: linking a report never grants access to a
-- private/exact-location report — the SELECT policy below reads community_reports
-- through the RLS of the querying user, so restricted reports stay invisible to
-- non-owners/non-admins. No identity columns are exposed to residents through
-- the frontend (linked_by is used only for the unlink permission check).
-- ============================================================================

-- 1) Link table -------------------------------------------------------------
create table if not exists public.next_proposal_report_links (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.next_community_proposals(id) on delete cascade,
  report_id uuid not null references public.community_reports(id) on delete cascade,
  linked_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (proposal_id, report_id)   -- a report can be linked to a proposal once
);

comment on table public.next_proposal_report_links is
  'Many-to-many link between Community Voice proposals and community reports. Read access follows the visibility of BOTH the proposal and the report (RLS on community_reports applies inside the policy subquery). Links are immutable: unlink + relink instead of update. No identity is exposed to residents through the API.';

create index if not exists next_proposal_report_links_proposal_idx
  on public.next_proposal_report_links(proposal_id, created_at desc);
create index if not exists next_proposal_report_links_report_idx
  on public.next_proposal_report_links(report_id);

alter table public.next_proposal_report_links enable row level security;
alter table public.next_proposal_report_links force row level security;

-- 2) Policies ---------------------------------------------------------------
-- Read: active users see links on proposals they can see, for reports they
-- can see. The community_reports subquery is evaluated under the querying
-- the RLS of the querying user, so private/exact-location reports only appear for their owner
-- or a NEXT admin.
drop policy if exists "NEXT active users read visible proposal report links" on public.next_proposal_report_links;
create policy "NEXT active users read visible proposal report links" on public.next_proposal_report_links
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_proposals pr
    where pr.id = next_proposal_report_links.proposal_id
      and (pr.status <> 'draft' or pr.owner_id = (select auth.uid()) or public.is_next_admin())
  )
  and exists (select 1 from public.community_reports r where r.id = next_proposal_report_links.report_id)
);

-- Create: an active user links a report they can see to a proposal they can
-- see, recorded as themselves. (Plain INSERT only — no upsert semantics.)
drop policy if exists "Active users link visible reports to visible proposals" on public.next_proposal_report_links;
create policy "Active users link visible reports to visible proposals" on public.next_proposal_report_links
for insert to authenticated with check (
  linked_by = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_proposals pr
    where pr.id = next_proposal_report_links.proposal_id
      and (pr.status <> 'draft' or pr.owner_id = (select auth.uid()) or public.is_next_admin())
  )
  and exists (select 1 from public.community_reports r where r.id = next_proposal_report_links.report_id)
);

-- Delete: the user who created the link, the proposal owner, or a NEXT admin
-- may unlink. There is deliberately NO update policy and NO update grant.
drop policy if exists "Linker, proposal owner or admin can unlink" on public.next_proposal_report_links;
create policy "Linker, proposal owner or admin can unlink" on public.next_proposal_report_links
for delete to authenticated using (
  linked_by = (select auth.uid())
  or exists (
    select 1 from public.next_community_proposals pr
    where pr.id = next_proposal_report_links.proposal_id and pr.owner_id = (select auth.uid())
  )
  or public.is_next_admin()
);

-- 3) Least-privilege grants -------------------------------------------------
revoke all on public.next_proposal_report_links from anon, authenticated;
grant select, insert, delete on public.next_proposal_report_links to authenticated;
-- NOTE: no UPDATE grant — links are immutable (unlink + relink).

-- 4) Realtime publication (guarded, pattern from migrations 0008/0009/0022) ----
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['next_proposal_report_links'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
