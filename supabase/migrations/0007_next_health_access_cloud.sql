-- NEXT v7.1 Health Access cloud foundation.
-- Run ONLY in the dedicated next-nigeria Supabase project.
-- Registration is a request, not proof of professional or premises verification.

create table if not exists public.next_pharmacies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 120),
  address text not null check (char_length(address) between 5 and 240),
  lga text not null check (char_length(lga) between 2 and 100),
  contact_phone text not null check (char_length(contact_phone) between 7 and 30),
  registration_reference text not null check (char_length(registration_reference) between 3 and 100),
  verification_status text not null default 'pending' check (verification_status in ('pending','approved','rejected','suspended')),
  reviewer_note text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id)
);

create table if not exists public.next_medicine_listings (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.next_pharmacies(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  medicine_name text not null check (char_length(medicine_name) between 2 and 120),
  active_ingredient text check (active_ingredient is null or char_length(active_ingredient) <= 120),
  strength text check (strength is null or char_length(strength) <= 60),
  formulation text not null check (formulation in ('Tablet','Capsule','Oral liquid','Powder sachet','Cream / ointment','Injection','Other')),
  reported_status text not null default 'Unknown' check (reported_status in ('Unknown','Reported available','Reported unavailable')),
  stock_expiry_date date,
  last_reported_at timestamptz not null default now(),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists next_pharmacies_owner_idx on public.next_pharmacies(owner_id);
create index if not exists next_pharmacies_status_idx on public.next_pharmacies(verification_status);
create index if not exists next_medicine_search_idx on public.next_medicine_listings using gin (to_tsvector('simple', coalesce(medicine_name,'') || ' ' || coalesce(active_ingredient,'')));
create index if not exists next_medicine_pharmacy_idx on public.next_medicine_listings(pharmacy_id, is_active);

alter table public.next_pharmacies enable row level security;
alter table public.next_medicine_listings enable row level security;

-- Users can see and update their own registration request; administrators can review all.
drop policy if exists "next pharmacy owner or admin read" on public.next_pharmacies;
create policy "next pharmacy owner or admin read" on public.next_pharmacies
for select to authenticated using (owner_id = (select auth.uid()) or public.is_next_admin());

drop policy if exists "next eligible health professional register" on public.next_pharmacies;
create policy "next eligible health professional register" on public.next_pharmacies
for insert to authenticated with check (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid())
    and p.role = 'health_professional' and p.role_status = 'active'
  )
);

drop policy if exists "next pharmacy owner update contact pending only" on public.next_pharmacies;
create policy "next pharmacy owner update contact pending only" on public.next_pharmacies
for update to authenticated using (owner_id = (select auth.uid()) and verification_status = 'pending')
with check (owner_id = (select auth.uid()) and verification_status = 'pending');

drop policy if exists "next admin review pharmacies" on public.next_pharmacies;
create policy "next admin review pharmacies" on public.next_pharmacies
for update to authenticated using (public.is_next_admin()) with check (public.is_next_admin());

-- Only approved pharmacy listings are discoverable to signed-in users.
drop policy if exists "next read approved pharmacy listings" on public.next_medicine_listings;
create policy "next read approved pharmacy listings" on public.next_medicine_listings
for select to authenticated using (
  is_active and exists (select 1 from public.next_pharmacies p
    where p.id = pharmacy_id and p.verification_status = 'approved')
  or owner_id = (select auth.uid()) or public.is_next_admin()
);

drop policy if exists "next approved pharmacy owner insert listings" on public.next_medicine_listings;
create policy "next approved pharmacy owner insert listings" on public.next_medicine_listings
for insert to authenticated with check (
  owner_id = (select auth.uid()) and exists (select 1 from public.next_pharmacies p
    where p.id = pharmacy_id and p.owner_id = (select auth.uid()) and p.verification_status = 'approved')
);

drop policy if exists "next approved pharmacy owner update listings" on public.next_medicine_listings;
create policy "next approved pharmacy owner update listings" on public.next_medicine_listings
for update to authenticated using (
  owner_id = (select auth.uid()) and exists (select 1 from public.next_pharmacies p
    where p.id = pharmacy_id and p.owner_id = (select auth.uid()) and p.verification_status = 'approved')
) with check (owner_id = (select auth.uid()));

drop policy if exists "next pharmacy owner delete listing" on public.next_medicine_listings;
create policy "next pharmacy owner delete listing" on public.next_medicine_listings
for delete to authenticated using (owner_id = (select auth.uid()));

grant select, insert, update on public.next_pharmacies to authenticated;
grant select, insert, update, delete on public.next_medicine_listings to authenticated;

-- No anonymous access, no public writes, and no automatic verification.


-- Narrow, read-only directory surface: do not expose pharmacy phone numbers,
-- registration references, reviewer notes or owner IDs to other members.
create or replace view public.next_approved_pharmacy_directory
with (security_barrier = true) as
select id, display_name, lga, address
from public.next_pharmacies
where verification_status = 'approved';

grant select on public.next_approved_pharmacy_directory to authenticated;
