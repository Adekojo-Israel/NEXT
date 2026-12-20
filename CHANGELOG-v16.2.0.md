# CHANGELOG — NEXT v16.2.0 (Workforce cloud stage)

Baseline: v16.1.0 (ZIP `NEXT-v16.1.0-Platform-Expansion.zip`, sha256
`f98a49010b05f044c967af8d314d0d7223bd484e17f9dc57003bf2d3943d39cf`, preserved separately,
extracted at `/home/user/NEXT-v16.1.0-baseline/`). **No SQL executed. No deployment.**

## Migration numbering — discrepancy resolved
`supabase/migrations/` held **30 files** but the numeric prefixes run 0001–0029 with
duplicates at 0010/0014 and no 0012 → "30 migrations" (file count) ≠ "through 0030"
(max prefix 0029). No `0030*` file existed → **next forward-only migration = 0030**.
Live `supabase_migrations.schema_migrations` inspection is **BLOCKED** (no authorised
owner credentials in this session); the owner is instructed to confirm max version
≤ 0029 before applying (docs/0030-APPLY-INSTRUCTIONS.md).

## Added
- `supabase/migrations/0030_next_workforce_cloud.sql` — complete executable forward-only
  migration (PENDING OWNER APPLICATION): `next_wf_profiles`, `next_wf_projects`,
  `next_wf_applications`, `next_wf_application_history` (append-only),
  `next_wf_offers`, `next_wf_engagements`, `next_wf_milestones`,
  `next_wf_milestone_history` (append-only), `next_wf_reports`, `next_wf_notifications`;
  safe views `next_wf_public_profiles`, `next_wf_report_summary`; RLS enabled+forced on
  all ten tables; SELECT-only grants for `authenticated` (all writes via SECURITY DEFINER
  RPCs with `set search_path = ''`, `auth.uid()` validation, server-side transition maps);
  partial unique index for one active application per (project, worker) with
  reapplication-as-new-row; one-live-offer partial unique index; server-side 8-char
  crypto reference generation; realtime publication (RLS still applies).
- `supabase/verification/0030_workforce_cloud_verification.sql` — read-only verification,
  15 checks with expected results/SQLSTATEs (42501 / 23505 / P0002 documented).
- `docs/0030-APPLY-INSTRUCTIONS.md`, `docs/0030-ROLLBACK-INSTRUCTIONS.md` (rollback NOT executed),
  `docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md`.
- `src/workforce-cloud.js` — `window.NEXT_WF_CLOUD`: probe (detects "migration 0030 not
  applied" via 42P01), RLS-filtered reads, RPC-only writes, realtime subscribe. Uses only
  the existing anon-key `window.NEXT_SUPABASE_CLIENT`; no service_role, no secrets, no
  raw SQL from the client.

## Changed
- `src/workforce.js` — optional LIVE cloud mode layered over the unchanged v16.1.0 LOCAL
  logic: honest LIVE/LOCAL badge in the hero, profile storage label, cloud branches for
  project create/update/status, apply, status changes, offers, milestones, reports,
  profile saves; `cloudAction()` wrapper (busy-guard, error toast, refresh); LOCAL data
  is never presented as synced; `NEXT_WORKFORCE.isCloud()/cloudState()/refreshCloud()` added.
- `src/service-centre.js` — inbox merges LIVE cloud notifications (labelled) above the LOCAL
  device inbox when signed in and 0030 applied; cloud mark-read.
- `src/notifications.js` — device-local inbox panel also lists LIVE cloud wf notifications
  (labelled) when available.
- `index.html` — footer Version 16.2.0; loads `src/workforce-cloud.js` before `workforce.js`.
- `src/learn.js` `version: '16.2.0'`; `src/economy.js` eyebrow v16.2.0.
- `qa/integration-qa.py` — re-pinned to 16.2.0 + new v16.2.0 checks (module load order,
  31 migration files / max prefix 0030, RLS-forced on all ten tables, no write grants on
  history tables, security-definer count, no secret patterns in workforce-cloud.js,
  LOCAL/LIVE labels present).
- `README.md` — v16.2.0 entry; v16.1.0 marked previous.

## Unchanged (protected)
`src/backend-config.js`, `src/auth.js`, `src/cloud.js`, `supabase/functions/next-ai/index.ts`,
all migration files 0001–0029 (byte-identical to the v16.1.0 baseline), schema/RLS/auth of all
existing tables, rate limits, ownership rules.

## Honest status
- Migration 0030: **PENDING OWNER APPLICATION — NOT executed by the agent**; verification
  SQL read-only; behavioural two-account tests **BLOCKED** (no test credentials) — nothing
  simulated or claimed LIVE.
- Frontend LIVE mode is only active when signed in AND 0030 applied; otherwise the app is
  honestly LOCAL. Cross-account workflow (owner publishes → worker discovers → applies →
  review → offer → accept → onboarding → work → milestones → completion) is implemented
  end-to-end in code but **not verified against the live database** in this session.
