-- NEXT v14.27.0 — provider referral inbox and secure in-app delivery.
-- Run ONLY in NEXT project uvzreyitzqmncfqdkzwy.
-- Provider accounts must be explicitly linked by an approved NEXT administrator.
create table if not exists public.next_provider_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  referral_code text not null check (char_length(referral_code) between 3 and 24),
  service_label text not null default 'NEXT service referral' check (char_length(service_label) <= 160),
  message text not null default '' check (char_length(message) <= 1000),
  created_by uuid not null references auth.users(id) on delete restrict,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists next_provider_notifications_recipient_idx
  on public.next_provider_notifications(recipient_user_id, created_at desc);
alter table public.next_provider_notifications enable row level security;
alter table public.next_provider_notifications force row level security;
drop policy if exists "NEXT admins deliver provider notifications" on public.next_provider_notifications;
create policy "NEXT admins deliver provider notifications"
  on public.next_provider_notifications for insert to authenticated
  with check (public.is_next_admin() and created_by = (select auth.uid()));
drop policy if exists "Providers read own notifications" on public.next_provider_notifications;
create policy "Providers read own notifications"
  on public.next_provider_notifications for select to authenticated
  using (recipient_user_id = (select auth.uid()));
drop policy if exists "Providers mark own notifications read" on public.next_provider_notifications;
create policy "Providers mark own notifications read"
  on public.next_provider_notifications for update to authenticated
  using (recipient_user_id = (select auth.uid()))
  with check (recipient_user_id = (select auth.uid()));
revoke all on public.next_provider_notifications from anon;
revoke all on public.next_provider_notifications from authenticated;
grant select, insert, update on public.next_provider_notifications to authenticated;
comment on table public.next_provider_notifications is
  'Private in-app referral notifications. Only NEXT admins can deliver; each provider account can read and mark read only its own notifications.';
