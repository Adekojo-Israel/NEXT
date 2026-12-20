-- NEXT v3.2: secure verification and field-response records. Run ONLY in next-nigeria after 0001-0004.
create table if not exists public.report_verification_records (
 id uuid primary key default gen_random_uuid(), report_id uuid not null references public.community_reports(id) on delete cascade,
 reviewer_id uuid not null references auth.users(id), decision text not null check (decision in ('Verified','Unable to verify','Rejected — insufficient or contradictory evidence','Needs further investigation')),
 method text not null check (method in ('Site visit','Reporter follow-up','Independent community confirmation','Document or image review','Other')),
 findings text not null check (char_length(findings) between 5 and 1000), reviewer_reference text not null default '' check (char_length(reviewer_reference)<=80), created_at timestamptz not null default now()
);
create table if not exists public.field_response_entries (
 id uuid primary key default gen_random_uuid(), report_id uuid not null references public.community_reports(id) on delete cascade, author_id uuid not null references auth.users(id),
 response_stage text not null check (response_stage in ('Not started','Team assigned','Visit planned','On site','Action taken','Awaiting follow-up','Ready for closure','Closed')),
 team text not null default '' check (char_length(team)<=100), action_summary text not null default '' check (char_length(action_summary)<=1200), outcome text not null default '' check (char_length(outcome)<=1000), outstanding_work text not null default '' check (char_length(outstanding_work)<=800), evidence_checked boolean not null default false, community_informed boolean not null default false, closure_decision text not null check (closure_decision in ('Keep open','Recommend closure')), created_at timestamptz not null default now()
);
create index if not exists next_verification_report_created_idx on public.report_verification_records(report_id,created_at desc);
create index if not exists next_field_response_report_created_idx on public.field_response_entries(report_id,created_at desc);
alter table public.report_verification_records enable row level security;
alter table public.field_response_entries enable row level security;
create policy "NEXT admins read verification records" on public.report_verification_records for select to authenticated using (public.is_next_admin());
create policy "NEXT admins add verification records" on public.report_verification_records for insert to authenticated with check (public.is_next_admin() and reviewer_id=(select auth.uid()));
create policy "NEXT admins read field response records" on public.field_response_entries for select to authenticated using (public.is_next_admin());
create policy "NEXT admins add field response records" on public.field_response_entries for insert to authenticated with check (public.is_next_admin() and author_id=(select auth.uid()));
revoke all on public.report_verification_records,public.field_response_entries from anon,authenticated;
grant select,insert on public.report_verification_records to authenticated;
grant select,insert on public.field_response_entries to authenticated;
