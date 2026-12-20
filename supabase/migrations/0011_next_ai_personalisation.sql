-- NEXT AI Personalisation Preferences (v7.7.0)
-- Run once in the dedicated NEXT Nigeria Supabase project.
-- Stores only user-entered interests, goals and preferred response style.
create table if not exists public.next_ai_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  interests jsonb not null default '[]'::jsonb,
  goals jsonb not null default '[]'::jsonb,
  response_style text not null default 'concise'
    check (response_style in ('concise','detailed','step_by_step')),
  updated_at timestamptz not null default now(),
  constraint next_ai_preferences_interests_array check (jsonb_typeof(interests) = 'array'),
  constraint next_ai_preferences_goals_array check (jsonb_typeof(goals) = 'array')
);

alter table public.next_ai_preferences enable row level security;

drop policy if exists "Users can read their own NEXT AI preferences" on public.next_ai_preferences;
create policy "Users can read their own NEXT AI preferences"
  on public.next_ai_preferences for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own NEXT AI preferences" on public.next_ai_preferences;
create policy "Users can insert their own NEXT AI preferences"
  on public.next_ai_preferences for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own NEXT AI preferences" on public.next_ai_preferences;
create policy "Users can update their own NEXT AI preferences"
  on public.next_ai_preferences for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own NEXT AI preferences" on public.next_ai_preferences;
create policy "Users can delete their own NEXT AI preferences"
  on public.next_ai_preferences for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.next_ai_preferences to authenticated;
revoke all on public.next_ai_preferences from anon;
