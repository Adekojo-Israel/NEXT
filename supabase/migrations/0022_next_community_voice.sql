-- ============================================================================
-- NEXT 0022 — Community Voice schema (DRAFT FOR REVIEW — NOT YET APPLIED)
--
-- Creates: proposals, one-vote-per-user voting, comments, per-user follows,
-- trigger-logged status history, and an aggregate-only vote-totals view.
--
-- Run ONLY in the dedicated NEXT Supabase project (next-nigeria):
--   https://uvzreyitzqmncfqdkzwy.supabase.co
-- NEVER run against WELLCOME, WELLCOME HYBRID, or WELLCOME TRANS.
--
-- BEFORE RUNNING (read-only checks, performed DIRECTLY against the live schema):
--   NOTE: the dedicated NEXT database has NO public application
--   migration-history table. Do not query one, and do not claim that any
--   migration-history table confirms 0001-0021. Inspect the schema directly,
--   e.g. (read-only):
--     select table_name from information_schema.tables
--      where table_schema = 'public' and table_name in
--        ('next_community_proposals','next_proposal_votes','next_proposal_comments',
--         'next_proposal_follows','next_proposal_status_history');
--     select policyname, tablename from pg_policies where schemaname = 'public';
--   Prerequisite checks were performed directly against the existing schema,
--   and the five Community Voice tables listed above were confirmed ABSENT
--   before deployment. Also confirm the objects this file depends on exist:
--   public.profiles, public.community_reports, public.is_next_admin().
-- WARNING: although the statements use IF NOT EXISTS / OR REPLACE forms, this
-- file is intended for ONE-TIME application. Do NOT rerun it blindly, and
-- especially not after a partial execution — inspect the schema first and
-- apply only what is actually missing. Do not rerun old migrations 0001-0021.
--
-- Product rule enforced by design: community votes and "community_priority"
-- are CITIZEN signals only — never official government decisions. Only NEXT
-- administrators can change proposal status; votes never alter proposal rows.
--
-- rev B (pre-deployment security correction): the next_proposal_vote_totals
-- view now scopes its aggregate results PER REQUESTING USER (active-profile
-- check + draft/owner/admin rule mirroring the proposals SELECT policy), so
-- vote totals are only returned for proposals the requester can see. It
-- remains aggregate-only; individual voter identities are never exposed.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1) Proposals
-- ----------------------------------------------------------------------------
create table if not exists public.next_community_proposals (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique
    check (char_length(reference_code) between 3 and 40),   -- client generates "CV-..." like "NX-..." reports
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 4 and 160),
  description text not null check (char_length(description) between 20 and 5000),
  category text not null check (category in (
    'Drainage','Roads','Water','Waste','Electricity','Public facility',
    'Safety concern','Health access','Education','Other')),
  state text not null check (char_length(state) between 2 and 100),
  lga text not null check (char_length(lga) between 2 and 100),
  community text not null check (char_length(community) between 2 and 120),
  related_report_id uuid references public.community_reports(id) on delete set null,
  is_anonymous boolean not null default false,   -- presentation only; owner_id is always stored (migration 0009 precedent)
  status text not null default 'submitted'
    constraint next_community_proposals_status_check check (status in (
      'draft','submitted','under_discussion','open_for_voting','community_priority',
      'awaiting_response','accepted','rejected','completed','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.next_community_proposals is
  'Community Voice proposals. Status changes and vote totals are community/citizen signals, not official government decisions. Only NEXT administrators can change status (RLS); votes never modify proposal rows.';
comment on column public.next_community_proposals.status is
  'Lifecycle: draft > submitted > under_discussion > open_for_voting > community_priority (community signal only) > awaiting_response > accepted/rejected (institutional response, admin-recorded, only where a real institutional relationship exists) > completed > archived.';
comment on column public.next_community_proposals.is_anonymous is
  'Presentation choice only. owner_id remains stored for moderation and accountability (same rule as next_community_posts, migration 0009).';

create index if not exists next_community_proposals_owner_idx on public.next_community_proposals(owner_id);
create index if not exists next_community_proposals_status_created_idx on public.next_community_proposals(status, created_at desc);
create index if not exists next_community_proposals_area_idx on public.next_community_proposals(state, lga, community);
create index if not exists next_community_proposals_created_idx on public.next_community_proposals(created_at desc);

-- ----------------------------------------------------------------------------
-- 2) Votes — one vote per authenticated user per proposal, enforced by the
--    composite primary key (duplicate inserts fail with a unique violation).
-- ----------------------------------------------------------------------------
create table if not exists public.next_proposal_votes (
  proposal_id uuid not null references public.next_community_proposals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  support boolean not null default true,   -- true = support, false = oppose
  created_at timestamptz not null default now(),
  primary key (proposal_id, user_id)
);

comment on table public.next_proposal_votes is
  'One row per (proposal_id, user_id): the composite primary key makes duplicate voting impossible at database level. Individual votes are never publicly listed; only aggregate counts are exposed via the next_proposal_vote_totals view.';

create index if not exists next_proposal_votes_user_idx on public.next_proposal_votes(user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3) Comments (discussion thread per proposal)
-- ----------------------------------------------------------------------------
create table if not exists public.next_proposal_comments (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.next_community_proposals(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 2000),
  is_anonymous boolean not null default false,   -- presentation only; author_id is always stored
  created_at timestamptz not null default now(),
  edited_at timestamptz
);

create index if not exists next_proposal_comments_proposal_created_idx
  on public.next_proposal_comments(proposal_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 4) Follows — private per-user follow list (mirrors migration 0006
--    report_follows; a follow never grants any write access).
-- ----------------------------------------------------------------------------
create table if not exists public.next_proposal_follows (
  proposal_id uuid not null references public.next_community_proposals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (proposal_id, user_id)
);

create index if not exists next_proposal_follows_user_idx on public.next_proposal_follows(user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 5) Status history — append-only, written ONLY by the security-definer
--    trigger below (mirrors migration 0004 for reports). No insert/update/
--    delete policy or grant is given to any role, so no client can write it.
-- ----------------------------------------------------------------------------
create table if not exists public.next_proposal_status_history (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.next_community_proposals(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  old_status text not null,
  new_status text not null,
  note text not null default '' check (char_length(note) <= 1200),
  created_at timestamptz not null default now()
);

create index if not exists next_proposal_status_history_proposal_created_idx
  on public.next_proposal_status_history(proposal_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 6) Aggregate vote totals — read model that exposes COUNTS ONLY.
--    The view runs with the view owner's privileges so it can aggregate the
--    votes table (which ordinary users can only read their own rows of), but
--    the WHERE clause below is evaluated PER REQUESTING USER — auth.uid() and
--    public.is_next_admin() are session-based, not owner-based — so totals are
--    returned only for proposals the requester may see under the proposals
--    SELECT policy:
--      * authenticated users with an ACTIVE profile: non-draft proposals;
--      * proposal owners: their own drafts;
--      * NEXT administrators: all proposals;
--      * anon has no grant on this view at all; inactive users fail the
--        profile check and receive no rows.
--    security_barrier = true stops outer-query quals from being pushed below
--    the view's own WHERE (same hardened read-model pattern as migration 0007).
--    Individual voter identities are never selected or exposed.
-- ----------------------------------------------------------------------------
create or replace view public.next_proposal_vote_totals
with (security_barrier = true) as
select
  v.proposal_id,
  count(*)::bigint as vote_count,
  count(*) filter (where v.support)::bigint as support_count,
  count(*) filter (where not v.support)::bigint as oppose_count
from public.next_proposal_votes v
join public.next_community_proposals p on p.id = v.proposal_id
where
  exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role_status = 'active')
  and (p.status <> 'draft' or p.owner_id = (select auth.uid()) or public.is_next_admin())
group by v.proposal_id;

comment on view public.next_proposal_vote_totals is
  'Aggregate vote counts per proposal — never exposes individual voters. Owner-invoked for aggregation, but the WHERE clause scopes results per requesting user (active profile required; non-draft proposals, own drafts, or NEXT admin), mirroring the next_community_proposals SELECT policy. anon has no grant on this view. Counts are community signals, not official decisions.';

-- ----------------------------------------------------------------------------
-- 7) Row level security
-- ----------------------------------------------------------------------------
alter table public.next_community_proposals enable row level security;
alter table public.next_community_proposals force row level security;
alter table public.next_proposal_votes enable row level security;
alter table public.next_proposal_votes force row level security;
alter table public.next_proposal_comments enable row level security;
alter table public.next_proposal_comments force row level security;
alter table public.next_proposal_follows enable row level security;
alter table public.next_proposal_follows force row level security;
alter table public.next_proposal_status_history enable row level security;
alter table public.next_proposal_status_history force row level security;

-- ---- Proposals policies ----

-- Read: any active NEXT user can read non-draft proposals; drafts are visible
-- only to their owner and NEXT admins.
drop policy if exists "NEXT active users read visible proposals" on public.next_community_proposals;
create policy "NEXT active users read visible proposals" on public.next_community_proposals
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and (status <> 'draft' or owner_id = (select auth.uid()) or public.is_next_admin())
);

-- Create: active users create their own proposals, and only as draft/submitted
-- (nobody can self-assign a decided status).
drop policy if exists "Active users create own proposals" on public.next_community_proposals;
create policy "Active users create own proposals" on public.next_community_proposals
for insert to authenticated with check (
  owner_id = (select auth.uid())
  and status in ('draft','submitted')
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
);

-- Update (owner): owners may edit their own proposal ONLY while it is a draft;
-- the WITH CHECK pins status='draft', so owners can never move a proposal's
-- status themselves.
drop policy if exists "Owners edit own draft proposals" on public.next_community_proposals;
create policy "Owners edit own draft proposals" on public.next_community_proposals
for update to authenticated
  using (owner_id = (select auth.uid()) and status = 'draft')
  with check (owner_id = (select auth.uid()) and status = 'draft');

-- Update (admin): only NEXT administrators can change status or edit any
-- proposal. This is the ONLY path that moves the lifecycle forward.
drop policy if exists "NEXT admins update proposals" on public.next_community_proposals;
create policy "NEXT admins update proposals" on public.next_community_proposals
for update to authenticated
  using (public.is_next_admin())
  with check (public.is_next_admin());

-- Delete: owners may delete their own draft/submitted proposals; admins any.
drop policy if exists "Owners delete own early proposals" on public.next_community_proposals;
create policy "Owners delete own early proposals" on public.next_community_proposals
for delete to authenticated
  using (owner_id = (select auth.uid()) and status in ('draft','submitted'));
drop policy if exists "NEXT admins delete proposals" on public.next_community_proposals;
create policy "NEXT admins delete proposals" on public.next_community_proposals
for delete to authenticated using (public.is_next_admin());

-- ---- Votes policies ----

-- Read: users see only their own vote (admins can audit all). The base table
-- never exposes voter identity publicly — only via the totals view.
drop policy if exists "NEXT users read own proposal votes" on public.next_proposal_votes;
create policy "NEXT users read own proposal votes" on public.next_proposal_votes
for select to authenticated using (user_id = (select auth.uid()) or public.is_next_admin());

-- Vote: must be self, active profile, and the proposal must currently be in a
-- votable stage. The composite PK blocks a second vote on the same proposal.
drop policy if exists "Active users vote on votable proposals" on public.next_proposal_votes;
create policy "Active users vote on votable proposals" on public.next_proposal_votes
for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_proposals pr
    where pr.id = next_proposal_votes.proposal_id
      and pr.status in ('submitted','under_discussion','open_for_voting')
  )
);

-- Change own vote (support <-> oppose) only while the proposal is still
-- votable. The column-level grant below limits updatable columns to `support`.
drop policy if exists "Users change own vote while votable" on public.next_proposal_votes;
create policy "Users change own vote while votable" on public.next_proposal_votes
for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.next_community_proposals pr
      where pr.id = next_proposal_votes.proposal_id
        and pr.status in ('submitted','under_discussion','open_for_voting')
    )
  )
  with check (user_id = (select auth.uid()));

-- Retract: users may delete their own vote; admins may remove votes (moderation).
drop policy if exists "Users retract own proposal votes" on public.next_proposal_votes;
create policy "Users retract own proposal votes" on public.next_proposal_votes
for delete to authenticated using (user_id = (select auth.uid()) or public.is_next_admin());

-- ---- Comments policies ----

-- Read: active users read comments on proposals they are allowed to see.
drop policy if exists "NEXT active users read proposal comments" on public.next_proposal_comments;
create policy "NEXT active users read proposal comments" on public.next_proposal_comments
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_proposals pr
    where pr.id = next_proposal_comments.proposal_id
      and (pr.status <> 'draft' or pr.owner_id = (select auth.uid()) or public.is_next_admin())
  )
);

-- Create: own comment on a visible proposal, as an active user.
drop policy if exists "Active users comment on visible proposals" on public.next_proposal_comments;
create policy "Active users comment on visible proposals" on public.next_proposal_comments
for insert to authenticated with check (
  author_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_proposals pr
    where pr.id = next_proposal_comments.proposal_id
      and (pr.status <> 'draft' or pr.owner_id = (select auth.uid()) or public.is_next_admin())
  )
);

-- Edit: authors may edit their own comment within 15 minutes (migration 0009
-- precedent). Column-level grant limits updatable columns to message/edited_at.
drop policy if exists "Authors edit own recent proposal comments" on public.next_proposal_comments;
create policy "Authors edit own recent proposal comments" on public.next_proposal_comments
for update to authenticated
  using (
    author_id = (select auth.uid())
    and created_at > now() - interval '15 minutes'
    and exists (
      select 1 from public.next_community_proposals pr
      where pr.id = next_proposal_comments.proposal_id
        and (pr.status <> 'draft' or pr.owner_id = (select auth.uid()) or public.is_next_admin())
    )
  )
  with check (author_id = (select auth.uid()));

-- Delete: author or admin.
drop policy if exists "Authors or admins delete proposal comments" on public.next_proposal_comments;
create policy "Authors or admins delete proposal comments" on public.next_proposal_comments
for delete to authenticated using (author_id = (select auth.uid()) or public.is_next_admin());

-- ---- Follows policies (mirror migration 0006 report_follows) ----

-- Read own follows only.
drop policy if exists "NEXT users read own proposal follows" on public.next_proposal_follows;
create policy "NEXT users read own proposal follows" on public.next_proposal_follows
for select to authenticated using (user_id = (select auth.uid()));

-- Follow a visible proposal as yourself (active profile required).
drop policy if exists "Active users follow visible proposals" on public.next_proposal_follows;
create policy "Active users follow visible proposals" on public.next_proposal_follows
for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_proposals pr
    where pr.id = next_proposal_follows.proposal_id
      and (pr.status <> 'draft' or pr.owner_id = (select auth.uid()) or public.is_next_admin())
  )
);

-- Unfollow: own rows only.
drop policy if exists "NEXT users unfollow own proposals" on public.next_proposal_follows;
create policy "NEXT users unfollow own proposals" on public.next_proposal_follows
for delete to authenticated using (user_id = (select auth.uid()));

-- ---- Status history policies ----
-- Append-only by design: there is deliberately NO insert/update/delete policy
-- and NO write grant. Rows are created only by the security-definer trigger,
-- which records the real auth.uid() as actor.
drop policy if exists "NEXT active users read proposal status history" on public.next_proposal_status_history;
create policy "NEXT active users read proposal status history" on public.next_proposal_status_history
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_status = 'active')
  and exists (
    select 1 from public.next_community_proposals pr
    where pr.id = next_proposal_status_history.proposal_id
      and (pr.status <> 'draft' or pr.owner_id = (select auth.uid()) or public.is_next_admin())
  )
);

-- ----------------------------------------------------------------------------
-- 8) Triggers
-- ----------------------------------------------------------------------------

-- updated_at maintenance (pattern from migration 0013).
create or replace function public.set_next_proposal_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists next_proposal_updated_at_trigger on public.next_community_proposals;
create trigger next_proposal_updated_at_trigger
before update on public.next_community_proposals
for each row execute function public.set_next_proposal_updated_at();
revoke all on function public.set_next_proposal_updated_at() from public;

-- Status history: append-only, actor = the real authenticated user
-- (pattern from migration 0004). Security definer + fixed search_path so the
-- trigger can write to the RLS-protected history table without exposing it.
create or replace function public.next_record_proposal_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is distinct from new.status then
    insert into public.next_proposal_status_history (proposal_id, actor_id, old_status, new_status, note)
    values (new.id, auth.uid(), old.status, new.status, 'Status changed through authorised NEXT workflow');
  end if;
  return new;
end;
$$;

drop trigger if exists next_proposal_status_history_trigger on public.next_community_proposals;
create trigger next_proposal_status_history_trigger
after update of status on public.next_community_proposals
for each row execute function public.next_record_proposal_status_change();
revoke all on function public.next_record_proposal_status_change() from public;

-- ----------------------------------------------------------------------------
-- 9) Least-privilege grants
-- ----------------------------------------------------------------------------
revoke all on public.next_community_proposals from anon, authenticated;
grant select, insert, update, delete on public.next_community_proposals to authenticated;

revoke all on public.next_proposal_votes from anon, authenticated;
grant select, insert, delete on public.next_proposal_votes to authenticated;
-- column-level UPDATE only, so a voter can flip support but can never rewrite
-- proposal_id/user_id/created_at (hardening pattern from migration 0021):
grant update (support) on public.next_proposal_votes to authenticated;

revoke all on public.next_proposal_comments from anon, authenticated;
grant select, insert, delete on public.next_proposal_comments to authenticated;
-- column-level UPDATE only for the short edit window:
grant update (message, edited_at) on public.next_proposal_comments to authenticated;

revoke all on public.next_proposal_follows from anon, authenticated;
grant select, insert, delete on public.next_proposal_follows to authenticated;

revoke all on public.next_proposal_status_history from anon, authenticated;
grant select on public.next_proposal_status_history to authenticated;
-- NOTE: no insert/update/delete grant on status history — the trigger owns writes.

revoke all on public.next_proposal_vote_totals from anon, authenticated;
grant select on public.next_proposal_vote_totals to authenticated;

-- ----------------------------------------------------------------------------
-- 10) Realtime publication (guarded, pattern from migrations 0008/0009) —
--     enables live proposal, vote, comment, follow and status-history updates.
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['next_community_proposals','next_proposal_votes','next_proposal_comments','next_proposal_follows','next_proposal_status_history'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
