-- NEXT v14.29.0 — immutable provider responses to assigned referral notifications.
-- Run ONLY in NEXT project uvzreyitzqmncfqdkzwy, after migration 0018.
create table if not exists public.next_provider_referral_responses (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.next_provider_notifications(id) on delete cascade,
  provider_user_id uuid not null references auth.users(id) on delete cascade,
  response text not null check (response in ('accepted','declined','more_information')),
  message text not null default '' check (char_length(message) <= 1000),
  created_at timestamptz not null default now(),
  constraint next_provider_referral_responses_one_per_notification unique(notification_id)
);
create index if not exists next_provider_referral_responses_provider_idx on public.next_provider_referral_responses(provider_user_id,created_at desc);
alter table public.next_provider_referral_responses enable row level security;
alter table public.next_provider_referral_responses force row level security;
drop policy if exists "Providers submit response to own notification" on public.next_provider_referral_responses;
create policy "Providers submit response to own notification" on public.next_provider_referral_responses for insert to authenticated
with check (provider_user_id = (select auth.uid()) and exists (select 1 from public.next_provider_notifications n where n.id = notification_id and n.recipient_user_id = (select auth.uid())));
drop policy if exists "Providers read own referral responses" on public.next_provider_referral_responses;
create policy "Providers read own referral responses" on public.next_provider_referral_responses for select to authenticated using (provider_user_id = (select auth.uid()));
drop policy if exists "NEXT admins read provider responses" on public.next_provider_referral_responses;
create policy "NEXT admins read provider responses" on public.next_provider_referral_responses for select to authenticated using (public.is_next_admin());
revoke all on public.next_provider_referral_responses from anon, authenticated;
grant select, insert on public.next_provider_referral_responses to authenticated;
comment on table public.next_provider_referral_responses is 'Immutable provider responses; only the assigned provider can submit, and only that provider or NEXT admins can read.';
