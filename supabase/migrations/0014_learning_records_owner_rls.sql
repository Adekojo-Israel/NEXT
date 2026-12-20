-- NEXT v14.7.0: owner-scoped learning and tutorial persistence
create table if not exists public.learning_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_type text not null check (record_type in ('diagnostic','tutorial_progress','learning_plan')),
  record_key text not null check (char_length(record_key) between 1 and 120),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, record_type, record_key)
);
alter table public.learning_records enable row level security;
alter table public.learning_records force row level security;
drop policy if exists "Users read own learning records" on public.learning_records;
create policy "Users read own learning records" on public.learning_records
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users insert own learning records" on public.learning_records;
create policy "Users insert own learning records" on public.learning_records
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users update own learning records" on public.learning_records;
create policy "Users update own learning records" on public.learning_records
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users delete own learning records" on public.learning_records;
create policy "Users delete own learning records" on public.learning_records
  for delete to authenticated using (auth.uid() = user_id);
create index if not exists learning_records_user_updated_idx
  on public.learning_records(user_id, updated_at desc);
