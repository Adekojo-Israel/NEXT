# MIGRATION PROPOSAL — NEXT v16.0.0 Workforce / Economy cloud persistence
**STATUS: PROPOSAL ONLY — NOT EXECUTED. No SQL has been run. Requires explicit owner approval before any migration is created or applied.**

## Why existing structures cannot support this
The existing schema (migrations 0001–0030) has `learning_records` and the community/health tables, but **no tables for workforce profiles, projects/opportunities, applications, milestones, reports or verification requests**, and no storage bucket for recruitment evidence. v16.0.0 therefore keeps all workforce data **device-local** (`next-workforce-v1`) with clearly labelled demo records. Authenticated, RLS-protected cloud persistence for the new pillar needs the tables below.

## Proposed new tables (all with `enable row level security`)
1. `workforce_profiles` — `id uuid pk default gen_random_uuid()`, `user_id uuid references auth.users(id) on delete cascade`, `kind text check in ('worker','owner')`, `payload jsonb not null`, `verification_status text check in ('unverified','pending','verified','rejected','suspended') default 'unverified'`, `created_at/updated_at timestamptz`. **RLS**: owner can CRUD only `user_id = auth.uid()`; `verified` may only be set by a SECURITY DEFINER function granted to an `admin` role (never by client writes — enforce with a `check (verification_status <> 'verified' or auth.uid() in (select user_id from admins))` or trigger).
2. `workforce_projects` — `id, owner_id references auth.users, title, category, location, arrangement, employment_type, paid boolean, compensation jsonb, openings int, description, problem, responsibilities, skills_required text[], qualifications text[], start_date, end_date, deadline, status text check in ('draft','published','paused','closed','cancelled'), created_at/updated_at`. RLS: anyone authenticated may **read published** rows; only the owner may insert/update/delete their rows (`owner_id = auth.uid()`). Public (anon) read of published listings should be explicitly decided — default deny.
3. `workforce_applications` — `id, project_id references workforce_projects on delete cascade, applicant_id references auth.users, note text, status text check in (…lifecycle…), history jsonb, created_at/updated_at`. RLS: applicant sees own rows; project owner sees rows for own projects; no cross-access.
4. `workforce_milestones` — `id, project_id, title, status, due, evidence_text, created_at/updated_at`. RLS: same visibility as project.
5. `workforce_reports` — `id, reporter_id, target_type, target_id, reason, details, status check in ('open','under-review','resolved','dismissed'), created_at`. RLS: reporter sees own; moderation role reads all. Details must never include ID documents/bank details (app-side redaction + length limits).
6. `workforce_audit` — `id, actor_id, action, detail, at` — insert-only for clients, read own; used for sensitive recruitment actions.
7. Storage bucket `next-workforce-evidence` (private): policies — owner uploads, owner + assigned reviewers read; never public; documents are not displayed publicly.

## Indexes/constraints
`workforce_projects(status, category, location)`, `workforce_applications(project_id)`, `(applicant_id)`, GIN on `skills_required`, FK constraints as above, `check (openings > 0)`.

## Safety rules to preserve
- Verification: `verified` only via authorized review path; client can never write it.
- No payment processing: compensation stored as jsonb text; no transaction tables.
- Minors/exploitation: app-side guards + report categories; optionally a DB check rejecting listings whose description matches an exploitation pattern (review needed).
- No discriminatory matching: matching stays deterministic client-side on non-protected attributes; no automated decisions.

## Rollback
Drop the new tables/bucket in reverse order (they are additive; no existing table is altered). Rollback script included in the approval package before execution.

## Verification queries (after approval, run by owner)
- RLS negative tests with two synthetic test users (insert/select cross-user → denied).
- `select policyname, cmd, roles from pg_policies where tablename like 'workforce_%'`
- Confirm `verification_status` cannot be set to 'verified' by a normal authenticated client.

## What v16.0.0 ships without this migration
Device-local workforce/economy data, demo-labelled, plus this proposal. Authenticated cloud save of workforce records is **BLOCKED** until this migration is approved and applied by the owner.
