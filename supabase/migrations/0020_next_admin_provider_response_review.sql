-- NEXT v14.30.0 — allow approved NEXT administrators to review delivery records.
-- Run ONLY in NEXT project uvzreyitzqmncfqdkzwy, after migrations 0018 and 0019.
drop policy if exists "NEXT admins review provider notifications" on public.next_provider_notifications;
create policy "NEXT admins review provider notifications"
  on public.next_provider_notifications for select to authenticated
  using (public.is_next_admin());
