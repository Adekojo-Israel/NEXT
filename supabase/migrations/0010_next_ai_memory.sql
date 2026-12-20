-- NEXT AI optional persistent conversation memory (v7.6.9)
-- Run this once in the NEXT Nigeria Supabase SQL Editor.
-- Memory is opt-in in the app; users can clear it from the NEXT AI panel.
create table if not exists public.next_ai_memory (
  user_id uuid primary key references auth.users(id) on delete cascade,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint next_ai_memory_messages_is_array check (jsonb_typeof(messages) = 'array')
);

alter table public.next_ai_memory enable row level security;

drop policy if exists "Users can read their own NEXT AI memory" on public.next_ai_memory;
create policy "Users can read their own NEXT AI memory"
  on public.next_ai_memory for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own NEXT AI memory" on public.next_ai_memory;
create policy "Users can insert their own NEXT AI memory"
  on public.next_ai_memory for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own NEXT AI memory" on public.next_ai_memory;
create policy "Users can update their own NEXT AI memory"
  on public.next_ai_memory for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own NEXT AI memory" on public.next_ai_memory;
create policy "Users can delete their own NEXT AI memory"
  on public.next_ai_memory for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.next_ai_memory to authenticated;
revoke all on public.next_ai_memory from anon;
