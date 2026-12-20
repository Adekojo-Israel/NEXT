-- NEXT v14.1.0 — Unified ecosystem record store
-- Run ONLY in the dedicated NEXT Supabase project: uvzreyitzqmncfqdkzwy.
-- Never run against WELLCOME, WELLCOME HYBRID, or WELLCOME TRANS.
-- This migration creates the shared cloud storage contract. It does not import
-- browser-local v13.x data or make those workspaces cloud-enabled by itself.

create table if not exists public.ecosystem_records (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in (
    'pilot_cohort', 'pilot_participant', 'partnership', 'partnership_engagement',
    'impact_outcome', 'service_provider', 'service_catalogue', 'service_referral',
    'provider_feedback'
  )),
  record_key text not null check (char_length(record_key) between 1 and 160),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entity_type, record_key)
);

create index if not exists ecosystem_records_type_updated_idx
  on public.ecosystem_records (entity_type, updated_at desc);
create index if not exists ecosystem_records_payload_gin_idx
  on public.ecosystem_records using gin (payload);

create or replace function public.set_ecosystem_record_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

drop trigger if exists ecosystem_records_updated_at on public.ecosystem_records;
create trigger ecosystem_records_updated_at
before update on public.ecosystem_records
for each row execute function public.set_ecosystem_record_updated_at();

alter table public.ecosystem_records enable row level security;
alter table public.ecosystem_records force row level security;

-- Administrators only. There is deliberately no anon/public access and no
-- self-service role escalation. Existing public service discovery needs its
-- own reviewed, field-limited read model in a later migration.
drop policy if exists "NEXT administrators read ecosystem records" on public.ecosystem_records;
create policy "NEXT administrators read ecosystem records"
  on public.ecosystem_records for select to authenticated
  using (public.is_next_admin());

drop policy if exists "NEXT administrators create ecosystem records" on public.ecosystem_records;
create policy "NEXT administrators create ecosystem records"
  on public.ecosystem_records for insert to authenticated
  with check (
    public.is_next_admin()
    and created_by = (select auth.uid())
    and updated_by = (select auth.uid())
  );

drop policy if exists "NEXT administrators update ecosystem records" on public.ecosystem_records;
create policy "NEXT administrators update ecosystem records"
  on public.ecosystem_records for update to authenticated
  using (public.is_next_admin())
  with check (public.is_next_admin() and updated_by = (select auth.uid()));

drop policy if exists "NEXT administrators delete ecosystem records" on public.ecosystem_records;
create policy "NEXT administrators delete ecosystem records"
  on public.ecosystem_records for delete to authenticated
  using (public.is_next_admin());

revoke all on public.ecosystem_records from anon;
revoke all on public.ecosystem_records from authenticated;
grant select, insert, update, delete on public.ecosystem_records to authenticated;
revoke all on function public.set_ecosystem_record_updated_at() from public;

comment on table public.ecosystem_records is
  'NEXT shared ecosystem record envelope for pilots, partnerships, impact, providers, services, referrals and feedback. Admin-only until dedicated field-level policies are approved.';
comment on column public.ecosystem_records.payload is
  'JSON object containing the entity-specific record fields. Do not store passwords, payment data, health details, government identifiers or unnecessary personal data.';
