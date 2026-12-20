-- NEXT v0.5 cloud integration additions. Run only after 0001 in the dedicated NEXT project.
-- Do not run against any WELLCOME project.

-- Allow owners to delete their own unverified draft/submitted reports (e.g. rollback after failed evidence upload).
drop policy if exists "owners delete own submitted reports" on public.community_reports;
create policy "owners delete own submitted reports" on public.community_reports for delete to authenticated
using (owner_id = (select auth.uid()) and status = 'submitted' and verification_status = 'unverified');

-- Explicitly ensure authenticated users can create/read only what RLS permits.
grant select, insert on public.community_reports to authenticated;
grant update on public.community_reports to authenticated;
grant delete on public.community_reports to authenticated;
grant select, insert on public.report_evidence to authenticated;
grant select, update on public.profiles to authenticated;

-- Public users can see only general-location reports through the existing SELECT policy.
-- Role promotion and verification/status changes remain administrator-only via existing policies.
