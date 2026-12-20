-- NEXT v14.23.0: field-limited public read model for approved service providers.
-- Run ONLY in NEXT project uvzreyitzqmncfqdkzwy.
create table if not exists public.next_public_service_directory (
  provider_key text primary key check (char_length(provider_key) between 1 and 160),
  name text not null check (char_length(name) between 1 and 100),
  category text not null check (char_length(category) between 1 and 80),
  area text not null check (char_length(area) between 1 and 90),
  description text not null check (char_length(description) between 1 and 220),
  operating text not null default 'unknown' check (operating in ('active','limited')),
  services jsonb not null default '[]'::jsonb check (jsonb_typeof(services) = 'array'),
  is_published boolean not null default false,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists next_public_service_directory_search_idx
  on public.next_public_service_directory (category, area) where is_published = true;
alter table public.next_public_service_directory enable row level security;
alter table public.next_public_service_directory force row level security;
drop policy if exists "Public can read published NEXT providers" on public.next_public_service_directory;
create policy "Public can read published NEXT providers"
  on public.next_public_service_directory for select to anon, authenticated
  using (is_published = true);
drop policy if exists "NEXT admins manage public provider listings" on public.next_public_service_directory;
create policy "NEXT admins manage public provider listings"
  on public.next_public_service_directory for all to authenticated
  using (public.is_next_admin()) with check (public.is_next_admin());
revoke all on public.next_public_service_directory from anon, authenticated;
grant select on public.next_public_service_directory to anon, authenticated;
grant insert, update, delete on public.next_public_service_directory to authenticated;
comment on table public.next_public_service_directory is
  'Field-limited public projection. Never place personal contact details, referral data, feedback, or private provider payloads here.';
