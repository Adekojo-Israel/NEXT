# 0022_next_community_voice.sql — Review Pack (deliverables B–E)
**Companion to:** `supabase/migrations/0022_next_community_voice.sql` · **Date:** 2026-12-14
**Status:** DRAFT FOR REVIEW. Not executed. No live Supabase access. No other project files modified.

---

## B. Explanation of every table, policy and trigger

### B.1 Tables

| Table | Purpose | Key columns / constraints |
|---|---|---|
| `public.next_community_proposals` | Community Voice proposals | `id` uuid PK; `reference_code` unique (client generates `CV-…`, same idea as `NX-…` reports); `owner_id → auth.users` cascade; title 4–160, description 20–5000; `category` CHECK (report categories + Health access/Education); `state/lga/community` (same area model as `community_reports`); `related_report_id → community_reports` nullable (set null on report delete) so a proposal can reference a report; `is_anonymous` presentation flag (owner_id always stored — 0009 rule); `status` CHECK in the 10-value lifecycle, default `submitted`; `created_at/updated_at` |
| `public.next_proposal_votes` | One vote per user per proposal | **Composite PK `(proposal_id, user_id)`** — duplicate vote = unique violation at DB level; `support boolean` (support/oppose); `created_at`. No `id` column needed |
| `public.next_proposal_comments` | Discussion per proposal | `id`, `proposal_id` cascade, `author_id` cascade, `message` 1–2000, `is_anonymous`, `created_at`, `edited_at` |
| `public.next_proposal_follows` | Private per-user follow list (0006 pattern) | composite PK `(proposal_id, user_id)`, `created_at`; select-own / insert-if-visible / delete-own |
| `public.next_proposal_status_history` | Append-only audit of status changes | `id`, `proposal_id` cascade, `actor_id → auth.users` set null, `old_status`, `new_status`, `note ≤1200`, `created_at` |
| view `public.next_proposal_vote_totals` | Read model: **counts only**, scoped per requesting user | `proposal_id, vote_count, support_count, oppose_count` via `count(*) filter (where …)`; `security_barrier = true`; owner-invoked for aggregation but WHERE filters per requester (active profile; non-draft OR own draft OR admin) — rev B correction; voter identities never selected |

### B.2 Policies (18 total)

**Proposals (6):**
1. `NEXT active users read visible proposals` (SELECT) — active profile required; drafts visible only to owner/admin.
2. `Active users create own proposals` (INSERT) — `owner_id = auth.uid()`, status limited to `draft|submitted` (nobody self-assigns a decided status), active profile.
3. `Owners edit own draft proposals` (UPDATE) — USING and WITH CHECK both pin `owner_id = auth.uid()` **and** `status = 'draft'` → owners can edit content but can never change status.
4. `NEXT admins update proposals` (UPDATE) — `is_next_admin()`; **the only path that changes status**.
5. `Owners delete own early proposals` (DELETE) — owner, only while `draft|submitted` (mirrors 0002's report-delete rule).
6. `NEXT admins delete proposals` (DELETE) — admin moderation.

**Votes (4):**
7. `NEXT users read own proposal votes` (SELECT) — own row or admin. Voter identity is never public.
8. `Active users vote on votable proposals` (INSERT) — self + active profile + proposal currently in `submitted|under_discussion|open_for_voting`. PK blocks duplicates.
9. `Users change own vote while votable` (UPDATE) — own row, proposal still votable, WITH CHECK `user_id = auth.uid()`; plus **column-level grant `update (support)` only** (0021 pattern) so `proposal_id`/`user_id`/`created_at` are physically non-updatable.
10. `Users retract own proposal votes` (DELETE) — own row anytime, or admin (moderation).

**Comments (4):**
11. `NEXT active users read proposal comments` (SELECT) — active profile + proposal visible (same draft rule).
12. `Active users comment on visible proposals` (INSERT) — self + active + visible proposal.
13. `Authors edit own recent proposal comments` (UPDATE) — own row, within 15 minutes (0009 precedent), WITH CHECK pins author; **column-level grant `update (message, edited_at)` only**.
14. `Authors or admins delete proposal comments` (DELETE).

**Follows (3):**
15. `NEXT users read own proposal follows` (SELECT) — own rows only.
16. `Active users follow visible proposals` (INSERT) — self + active profile + proposal visible.
17. `NEXT users unfollow own proposals` (DELETE) — own rows only.

**Status history (1, renumbered 18):**
15. `NEXT active users read proposal status history` (SELECT) — active + visible proposal. **Deliberately no INSERT/UPDATE/DELETE policy and no write grant** — only the security-definer trigger writes.

### B.3 Triggers (2)

- `next_proposal_updated_at_trigger` (BEFORE UPDATE on proposals) → `set_next_proposal_updated_at()` — sets `updated_at := now()`; plain trigger with `search_path = ''` (0013 pattern); execute revoked from public.
- `next_proposal_status_history_trigger` (AFTER UPDATE **OF status** on proposals) → `next_record_proposal_status_change()` — `SECURITY DEFINER`, `search_path = ''`, inserts a history row only when `old.status is distinct from new.status`, with **actor = `auth.uid()`** (the real authenticated user, never a client-supplied value) — exact 0004 pattern. Because it is SECURITY DEFINER, it can write to the RLS-protected history table even though no role has an INSERT grant.

### B.4 Grants (least privilege)

- All 4 tables + view: `revoke all … from anon, authenticated` first; **nothing is ever granted to anon** (matches the community-tables model in 0008/0009).
- Proposals: `select, insert, update, delete` to authenticated (row-level policies do the real restriction).
- Votes: `select, insert, delete` + **column-level** `update (support)`.
- Comments: `select, insert, delete` + **column-level** `update (message, edited_at)`.
- Status history: `select` only.
- View: `select` to authenticated.

### B.5 Realtime

One guarded `do $$ … $$` block adds all five tables (`next_community_proposals`, `next_proposal_votes`, `next_proposal_comments`, `next_proposal_follows`, `next_proposal_status_history`) to the `supabase_realtime` publication if not already present (exact 0008/0009 guard pattern; `%I` formatting prevents injection).

### B.6 Requirement #9 — votes ≠ government decisions

Enforced three ways: (1) the status enum names the community outcome `community_priority` and table/column comments state that statuses and vote totals are citizen signals, not official decisions; (2) votes never touch proposal rows — only the admin UPDATE policy can change `status`, so a vote cannot set `accepted`/`completed`/etc.; (3) every status change is audit-logged with the real `actor_id`, so any later institutional response is attributable to an admin action, not to a vote.

---

## C. Security review

| Threat | Mitigation in 0022 | Verdict |
|---|---|---|
| Duplicate voting on one proposal | Composite PK `(proposal_id, user_id)` → unique violation; client must treat the error as "already voted" | ✅ DB-enforced |
| Voting on closed/archived proposals | INSERT/UPDATE policies require proposal status in the votable set | ✅ |
| Voter impersonation / voting as someone else | `user_id = auth.uid()` in every vote policy; column-level grant blocks rewriting `user_id` | ✅ |
| Changing another user's vote | UPDATE/DELETE USING require own `user_id` (or admin for delete) | ✅ |
| Ordinary user changing proposal status | Owner UPDATE pinned to `status='draft'` via WITH CHECK; only `is_next_admin()` policy can change status | ✅ |
| Forging/tampering status history | No write policy, no write grant on history table; only SECURITY DEFINER trigger with `search_path=''` writes, actor = `auth.uid()` | ✅ |
| Privilege escalation via client role field | No client-supplied role is trusted anywhere; `is_next_admin()` is server-side SECURITY DEFINER (0001) | ✅ |
| Voter-identity exposure | Base votes table: own/admin read only; view selects aggregates only, never `user_id` | ✅ |
| Totals leaked for invisible proposals (rev B issue) | View WHERE evaluated per requesting user (`auth.uid()`/`is_next_admin()` are session-based even in an owner-invoked view): active profile required; drafts only to owner/admin; anon has no grant | ✅ fixed in rev B |
| Anonymous abuse | `is_anonymous` is presentation-only; `owner_id`/`author_id` always stored for moderation (0009 rule) | ✅ |
| Anon access | `revoke all from anon` everywhere; no anon policies | ✅ |
| search_path hijack of definer trigger | `set search_path = ''` on the SECURITY DEFINER function; execute revoked from public | ✅ |
| SQL injection in realtime block | `format('%I')`; guarded existence checks | ✅ |
| Destructive changes to existing data | Zero `drop table/column`, no `truncate`, no `delete from`; only re-runnable `if not exists / or replace / drop … if exists` statement forms (file is one-time-use by policy — see warning) | ✅ verified by scan |
| RLS bypass | RLS **enabled and forced** on all 5 new tables (0013+ convention) | ✅ |
| Realtime leaking rows the subscriber can't read | Supabase realtime applies RLS to subscribers; all 5 tables are authenticated-only | ✅ |
| Cascades | Votes/comments/history cascade on proposal delete; rows cascade on user delete; `related_report_id` → SET NULL | ✅ intended |
| Residual risks / notes | Admin UPDATE policy lets an admin reassign `owner_id` (accepted — admins are trusted). No transition-graph enforcement between statuses (any admin can set any status; could be tightened later in a trigger). `updated_at` trigger is not SECURITY DEFINER but only touches `new.updated_at` (0013 pattern). Proposals/comments are authenticated-only, so a fully public anon landing view would need a later field-limited view (0007/0017 precedent) if wanted. | ⚠️ noted |

---

## D. Assumptions requiring verification before/after applying

1. **Live schema was verified directly, not via migration history:** the dedicated NEXT database has no public application migration-history table, so `supabase_migrations` was not and cannot be used. Prerequisite checks were performed directly against the existing schema (`information_schema.tables`, `pg_policies`, grants), and the five Community Voice tables were confirmed ABSENT before deployment. This migration depends on `public.profiles` (role_status, `is_next_admin()`) and `public.community_reports` — both from 0001.
2. `0022` assumed to be the next free number (duplicate 0010/0014 prefixes exist, so numbers alone don't prove order).
3. `reference_code` is generated client-side as `CV-…` (mirroring `NX-…` in cloud.js); the DB enforces only uniqueness + length 3–40. Frontend code to generate it does not exist yet (frontend is a later task).
4. Product decision: voting is allowed while status ∈ {`submitted`, `under_discussion`, `open_for_voting`}; relax/tighten by editing one policy if you want voting open immediately on submission.
5. Product decision: proposals/comments/history are **authenticated-only** (consistent with all community tables in 0008/0009). Anon-public read was deliberately not added.
6. `support` boolean = support/oppose; totals exposed only via the view.
7. Status transitions are admin-only in practice; there is no DB-level transition graph (e.g. draft→submitted→…). Add later if needed.
8. Comment edit window = 15 minutes (copied from 0009).
9. Proposal **evidence attachments are NOT in this migration** (would need a storage bucket + table like `report_evidence` in 0001) — future migration if wanted.
10. `pgcrypto` is ensured idempotently at the top (for `gen_random_uuid()`), same as 0001.
11. Realtime publication name `supabase_realtime` is guarded (no-op if absent).
12. The file is intended for **one-time** application: do not rerun it blindly, especially after a partial execution — inspect the schema first and apply only what is missing. Never run in any WELLCOME project.

---

## E. Static validation results — actual tests vs manual inspection

**Actual automated tests run (script executed against the file, 2026-12-14) — 26/26 PASS:**
dollar-quote balance · parenthesis balance · statement inventory (5 tables, 8 indexes, 18 policies each with matching `drop policy if exists`, 2 triggers, 2 trigger functions, 1 view, 5× enable+force RLS, 9 grants, 7 revokes, 1 guarded realtime block) · destructive-statement scan (none) · all FK targets exist in 0001–0021 or this file · zero naming conflicts with the existing 21 migrations · no `GRANT … TO anon` · per-table revoke-all + ≥1 policy · composite PK on votes present · status history is SELECT-only (no write policy/grant) · column-level `update (support)` and `update (message, edited_at)` present and no table-wide UPDATE on those tables · both trigger functions pin `search_path=''` · status-history function is SECURITY DEFINER and trigger is `AFTER UPDATE OF status` · WELLCOME warning in header · server-side `is_next_admin()` used.

**Cross-checks run against the existing project (actual tests):** grep of all 21 migrations + all JS/TS for `proposal|vote` → zero pre-existing objects (confirms greenfield and no conflicts); every referenced object (`profiles`, `community_reports`, `auth.users`, `is_next_admin`, `pgcrypto`, `gen_random_uuid`) confirmed present in 0001–0021.

**Manual inspection only (NOT machine-verified):**
- SQL grammar/semantics against a real PostgreSQL parser — **not tested** (no database available/allowed in this task). Parenthesis/dollar-quote balance passed, but a real `psql` parse is still required.
- Policy logic correctness under live RLS (two-account tests) — **not tested**; must be done after applying, with synthetic data and two test accounts.
- View privilege behavior (`security_barrier` + view-owner semantics) — verified by reading 0007's identical pattern, not executed.
- Realtime delivery — not tested.
- No public application migration-history table exists in the dedicated NEXT database, so migration history cannot be used to confirm 0001–0021; the schema was inspected directly instead.

**Bottom line:** structurally sound and convention-consistent; still requires (a) live migration-history check, (b) a real Postgres parse/apply in next-nigeria, (c) two-account RLS/realtime tests — before any frontend codes against it.
