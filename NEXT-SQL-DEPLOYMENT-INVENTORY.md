# NEXT — SQL deployment inventory & manual-execution reconciliation

**Project:** `next-nigeria` — Supabase project ref `uvzreyitzqmncfqdkzwy`
(`https://uvzreyitzqmncfqdkzwy.supabase.co`). **Never** run any of these in a
WELLCOME, WELLCOME HYBRID or WELLCOME TRANS project.
**This document is an inventory only. No SQL was executed by the agent;
owner-executed items are recorded with their reported results (see §8d). No
live behavioural test is claimed as passed.**

Statuses used below: **APPLIED** · **APPLIED — CORE PERMISSION VERIFICATION
PASSED** · **VERIFIED** · **CHECKED BUT INCOMPLETE** ·
**NOT RUN** · **PENDING APPLICATION** · **UNKNOWN**.

---

## 1. Complete SQL file inventory (sha256 prefixes; full hashes reproducible via `sha256sum`)

### 1.1 Migrations — `supabase/migrations/` (apply-once, ordered)
| File | sha256 (16) | Content | Status |
|---|---|---|---|
| 0001_next_foundation.sql | ce7576d80b06ee7d | profiles, `community_reports`, report evidence + private `next-report-evidence` bucket, `is_next_admin()` | APPLIED |
| 0002_next_cloud_integration.sql | 9c306bcc20c94e53 | cloud integration tables | APPLIED |
| 0003_next_shared_community_updates.sql | a06058f4ef09864c | public updates / moderation | APPLIED |
| 0004_next_secure_staff_workflow.sql | 02aa079df5814281 | staff workflow | APPLIED |
| 0005_next_verification_field_response.sql | bbee0d75f9731aba | verification/field response | APPLIED |
| 0006_next_report_follows.sql | 46d780420cf8c618 | report follows | APPLIED |
| 0007_next_health_access_cloud.sql | d5a76a26d656bb5a | health access cloud | APPLIED |
| 0008_next_community_cloud.sql | 9a90759589b4af93 | community posts/groups/memberships/events | APPLIED |
| 0009_next_trusted_community.sql | 3aad0d0641cc7278 | visibility/is_anonymous/published_at + feed RLS | APPLIED |
| 0010_next_ai_memory.sql | 8450230bf60a7de5 | AI memory | APPLIED |
| 0010_next_community_styled_posts.sql | 655a302dcfeb9cc3 | text-post backgrounds | APPLIED |
| 0011_next_ai_personalisation.sql | 6a809336261121c3 | AI personalisation | APPLIED |
| 0013_next_unified_ecosystem_records.sql | ffb60067aa7359f6 | ecosystem records | APPLIED |
| 0014_learning_records_owner_rls.sql | a113e92263dea5b0 | learning records RLS | APPLIED |
| 0014_next_ecosystem_import_operations.sql | 0ce3dfbdbe74d4bf | ecosystem import ops | APPLIED |
| 0015_next_user_workspace_cloud.sql | 4caafc7a128d8c6b | user workspace | APPLIED |
| 0016_next_notification_cloud_state.sql | afdfbf3d1c5ba225 | notifications | APPLIED |
| 0017_next_public_service_directory.sql | 2e54332a472058d0 | service directory | APPLIED |
| 0018_next_provider_notifications.sql | 2e29c081224e6211 | provider notifications | APPLIED |
| 0019_next_provider_referral_responses.sql | f67c1c29712e7962 | referral responses | APPLIED |
| 0020_next_admin_provider_response_review.sql | 088d8f7151189934 | admin review | APPLIED |
| 0021_next_provider_notification_column_hardening.sql | 09a16d15ea7b78fd | column hardening | APPLIED |
| 0022_next_community_voice.sql | 00572cd3d3ec3f5e | Community Voice (proposals/votes/follows) — byte-stable | **APPLIED + VERIFIED** (never rerun) |
| 0023_next_proposal_report_links.sql | a488b569050a559e | proposal↔report links — byte-stable | **APPLIED + VERIFIED** (never rerun) |
| 0024_next_community_feed.sql | f7ecc2749c932776 | feed media/reactions/comments + private `next-community-media` bucket + hardened storage policies | **APPLIED once by the owner — do NOT rerun** |
| 0025_next_post_comments_update_columns.sql | 844933784e039ad3 | revoke table-level UPDATE on `next_post_comments`; grant `UPDATE (body, updated_at)` only | **APPLIED — CORE PERMISSION VERIFICATION PASSED — applied once by the owner; do NOT rerun (§8d)** |
| 0026_next_public_projects.sql | see chat | public project tracking: `next_public_projects` + append-only `next_project_updates`, RLS forced, admin-only status | **APPLIED — SECURITY VERIFICATION PASSED — applied once by the owner; do NOT rerun (§8f)** |
| 0027_next_proposal_evidence.sql | bceb1628e68b9845 | Community Voice proposal evidence: private `next-proposal-evidence` bucket + `next_proposal_evidence` metadata table (RLS forced; owner insert; no UPDATE; report-evidence schema untouched) | **PENDING USER APPLICATION — added in v14.39.0, never run (§8g); do NOT rerun once applied** |
| 0028_next_incidents.sql | 6e41072b1cf33aa1 | Community incidents: `next_incidents` (no DELETE policy/grant; column-level UPDATE on 7 editable columns only — immutable columns incl. `created_by` protected without any self-referencing RLS subquery) + `next_incident_reports` (admin-only link/unlink) + genuinely append-only `next_incident_updates` (no UPDATE/DELETE) + `next_incident_follows` (own rows, not published to Realtime); RLS forced on all four; admin-only create/update/link; private reports never leak via links | **PENDING USER APPLICATION — added in v14.40.0, never run (§8h); do NOT rerun once applied** |
| 0030_next_workforce_cloud.sql | 9a717918ad29f0f5 | Workforce cloud: 10 next_wf_* tables + 2 views + 20 wf_* functions (14 RPCs + 6 helpers, 0 overloads) + forced RLS, definer RPCs, append-only histories, partial unique indexes, concurrency locks, openings enforcement | **APPLIED by the owner 2026-12-20** (SQL Editor, uvzreyitzqmncfqdkzwy; reported "Success. No rows returned."; post-apply counts 10 tables / 2 views / 20 functions / 1 pgcrypto generator in `extensions` — inventory of the applied objects, owner-reported; verification §33 has the live queries). pgcrypto call schema-qualified to `extensions.gen_random_bytes` (v16.2.3 sync; no `public.gen_random_bytes` exists). DO NOT RERUN |

### 1.2 Verification / diagnostic scripts — `supabase/verification/`, `supabase/diagnostics/`
| File | sha256 (16) | Read-only? | Status |
| verification/0030_workforce_cloud_verification.sql | 0830e60e51188c6d | yes (SELECT-only / catalog; §14–16/§21–25/§30–31 manual savepoint scripts commented) | **READ-ONLY — run live now that 0030 is APPLIED** (owner); §32 pgcrypto schema check, §33 APPLIED inventory + 20-function reconciliation; behavioural SQLSTATE tests still NOT VERIFIED without test accounts |
|---|---|---|---|
| verification/0024_pre_application_inspection.sql | 7d9ca29c4d7d5283 | yes (SELECT-only) | **NOT RUN** (owner applied 0024 without it) |
| verification/0024_post_application_verification.sql | **3b8496dc6ec035a8** | yes | byte-identical to the owner-supplied/executed copy `uploads/0024_post_application_verification.sql`; **run only as individual queries A–G — see §3; full script NOT confirmed run end-to-end → CHECKED BUT INCOMPLETE** |
| verification/0025_post_comment_update_columns_verification.sql | 6d24ab6f3999af89 | yes | **CORE PERMISSION CHECKS PASSED** (owner read-only run, §8d); full §1–§10 script **NOT RUN** end-to-end |
| verification/0026_public_projects_verification.sql | see chat | yes | **SECURITY CHECKS PASSED** (owner read-only policy inspection, §8f); full script may still be run read-only |
| verification/0027_proposal_evidence_verification.sql | cad796f682aedab8 | yes (SELECT-only, expect-annotated) | **NOT RUN — PENDING USER APPLICATION** (run after 0027 is applied; §8g) |
| verification/0028_incidents_verification.sql | 35698360c29b31c3 | yes (SELECT-only, expect-annotated) | **NOT RUN — PENDING USER APPLICATION** (run after 0028 is applied; §8h) |
| verification/verify_provider_workflow_privileges.sql | 02283a0e69d69c95 | yes | packaged; owner execution **UNKNOWN** |
| diagnostics/0012_read_only_rls_audit.sql | e8795fe54f766b1c | yes | packaged; owner execution **UNKNOWN** |

### 1.3 Related non-SQL deployment artifact
| File | sha256 (16) | Status |
|---|---|---|
| supabase/functions/next-ai/index.ts | 6b4e54194c6e5bcd | edge function (deployed earlier; not part of this task) |

**Reconciliation note (fixed in this update):** the owner-executed copy of
the 0024 post-application script queries `public.community_reports` (the real
table created by 0001). The previously packaged copy referenced
`public.next_reports` in 3 queries (fingerprint + 2 data-count queries),
which would error live. The packaged `0024_pre_application_inspection.sql`
and `0024_post_application_verification.sql` were corrected to
`community_reports`; the packaged post-application script is now **byte-identical**
to the owner-executed file (sha256 `3b8496dc6ec035a8b29768b8c0d6b14579c8da69ee810f927b206a6bc1be08c5`).
Integration QA re-run after the fix: 234/234 PASS; all 10 smoke suites PASS.

---

## 2. What the owner's post-application script checks vs. what was actually run

The script's sections: (1) table structures, (1b) constraints, (1c) indexes,
(2) RLS enabled+forced, (3)/(3b) policies on the 3 tables + media SELECT qual,
(4) grants + anon=0, (5)/(5b) private bucket + 3 storage policies + legacy-policy
absence, (6) realtime publication, (7)/(7b) `next-report-evidence` bucket,
policies, object counts, (8)/(8b) data counts + migration spot-checks,
(8c) WELLCOME guard.

## 3. Actual manual SQL execution history (owner-supplied results)

| # | Manual check (after applying 0024) | Maps to script section | Result supplied | Status |
|---|---|---|---|---|
| A | RLS enabled=true, forced=true on `next_post_comments`, `next_post_media`, `next_post_reactions` | §2 | all three t/t | **VERIFIED** |
| B | `next-community-media` bucket: public=false ("private"), 5 MB, JPEG/PNG/WebP | §5 | as expected | **VERIFIED** |
| C | The 3 storage.objects policies ("Active users read media of posts they can read", "Owners upload community post media", "Owners or admins delete community post media") — full expressions retrieved and reviewed | §5b | reviewed, restrictions present | **VERIFIED (structural review only — NOT behavioural)** |
| D | Grants on the 3 new tables inspected | §4 | inspected | **VERIFIED (structural)** |
| E | All RLS policies on the 3 tables inspected | §3/3b | inspected | **VERIFIED (structural)** |
| F | `next_post_comments` columns: id, post_id, author_id, body, created_at, updated_at | §1 | as expected | **VERIFIED** |
| G | `authenticated` column UPDATE privileges on `next_post_comments` = all six columns | §4 (grant scope) | all six UPDATE → led to migration 0025 | **VERIFIED** (and exposed the 0025 issue) |
| — | 0024 applied once via SQL Editor | — | applied | **APPLIED (do not rerun)** |
| — | 0024 pre-application inspection | pre-script | owner did not run it | **NOT RUN** |
| — | 0024 post-application script run as one execution | whole script | only individual queries A–G confirmed | **CHECKED BUT INCOMPLETE** |
| — | Migration 0025 | applied once by owner; Supabase: "Success. No rows returned" | **APPLIED — CORE PERMISSION VERIFICATION PASSED** |
| — | 0025 verification script | — | core checks run read-only by owner, all passed (§8d) | **CORE CHECKS PASSED; full script NOT RUN end-to-end** |
| — | Migration 0026 (public project tracking, v14.37.0) | applied once by owner; Supabase: "Success. No rows returned" | **APPLIED — SECURITY VERIFICATION PASSED** |
| — | 0026 verification script | — | policy-level checks passed by owner (§8f) | **SECURITY CHECKS PASSED; live behavioural matrix NOT RUN** |
| — | Two-account live behavioural matrix (docs/0024-APPLY-INSTRUCTIONS.md, 20 rows) | — | not run | **NOT RUN — no live behavioural test is claimed** |
| — | verify_provider_workflow_privileges.sql, 0012 diagnostic | — | owner execution not reported | **UNKNOWN** |

**Rule applied:** an individual query is NOT counted as proof that the whole
verification script passed — the script as a single run remains CHECKED BUT
INCOMPLETE.

## 4. Checks that CANNOT be completed because the pre-application inspection was not run
- Pre-application **data counts** (`next_community_posts`, groups, memberships,
  `community_reports`, `next_proposal_votes`, `storage.objects` in
  `next-report-evidence`) were never captured → post-script §8 "counts must
  EQUAL the pre-application count" and §7 "compare with pre-application
  output" have **no baseline** → status **UNKNOWN / cannot be verified
  retroactively**. Only current-state values can be recorded from now on.
- Pre-application **policy baseline** for `next-report-evidence` and the
  existing tables was not captured → "unchanged since before 0024" cannot be
  proven by comparison; only the current definitions can be inspected.
- Pre-existing-object / conflict checks (pre-script §1) were never run →
  we rely on the owner's post-hoc checks A–G instead. Status **NOT RUN**.

## 5. Script sections already covered by A–G vs. still outstanding
Covered (structural): §1 columns (F), §2 RLS forced (A), §3/3b table policies
(E), §4 grants (D, G), §5 bucket (B), §5b storage policies (C).
Outstanding (NOT RUN): §1b constraints, §1c indexes, §3b media-SELECT qual
spot-check as its own query (E reviewed policies, but the explicit qual
spot-check was not reported), §4 anon=0 count, §5b legacy-policy-absence
count, §6 realtime publication entries, §7/7b `next-report-evidence`
bucket/policies/object counts, §8/8b current data counts + migration
spot-checks, §8c WELLCOME guard, §2 pg_class RLS on `next_community_posts`.

## 6. Safe remaining execution sequence (all in project `uvzreyitzqmncfqdkzwy` only, SQL Editor, read-only where stated)
1. **Capture current baseline now (read-only):** run the packaged
   `supabase/verification/0024_post_application_verification.sql` once and
   record all outputs — this fills every outstanding structural section (§1b,
   §1c, §3b, §4 anon, §5b legacy, §6, §7/7b, §8/8b/8c) with current-state
   values (the missing pre-0024 baseline stays UNKNOWN and must be recorded
   as such, not backfilled).
2. ~~**Apply 0025 exactly once**~~ **DONE — 0025 was applied exactly once by the
   owner** (Supabase: "Success. No rows returned"; §8d). **Never rerun 0025,
   0024, 0023 or 0022.**
3. **Verify 0025 (read-only):** **core checks already PASSED by the owner**
   (§8d). The full script
   `supabase/verification/0025_post_comment_update_columns_verification.sql`
   may still be run read-only any time; expected: UPDATE only on
   body/updated_at, no table-level UPDATE, anon=0, RLS forced, 15-minute
   policy intact, WELLCOME guard 0 rows.
4. **0025 live behavioural test (manual, rolled-back transaction):** per
   `docs/0025-APPLY-INSTRUCTIONS.md` — body/updated_at update succeeds;
   id/post_id/author_id/created_at → 42501; >15 min → RLS denies.
5. **0024 live behavioural matrix (two accounts A/B/C):** the 20-row matrix
   in `docs/0024-APPLY-INSTRUCTIONS.md` (upload, signed URL, visibility,
   403 denials, delete, max-3, foreign folder, mime/size, anon, likes,
   comments, realtime, TTL). Only after these pass may 0024/0025 be marked
   "applied + verified" in CHANGELOG/QA-REPORT.

## 7. Consolidated execution-history summary
- **APPLIED:** migrations 0001–0026 (0022/0023 also verified; 0024 applied once; 0025 applied once — §8d; **0026 applied once — security verification passed, §8f**;
  **0025 applied once by the owner — APPLIED — CORE PERMISSION VERIFICATION PASSED, §8d**).
- **VERIFIED (owner-supplied):** RLS enabled+forced on the 3 feed tables (A);
  private bucket settings (B); the 3 storage policies reviewed (C, structural);
  table grants (D); table RLS policies (E); comment columns (F); six-column
  UPDATE privileges (G, which motivated 0025).
- **CHECKED BUT INCOMPLETE:** the 0024 post-application verification script
  (run as individual queries, not as one confirmed full pass).
- **NOT RUN:** pre-application inspection; the 0026 rolled-back live behavioural matrix; the full 0025 verification script
  end-to-end (core checks passed — §8d); the 20-row live behavioural matrix;
  the 0025 rolled-back live test; outstanding structural sections listed in
  §5 (until step 1 above is run).
- **PENDING APPLICATION:** none for 0001–0026 (0025 applied — §8d; 0026 applied — §8f); **0027_next_proposal_evidence.sql is PENDING USER APPLICATION (§8g)** and **0028_next_incidents.sql is PENDING USER APPLICATION (§8h)** — neither applied, neither executed, no live verification claimed. **0030_next_workforce_cloud.sql is APPLIED (owner, 2026-12-20, "Success. No rows returned."; see the §1.1 row) — DO NOT RERUN.**
- **UNKNOWN:** owner execution of `verify_provider_workflow_privileges.sql` and
  the 0012 diagnostic; pre-0024 data/policy baselines (never captured).

---

## 8. Pre-application security review of migration 0025 (static only — 0025 still PENDING APPLICATION)

Reviewed without executing anything: `supabase/migrations/0025_next_post_comments_update_columns.sql`,
`supabase/verification/0025_post_comment_update_columns_verification.sql`,
`docs/0025-APPLY-INSTRUCTIONS.md`, and `editPostComment()` in `src/cloud.js`.

**Assessment (all static):**
- Effective privileges: revoking table-level UPDATE from `authenticated` and granting
  `UPDATE (body, updated_at)` yields exactly the intended effective privileges —
  table-level UPDATE gone, column UPDATE only on body/updated_at. **PASS** after adding
  the defensive `revoke update … from public;` (PUBLIC holds no table grants by default;
  the revoke guarantees it stays that way). Role-inheritance leaks are now covered by
  verification §9b (`pg_auth_members`).
- anon: no grants from 0024; 0025 revokes defensively; effective UPDATE false on table and
  every column (verification §9d). **PASS**
- service_role / postgres: untouched by 0025 (revokes name only authenticated/anon/PUBLIC);
  verification §9e asserts service_role still has UPDATE and postgres is still superuser.
  **PASS**
- RLS: 0025 changes no policies; `"Authors edit own recent comments"` (author + 15-minute
  window, `with check author_id = auth.uid()`) remains intact (verification §6). RLS blocks
  foreign rows; the column grant blocks identity/post/author/created_at writes even on own
  rows — defence in depth. **PASS**
- Frontend payload: `editPostComment()` sends `.update({ body, updated_at })` only, filtered
  by `id` + `author_id`; no UI call site yet (export only), so payload discipline is
  enforced at the API layer. **PASS**
- Transaction safety / repeatability / scope: single begin/commit; revoke/grant/alter
  enable+force are idempotent (a re-run is a no-op, though instructed to run once); no data,
  no other table, no policy, no bucket changes. **PASS**
- Verification SQL: extended with §9a–9e so it tests **effective** privileges
  (`has_column_privilege` per column, PUBLIC, inheritance, anon, service_role/postgres),
  not merely direct grants; still SELECT-only (integration-QA asserted). **PASS**

**Corrections implemented in this review (no application files changed):**
- 0025 migration: added `revoke update on public.next_post_comments from public;`
- 0025 verification SQL: added effective-privilege sections 9a–9e
- docs/0025-APPLY-INSTRUCTIONS.md: added step 4b effective-privilege review notes
- qa/integration-qa.py: 6 new REVIEW0025 checks (240/240 PASS)

**Status unchanged:** 0025 remains **PENDING APPLICATION — not applied, not executed, no
live behavioural test claimed**. Incomplete/unknown items from §3–§5 above are NOT
relabeled as verified.

### 8b. Final corrections to 0025 verification (owner review round 2) — still PENDING APPLICATION
Per the owner's review, corrected without executing anything:
- **PUBLIC**: `has_column_privilege('PUBLIC', …)` calls removed; PUBLIC is now
  inspected as the ACL grantee **OID 0** via `aclexplode(pg_class.relacl)` and
  `aclexplode(pg_attribute.attacl)` on `next_post_comments` (table-level and
  every column), plus "PUBLIC has no ACL entries at all" assertions.
- **Inheritance**: `pg_auth_members` check is now a **recursive** CTE over
  `authenticated`/`anon` (nested memberships included) with an
  `inheritance_leak_count` assertion (table-level UPDATE or identity-column
  UPDATE held by any ancestor) expected 0.
- **Column-level grants**: the migration now explicitly
  `revoke update (id, post_id, author_id, body, created_at, updated_at) … from
  authenticated, anon, public` (table-level REVOKE does not cascade to
  column ACL entries), then grants `update (body, updated_at)` to
  `authenticated` only — guaranteeing no pre-existing excessive column
  UPDATE survives.
- **Assertion-style**: every verification query returns named booleans/counts
  with the expected value stated (`-- expect: …`); `has_column_privilege`
  kept for authenticated (body/updated_at true; id/post_id/author_id/
  created_at false) and anon (all false); service_role/postgres unaffected
  checks kept; verification remains SELECT-only (QA-asserted).
- Status unchanged: **0025 PENDING APPLICATION — not applied, not executed, no
  live/behavioural verification claimed.** Integration QA 247/247 PASS.

### 8c. Final three corrections to 0025 (owner review round 3) — still PENDING APPLICATION
Corrected without executing anything; migration 0025 executable statements unchanged (comment-only alignment):
- **§4 inheritance check is now per root role.** The recursive `pg_auth_members` CTE is seeded with `authenticated`/`anon` themselves and tracks `root_role`; it asserts `auth_inherited_leak_count = 0` (table-level or identity-column UPDATE inherited by authenticated), `anon_inherited_leak_count = 0` (table-level or ANY-column UPDATE — incl. body/updated_at — inherited by anon), `inheritance_leak_count = 0` (total) and `inherited_table_level_update_count = 0`. §5 `has_column_privilege` checks remain the authoritative effective results. Honest distinction kept: 0025 removes direct grants only; ancestor-role grants are DETECTED, not removed.
- **PUBLIC assertions narrowed to UPDATE only.** `public_no_acl_entries_at_all` / `public_no_column_acl_entries` removed (0025 revokes only UPDATE from PUBLIC; unrelated SELECT/INSERT/DELETE ACL entries must not fail verification). PUBLIC is still inspected as grantee OID 0 via `aclexplode(coalesce(relacl, acldefault('r', relowner)))` / `aclexplode(att.attacl)`; only table-level and column-level UPDATE are asserted (0).
- **Live behavioural test made transaction-safe.** Each expected 42501 denial (id, post_id, author_id, created_at) now runs inside its own `SAVEPOINT` / `ROLLBACK TO SAVEPOINT` so the transaction survives each error; body/updated_at success (UPDATE 1) and the >15-minute RLS denial (UPDATE 0) are demonstrated independently; the script ends with a full `ROLLBACK` (`docs/0025-APPLY-INSTRUCTIONS.md` step 5).
- Status unchanged: **0025 PENDING APPLICATION — not applied, not executed, no live/behavioural verification claimed.** New sha256 (16): migration `844933784e039ad3`, verification `6d24ab6f3999af89`, instructions `7abc1cb90fdfdf76` (full hashes reported in chat). Integration QA re-run after these corrections: see chat report (FINAL2-0025 checks added).

### 8d. Migration 0025 — owner execution evidence (2026-12-14): APPLIED — CORE PERMISSION VERIFICATION PASSED
The owner executed migration 0025 **once** in the SQL Editor of the dedicated
project `uvzreyitzqmncfqdkzwy`; Supabase returned **"Success. No rows returned"**.
A subsequent read-only verification returned, per the owner:

- RLS enabled and forced = **true**
- `authenticated` UPDATE `body` = **true**; `updated_at` = **true**
- `authenticated` UPDATE `id` / `post_id` / `author_id` / `created_at` = **false** (all four)
- `anon` UPDATE (table) = **false**
- no direct table-level UPDATE = **true**
- original UPDATE policy (`"Authors edit own recent comments"`, 15-minute author-only) intact = **true**

**Passed vs untested:** PASSED = the checks listed above (core permission
verification). NOT RUN / untested = the full
`0025_post_comment_update_columns_verification.sql` §1–§10 as one end-to-end
execution (sections not individually reported: PUBLIC ACL §3, recursive
inheritance §4, SELECT/INSERT/DELETE §8, service_role/postgres §9, WELLCOME
guard §10) and the rolled-back live behavioural savepoint test in
`docs/0025-APPLY-INSTRUCTIONS.md` step 5. **No live behavioural test is claimed
as passed.**

The packaged migration file is unchanged (sha256
`844933784e039ad311dd32f819c132eb6706135f41c749fd603a3939780156a5`); its header
comment still carries the pre-application "PENDING USER APPLICATION" wording
and the file must **not** be edited or rerun. 0024 remains applied once and is
never rerun; pre-0024 baselines remain UNKNOWN. This §8d supersedes the "PENDING
APPLICATION" status notes in §1.1, §3, §6, §7, §8, §8b and §8c.

### 8e. v14.37.0 — public project tracking (roadmap item implemented; 0026 PENDING APPLICATION)
Feature implemented on the corrected v14.36.0 baseline: new page module
`src/project-tracking.js` + nav item "Public projects" + `app.js` wiring +
additive `src/cloud.js` methods (`listProjects`, `getProject`, `createProject`,
`updateProject`, `setProjectStatus`, `addProjectUpdate`, `listProjectUpdates`,
`deleteProject`, `subscribeProjectChanges`) + new forward-only migration
**`0026_next_public_projects.sql`** (`next_public_projects` +
append-only `next_project_updates`, RLS enabled+forced, admin-only status via
`is_next_admin()`, owner UPDATE pins `status`, no UPDATE grant on updates,
no anon grants, guarded realtime, security-definer status-change trigger) +
read-only `0026_public_projects_verification.sql` + `docs/0026-APPLY-INSTRUCTIONS.md`.
Status: **0026 PENDING APPLICATION — not applied, not executed, no live
verification claimed.** 0025 remains APPLIED (§8d); 0024 applied once; 0001–0025
untouched; `src/backend-config.js` byte-identical. QA: integration 266/266
PASS; 11/11 smoke suites PASS (incl. new `project-tracking-smoke.js` 20/20).

### 8f. Migration 0026 — owner execution evidence (2026-12-15): APPLIED — SECURITY VERIFICATION PASSED
The owner executed migration 0026 **once** in the SQL Editor of the dedicated
project `uvzreyitzqmncfqdkzwy`; Supabase returned **"Success. No rows returned"**.
Owner-confirmed read-only policy verification (all PASSED): owner UPDATE
policy restricted to own projects; owner UPDATE policy preserves the existing
status via a database comparison against the existing row; NEXT admin UPDATE
policy uses `public.is_next_admin()`; project INSERT pins initial status to
`announced`; timeline INSERT pins client submissions to `kind = 'update'`;
the timeline table has **no UPDATE policy**. One §2 assertion in the 0026
verification script was formatting-strict; it was relaxed (whitespace-
normalized semantic comparison) in v14.38.0 — the correct policy was **not**
changed. **Not claimed:** the rolled-back live behavioural matrix and any
two-account browser journey (owner-run, `docs/0026-APPLY-INSTRUCTIONS.md`).
This §8f supersedes the "PENDING APPLICATION" notes for 0026 in §1.1, §3, §7
and §8e. v14.38.0 additionally fixed the Public projects page (in-place search
filtering so the input keeps focus; signed-out/cloud-off notice now renders;
detail-open flash removed; mobile layout) — integration QA and 12/12 smoke
suites PASS. 0001–0025 untouched; `src/backend-config.js` byte-identical.

### 8g. Migration 0027 — proposal evidence attachments (v14.39.0): PENDING USER APPLICATION
0027 (`0027_next_proposal_evidence.sql`, sha256 (16) `bceb1628e68b9845`) is a new
forward-only migration packaged in v14.39.0 and **NOT applied, NOT executed**.
It creates the private bucket `next-proposal-evidence` (5 MB, JPEG/PNG/WebP,
owner-folder paths) and the table `public.next_proposal_evidence` (FK cascade to
`next_community_proposals`, `owner_id`, unique `storage_path`, media_type and
caption checks; RLS enabled **and forced**; SELECT for active users where the
parent proposal is visible — the 0022 rule; INSERT only by the proposal owner —
the 0001 report-evidence rule; DELETE owner-or-admin; **no UPDATE policy/grant**;
grants to `authenticated` only, nothing to `anon` (incidents table-level SELECT/INSERT plus COLUMN-LEVEL UPDATE on title/description/category/state/lga/community/status only — id, reference_code, created_by, created_at, updated_at, resolved_at are not updatable; updates SELECT/INSERT; links and follows SELECT/INSERT/DELETE); the UPDATE RLS policy contains no self-referencing subquery (42P17 risk avoided); guarded Realtime publication for the three non-personal tables only (`next_incident_follows` deliberately not published — 0006 precedent). It does **not** modify `next-report-evidence`, `report_evidence`
or any 0001–0026 object. Read-only verification
(`verification/0027_proposal_evidence_verification.sql`, sha256 (16) `cad796f682aedab8`,
SELECT-only with `-- expect:` annotations) plus manual apply + savepoint-safe
rolled-back live-test steps are in `docs/0027-APPLY-INSTRUCTIONS.md` (sha256
(16) `6aff0c9692e8e09a`). Target project only: `uvzreyitzqmncfqdkzwy` (`next-nigeria`);
never WELLCOME / WELLCOME HYBRID / WELLCOME TRANS; never rerun 0001–0026.
Frontend: `src/cloud.js` (`amProposalOwner`, `listProposalEvidence`,
`uploadProposalEvidence`, `deleteProposalEvidence` — private bucket, 300 s
signed URLs only, `owner_id` never selected, 42P01 mapped to an honest
"pending user application" error, upload rollback) and `src/community-voice.js`
(evidence panel with gallery + owner-only upload/remove, shared lightbox via
`window.NEXT_OPEN_MEDIA_VIEWER`, public bucket URLs rejected). v14.39.0 also
fixed a real page bug in `src/community-voice.js` `loadList()`: an early
`return` before the final `paint()` left signed-out users stuck on "Checking
your NEXT session…" (auth.js resolves the session signal before dispatching
`next-auth-changed`, so all repaint triggers were deduped) — restructured with
no early return, same fix class as the v14.38.0 projects-page fix.
**Not claimed:** applying 0027, its verification run, and any live
Supabase/browser behavioural test — all remain owner-run (§8g pending).

### 8h. Migration 0028 — community incidents (v14.40.0): PENDING USER APPLICATION
0028 (`0028_next_incidents.sql`, sha256 (16) `6e41072b1cf33aa1`) is a new forward-only
migration packaged in v14.40.0 and **NOT applied, NOT executed**. It creates four
NEW tables — `next_incidents` (reviewed incident, lifecycle
submitted → under_review → confirmed → in_progress → resolved / reopened,
`created_by`, `resolved_at`), `next_incident_reports` (non-destructive
incident↔report links, unique pair, `linked_by`), `next_incident_updates`
(genuinely append-only timeline, `kind` in update/status_change, **no UPDATE
and no DELETE policy/grant**, admin-only inserts pinned to `kind='update'`),
`next_incidents` itself has **no DELETE policy/grant** (deleting an incident
would cascade-delete its timeline, so authenticated sessions cannot erase the
audit trail), `next_incident_follows`
(mirrors `report_follows` 0006) — plus two new trigger functions
(`set_next_incident_updated_at`, security-definer
`next_record_incident_status_change` which appends `status_change` rows with the
real `auth.uid()`). RLS is enabled **and forced** on all four tables. Policies:
incidents read = active users; ALL incident writes = `public.is_next_admin()`
(insert pinned to `status='submitted'`); link read additionally requires the
linked `community_reports` row to be visible to the reader (general location /
owner / admin — the 0001 rule), so private-location reports never leak through
an incident; link write = admin only; update read = active users; update insert
= admin + `kind='update'`; follows = own rows only. Grants to `authenticated`
only (nothing to `anon`); guarded Realtime publication for all four tables.
It does **not** alter `community_reports`, `report_evidence`, `report_follows`,
`public_incident_updates` or any 0001–0027 object. Read-only verification
(`verification/0028_incidents_verification.sql`, sha256 (16) `ba02d43c81e9c6ce`,
SELECT-only with `-- expect:` annotations incl. 0001–0027 regression and a
WELLCOME guard) plus manual apply + savepoint-safe rolled-back live-test steps
(admin create/link/update/status-change trigger; citizen writes denied 42501;
timeline UPDATE denied; anon denied) are in `docs/0028-APPLY-INSTRUCTIONS.md` (sha256 (16) `2a8752b1f3b9677d`). Target project only: `uvzreyitzqmncfqdkzwy`
(`next-nigeria`); never WELLCOME / WELLCOME HYBRID / WELLCOME TRANS; never
rerun 0001–0027. Frontend: `src/incidents.js` (new Incidents page) +
`src/cloud.js` incident methods + Track-a-report "linked incident" box +
followed incidents in the notifications inbox (in-app activity only; no
push/SMS/email claimed). **Not claimed:** applying 0028, its verification run,
and any live Supabase/browser behavioural test — all remain owner-run (§8h
pending).
