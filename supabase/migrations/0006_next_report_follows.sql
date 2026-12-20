-- NEXT v3.9: private cross-device report-follow preferences.
-- Run ONLY in the dedicated NEXT project: next-nigeria.
create table if not exists public.report_follows (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.community_reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint report_follows_report_user_unique unique(report_id,user_id)
);
create index if not exists report_follows_user_created_idx on public.report_follows(user_id,created_at desc);
alter table public.report_follows enable row level security;
revoke all on public.report_follows from anon, authenticated;
grant select, insert, delete on public.report_follows to authenticated;
drop policy if exists "NEXT users read own report follows" on public.report_follows;
create policy "NEXT users read own report follows" on public.report_follows
for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "NEXT users follow visible reports" on public.report_follows;
create policy "NEXT users follow visible reports" on public.report_follows
for insert to authenticated with check (
  user_id = (select auth.uid()) and exists (
    select 1 from public.community_reports r where r.id = report_id
  )
);
drop policy if exists "NEXT users unfollow own reports" on public.report_follows;
create policy "NEXT users unfollow own reports" on public.report_follows
for delete to authenticated using (user_id = (select auth.uid()));
