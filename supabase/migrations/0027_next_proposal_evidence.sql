-- ============================================================================
-- NEXT v14.39.0 — Community Voice proposal evidence attachments.
-- Implements deferred item #9 of docs/0022-COMMUNITY-VOICE-REVIEW.md
-- ("proposal evidence attachments … future migration if wanted").
-- Forward-only follow-up to 0026.
-- *** PENDING USER APPLICATION — NOT YET APPLIED. ***
-- Run EXACTLY ONCE in the dedicated `next-nigeria` Supabase project only
-- (project ref uvzreyitzqmncfqdkzwy,
--  https://uvzreyitzqmncfqdkzwy.supabase.co).
-- NEVER run against WELLCOME, WELLCOME HYBRID or WELLCOME TRANS.
-- Do NOT rerun or edit applied migrations 0001–0026.
-- The agent never executes SQL; the owner applies this manually.
--
-- Creates:
--   * private storage bucket `next-proposal-evidence` (mirrors the private
--     `next-report-evidence` bucket from migration 0001: 5 MB, JPEG/PNG/WebP,
--     owner-scoped paths <auth.uid>/<proposal-uuid>/<file>); the report
--     evidence bucket is NOT reused or modified.
--   * table public.next_proposal_evidence — metadata rows for proposal
--     evidence images (mirrors public.report_evidence from 0001).
--
-- Security rules (mirror 0001/0022/0026 conventions):
--   * bucket stays PRIVATE — images are served only via short-lived signed
--     URLs; no public URLs are ever constructed;
--   * storage.objects policies: owner-folder upload / owner-or-admin read /
--     owner delete, exactly like 0001's report-evidence policies;
--   * table RLS enabled+forced; SELECT for active users only where the parent
--     proposal is visible (non-draft, or owner, or NEXT admin — same rule as
--     proposal comments in 0022); INSERT only by the proposal OWNER (same
--     rule as report_evidence INSERT in 0001); DELETE by owner or NEXT admin;
--   * NO UPDATE policy and NO UPDATE grant (evidence metadata is immutable —
--     0021 hardening pattern);
--   * grants to `authenticated` only; nothing to `anon`;
--   * owner_id is stored for accountability but never selected by the app.
--
-- BEFORE RUNNING (read-only; no application migration-history table exists —
-- inspect the schema directly):
--   select table_name from information_schema.tables where table_schema='public'
--     and table_name = 'next_proposal_evidence';                          -- expect none
--   select id from storage.buckets where id = 'next-proposal-evidence';    -- expect none
--   confirm dependency exists: public.next_community_proposals (migration 0022).
-- Although statements use IF NOT EXISTS / OR REPLACE forms, this file is
-- intended for ONE-TIME application. Do NOT rerun it blindly — inspect first.
--
-- Verification after applying (read-only, assertion-style):
--   supabase/verification/0027_proposal_evidence_verification.sql
-- plus the manual steps in docs/0027-APPLY-INSTRUCTIONS.md.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1) Private evidence bucket (mirrors 0001 next-report-evidence)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('next-proposal-evidence','next-proposal-evidence',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- Upload path convention: <auth.uid>/<proposal-uuid>/<filename>.
drop policy if exists "NEXT users upload own proposal evidence" on storage.objects;
create policy "NEXT users upload own proposal evidence" on storage.objects for insert to authenticated
with check (bucket_id = 'next-proposal-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "NEXT users read own proposal evidence" on storage.objects;
create policy "NEXT users read own proposal evidence" on storage.objects for select to authenticated
using (bucket_id = 'next-proposal-evidence' and (
  (storage.foldername(name))[1] = (select auth.uid())::text or public.is_next_admin()
));
drop policy if exists "NEXT users delete own proposal evidence" on storage.objects;
create policy "NEXT users delete own proposal evidence" on storage.objects for delete to authenticated
using (bucket_id = 'next-proposal-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ----------------------------------------------------------------------------
-- 2) Evidence metadata table (mirrors 0001 report_evidence)
-- ----------------------------------------------------------------------------
create table if not exists public.next_proposal_evidence (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.next_community_proposals(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null unique,
  media_type text not null check (media_type in ('image/jpeg','image/png','image/webp')),
  caption text check (caption is null or char_length(caption) between 1 and 500),
  created_at timestamptz not null default now()
);

comment on table public.next_proposal_evidence is
  'Metadata for Community Voice proposal evidence images. Files live in the PRIVATE next-proposal-evidence bucket and are served only via short-lived signed URLs. Metadata is immutable (no UPDATE policy/grant); owner_id is stored for accountability and never selected by the app.';

create index if not exists next_proposal_evidence_proposal_idx on public.next_proposal_evidence(proposal_id);

-- ----------------------------------------------------------------------------
-- 3) RLS enabled and forced
-- ----------------------------------------------------------------------------
alter table public.next_proposal_evidence enable row level security;
alter table public.next_proposal_evidence force row level security;

-- ----------------------------------------------------------------------------
-- 4) Policies (mirror 0001 report_evidence + 0022 proposal visibility)
-- ----------------------------------------------------------------------------

-- Read: active users, only where the parent proposal is visible to them
-- (same visibility rule as proposal comments in 0022).
drop policy if exists "Active users read visible proposal evidence" on public.next_proposal_evidence;
create policy "Active users read visible proposal evidence" on public.next_proposal_evidence for select to authenticated
using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_proposals pr
    where pr.id = next_proposal_evidence.proposal_id
      and (pr.status <> 'draft' or pr.owner_id = (select auth.uid()) or public.is_next_admin())
  )
);

-- Create: only the proposal OWNER can attach evidence (mirrors 0001
-- report_evidence insert rule).
drop policy if exists "Proposal owners attach evidence" on public.next_proposal_evidence;
create policy "Proposal owners attach evidence" on public.next_proposal_evidence for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.next_community_proposals pr
    where pr.id = next_proposal_evidence.proposal_id and pr.owner_id = (select auth.uid())
  )
);

-- Delete: owner or NEXT admin. There is deliberately NO update policy.
drop policy if exists "Owners or admins delete proposal evidence" on public.next_proposal_evidence;
create policy "Owners or admins delete proposal evidence" on public.next_proposal_evidence for delete to authenticated
using (owner_id = (select auth.uid()) or public.is_next_admin());

-- ----------------------------------------------------------------------------
-- 5) Least-privilege grants (no UPDATE — metadata is immutable)
-- ----------------------------------------------------------------------------
revoke all on public.next_proposal_evidence from anon, authenticated;
grant select, insert, delete on public.next_proposal_evidence to authenticated;

-- ----------------------------------------------------------------------------
-- 6) Realtime publication (guarded, pattern from 0008/0009/0022/0026)
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['next_proposal_evidence'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
