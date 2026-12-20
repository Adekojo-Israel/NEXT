-- NEXT v14.31.0 — restrict provider notification updates to the read marker only.
-- Run ONLY in NEXT project uvzreyitzqmncfqdkzwy, after migrations 0018–0020.
-- The earlier table-level UPDATE grant allowed a recipient to alter other
-- notification fields while keeping recipient_user_id unchanged. Replace it
-- with a column-level grant for read_at only.

revoke update on table public.next_provider_notifications from authenticated;
grant update (read_at) on table public.next_provider_notifications to authenticated;

-- Recreate the recipient-scoped policy with an explicit read-marker check.
drop policy if exists "Providers mark own notifications read" on public.next_provider_notifications;
create policy "Providers mark own notifications read"
  on public.next_provider_notifications
  for update to authenticated
  using (recipient_user_id = (select auth.uid()))
  with check (recipient_user_id = (select auth.uid()));

-- Provider responses are intentionally immutable: no UPDATE or DELETE grant.
revoke update, delete on table public.next_provider_referral_responses from anon, authenticated;

comment on table public.next_provider_notifications is
  'Private in-app referral notifications. Providers may read their own rows and update only read_at; NEXT admins may deliver and review notifications.';
comment on table public.next_provider_referral_responses is
  'Immutable provider responses; only the assigned provider can submit, and only that provider or NEXT admins can read.';
