-- NEXT v14.20.0: account-owned notification read state.
-- Apply only to the dedicated NEXT Supabase project.
create table if not exists public.next_notification_state (
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_key text not null check (char_length(notification_key) between 1 and 180),
  read_at timestamptz not null default now(),
  primary key (user_id, notification_key)
);
alter table public.next_notification_state enable row level security;
alter table public.next_notification_state force row level security;
drop policy if exists "Users read own notification state" on public.next_notification_state;
create policy "Users read own notification state" on public.next_notification_state
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users insert own notification state" on public.next_notification_state;
create policy "Users insert own notification state" on public.next_notification_state
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users update own notification state" on public.next_notification_state;
create policy "Users update own notification state" on public.next_notification_state
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users delete own notification state" on public.next_notification_state;
create policy "Users delete own notification state" on public.next_notification_state
  for delete to authenticated using (auth.uid() = user_id);
revoke all on public.next_notification_state from anon;
grant select, insert, update, delete on public.next_notification_state to authenticated;
create index if not exists next_notification_state_user_read_idx
  on public.next_notification_state(user_id, read_at desc);
