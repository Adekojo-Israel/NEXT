-- NEXT v14.19.0: account-owned user settings and notification preferences
-- Run in the dedicated NEXT project (uvzreyitzqmncfqdkzwy).
create table if not exists public.next_user_workspace (
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_key text not null check (char_length(workspace_key) between 1 and 80),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, workspace_key)
);
alter table public.next_user_workspace enable row level security;
alter table public.next_user_workspace force row level security;
drop policy if exists "Users read own workspace settings" on public.next_user_workspace;
create policy "Users read own workspace settings" on public.next_user_workspace
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users insert own workspace settings" on public.next_user_workspace;
create policy "Users insert own workspace settings" on public.next_user_workspace
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users update own workspace settings" on public.next_user_workspace;
create policy "Users update own workspace settings" on public.next_user_workspace
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users delete own workspace settings" on public.next_user_workspace;
create policy "Users delete own workspace settings" on public.next_user_workspace
  for delete to authenticated using (auth.uid() = user_id);
revoke all on public.next_user_workspace from anon;
grant select, insert, update, delete on public.next_user_workspace to authenticated;
create index if not exists next_user_workspace_updated_idx
  on public.next_user_workspace(user_id, updated_at desc);
