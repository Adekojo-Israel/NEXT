# MIGRATION PROPOSAL — v16.1.0: cloud persistence for NEXT Workforce (cross-user recruitment)

**STATUS: PROPOSAL ONLY — NOT EXECUTED. Requires explicit owner approval before any SQL is run.**
No migration has been created in `supabase/migrations/`, nothing has been applied, and no schema/RLS
was touched. Migrations 0001–0030 are untouched. The v16.0.0 proposal
(`docs/MIGRATION-PROPOSAL-v16-workforce.md`) is superseded by this document.

## 1. Exact missing capability

The v16.0.0/v16.1.0 Workforce module persists everything to `localStorage` (`next-workforce-v1`).
Therefore **two different accounts/devices can never see each other's projects or applications**:
a project published by "owner A" on device A is invisible to "worker B" on device B. The local
workflow is a single-device simulation and is labelled LOCAL in the UI. Genuine multi-user
recruitment (owner publishes → worker on another account discovers → applies → owner manages
the lifecycle → both sides see the same status) is **BLOCKED** on this missing capability.

## 2. Design rules (same as the existing schema)

- Dedicated project `uvzreyitzqmncfqdkzwy` only. Forward-only migration (new file `0031_…sql`), never edits 0001–0030.
- `reference_code text not null unique check (char_length between 3 and 40)` — the new 8-character refs fit.
- RLS **enabled and FORCED** on every new table; owner-scoped rows via `auth.uid()`; no public buckets; no UPDATE on history tables (append-only); `next-ai` and all existing policies untouched.
- Internal `id uuid` stays internal; clients use `reference_code` (identifier, **never** an authorisation mechanism — every lookup is additionally filtered by RLS).
- No service_role in the frontend; publishable anon key only (as today).
- Compensation is stored as **text** (amount/currency/arrangement) — NEXT still never processes payments.
- Verification columns accept only `unverified | pending | rejected | suspended` from clients; `verified` requires an admin/reviewer path outside the client (existing pattern from health/pharmacy verification).
- Notifications: reuse the existing `next_notification_state` / activity pattern (migration 0016) — insert notification rows on status changes via the owner's own writes; no email/SMS/push.

## 3. Proposed tables (all `public.`, RLS forced)

```sql
-- 0031_next_workforce_cloud.sql  (PROPOSED — do not run without approval)
create table if not exists public.next_wf_projects (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique check (char_length(reference_code) between 3 and 40),
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_kind text not null check (owner_kind in ('individual','organisation')),
  owner_name text not null check (char_length(owner_name) between 2 and 120),
  title text not null check (char_length(title) between 4 and 160),
  problem text, description text not null, responsibilities text,
  category text not null, location text, arrangement text check (arrangement in ('Onsite','Remote','Hybrid')),
  employment_type text not null, paid boolean not null default true,
  comp_amount text, comp_currency text, comp_arrangement text,   -- text only; NEXT never processes payments
  openings int not null default 1 check (openings between 1 and 500),
  skills_required text[] not null default '{}',
  qualifications text[] not null default '{}',
  start_date date, end_date date, deadline date,
  status text not null default 'draft' check (status in ('draft','published','paused','closed','cancelled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.next_wf_applications (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique check (char_length(reference_code) between 3 and 40),
  project_id uuid not null references public.next_wf_projects(id) on delete cascade,
  worker_id uuid not null references auth.users(id) on delete cascade,
  note text, skills_snapshot text[] not null default '{}',
  status text not null default 'submitted'
    check (status in ('submitted','received','under review','shortlisted','interview/assessment',
                      'offer','accepted','declined','rejected','withdrawn','onboarding','in progress',
                      'completed','cancelled','expired')),
  created_at timestamptz not null default now(),
  unique (project_id, worker_id)   -- one active application per worker per project; re-apply handled by status rules
);
create table if not exists public.next_wf_application_history (   -- APPEND-ONLY: no UPDATE/DELETE grants
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.next_wf_applications(id) on delete cascade,
  status text not null, note text, actor text not null,           -- actor: 'owner' | 'worker' | 'system'
  created_at timestamptz not null default now()
);
create table if not exists public.next_wf_offers (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.next_wf_applications(id) on delete cascade,
  terms text not null, comp_amount text, comp_currency text, comp_arrangement text,
  status text not null default 'sent' check (status in ('sent','accepted','declined','withdrawn')),
  created_at timestamptz not null default now(), decided_at timestamptz
);
create table if not exists public.next_wf_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.next_wf_projects(id) on delete cascade,
  title text not null, status text not null default 'todo'
    check (status in ('todo','in progress','done','acknowledged')),
  due date, evidence_note text, acknowledged_by uuid references auth.users(id), acknowledged_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.next_wf_milestone_history (      -- APPEND-ONLY
  id uuid primary key default gen_random_uuid(),
  milestone_id uuid not null references public.next_wf_milestones(id) on delete cascade,
  status text not null, actor text not null, created_at timestamptz not null default now()
);
create table if not exists public.next_wf_reports (                 -- trust & safety reports
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique check (char_length(reference_code) between 3 and 40),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('listing','worker','profile')),
  target_ref text not null, reason text not null, details text,
  status text not null default 'open' check (status in ('open','under review','resolved','dismissed')),
  created_at timestamptz not null default now()
);
create table if not exists public.next_wf_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text, headline text, bio text, availability text,
  locations text[] default '{}', arrangements text[] default '{}',
  employment_types text[] default '{}', categories text[] default '{}',
  skills jsonb not null default '[]',       -- [{name, level, evidence}] evidence in (self-declared|evidence-submitted|demonstrated-learn|demonstrated-project)
  experience jsonb not null default '[]',
  owner_kind text, owner_name text, registration_note text,
  verification text not null default 'unverified' check (verification in ('unverified','pending','rejected','suspended')),
  updated_at timestamptz not null default now()
);
-- indexes
create index if not exists next_wf_projects_status_idx on public.next_wf_projects(status);
create index if not exists next_wf_projects_owner_idx on public.next_wf_projects(owner_id);
create index if not exists next_wf_applications_project_idx on public.next_wf_applications(project_id);
create index if not exists next_wf_applications_worker_idx on public.next_wf_applications(worker_id);
create index if not exists next_wf_app_history_app_idx on public.next_wf_application_history(application_id);
create index if not exists next_wf_milestones_project_idx on public.next_wf_milestones(project_id);
```

## 4. Proposed RLS policies (summary)

- `next_wf_profiles`: owner full access (`auth.uid() = user_id`); no public read of registration_note — select policy returns the row to its owner only; a separate **public-safe** view exposes only `user_id, display_name, headline, verification` for directory display (no contact data).
- `next_wf_projects`: INSERT by any authenticated user (all legitimate owner types allowed; `owner_id = auth.uid()`); SELECT public read of **published** projects only (drafts owner-only); UPDATE/DELETE owner-only, and status transitions enforced in the client **and** by a `check` + trigger-free approach: clients send only allowed transitions (the v16.1.0 transition map); the DB additionally constrains `status` values. Deadline expiry handled by a read-time view (`published and (deadline is null or deadline >= current_date)`).
- `next_wf_applications`: worker INSERT with `worker_id = auth.uid()` and only when the project is published/not expired and `openings` not filled (enforced via a SECURITY DEFINER helper `wf_can_apply(project_id)` — read-only on projects); worker SELECT own applications; owner SELECT applications of own projects; owner UPDATE status only through a SECURITY DEFINER function `wf_set_application_status(app_id, new_status)` that validates the transition map server-side and appends to `next_wf_application_history`; worker UPDATE only `withdrawn` from allowed states (same helper, actor='worker'). The `unique (project_id, worker_id)` enforces duplicate prevention at the DB level; re-apply after a terminal status is implemented by the helper setting status back to `submitted` and appending history (never deleting).
- `next_wf_application_history`, `next_wf_milestone_history`: INSERT-only for authenticated actors (append-only by omission of UPDATE/DELETE grants); SELECT by application/project owner and the applicant.
- `next_wf_offers`: owner (project owner) INSERT/SELECT; worker SELECT own; worker UPDATE status to accepted/declined only via helper; history appended.
- `next_wf_milestones`: owner of project full; assigned workers (applications with status in accepted/onboarding/in progress/completed on that project) may INSERT progress rows / update evidence_note via helper; owner acknowledges (`acknowledged`).
- `next_wf_reports`: reporter INSERT; reporter + admin SELECT; status changes admin-only (existing admin pattern); reports never expose reporter identity publicly.
- Notifications: on each helper-driven status change, INSERT into the existing notification/activity tables (0016 pattern) for the counterparty — in-app only.

## 5. Security tests to run after application (read-only verification SQL, separate file)

1. anon INSERT/SELECT on each new table → expect 42501/empty. 2. user A cannot SELECT/UPDATE user B's draft project. 3. user B cannot UPDATE an application of A's project. 4. `wf_set_application_status` refuses illegal transitions (e.g. rejected → in progress). 5. duplicate application insert → 23505. 6. history tables reject UPDATE/DELETE for anon and owner roles. 7. verification column rejects 'verified' from client inserts. 8. closed project blocks new applications via `wf_can_apply`. 9. `next_wf_reports` hides reporter_id from non-admins. 10. service_role privileges unchanged.

## 6. Rollback

Forward-only: rollback = `drop table if exists … cascade` for the `next_wf_*` tables only (no existing object touched), plus `drop function if exists wf_*`. Documented, rehearsed on a scratch project first. Never destructive to 0001–0030 objects.

## 7. Dependencies / order

Requires: existing auth (`auth.users`), migration 0016 notification state. Blocks: real cross-user recruitment, cloud-synced profile, Economy board reading real published projects, NEXT Service cross-device inbox. Does **not** change: Learn, Health, Civic, Community, Voice, existing migrations, `next-ai`.
