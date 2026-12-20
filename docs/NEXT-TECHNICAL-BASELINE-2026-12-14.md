# NEXT — TECHNICAL BASELINE v3 (all supplied documentation + source reconciliation)
**Updated:** 2026-12-14 · **Scope:** all 42 files attached across three sessions in `/home/user/uploads/`

> **Receipt confirmation:** ✅ I have received and read completely every README and QA report supplied: exactly **one** `README.md` and exactly **one** `QA-REPORT-v14.31.3.md`. No other README (`README-v*.md`) or QA (`QA-REPORT-v14.31.0/2.md`) or RELEASE files were attached; the handoff says they exist inside the ZIP, but the ZIP itself is not attached, so their contents remain ❌ unverified. Still not attached: the ZIP archive, `.gitignore`, `README-v*.md`, `QA-REPORT-v14.31.0.md`, `QA-REPORT-v14.31.2.md`, `RELEASE-*.md`.

Legend: ✅ verified in attached source · 📄 documented-only (claimed in docs, not independently checkable) · ❌ unverified / not attached · ⚠️ inconsistency

---

## 1. ATTACHED INVENTORY — 42 files, all read

- **Frontend (9):** `index.html`, `app.js` (587,744 B), `auth.js`, `backend-config.js`, `cloud.js`, `next-ai.js`, `notifications.js`, `provider-inbox.js`, `provider-response-review.js`, `styles.css` (214,198 B).
- **Backend (24):** `index.ts` (edge function); migrations `0001`–`0021` complete (incl. duplicate prefixes `0010`×2, `0014`×2); `0012_read_only_rls_audit.sql` (diagnostics); `verify_provider_workflow_privileges.sql` (verification).
- **Docs (9):** `README.md` ✅, `BACKEND-SETUP.md` ✅, `CHANGELOG-v14.31.0/1/2/3.md` ✅, `QA-REPORT-v14.31.3.md` ✅.
- **Independent syntax re-check (mine):** `node --check` passes on all 8 src JS files **and** on the inline bootstrap script extracted from `index.html` ✅ — corroborates QA's syntax PASS.

---

## 2. README.md — FINDINGS (✅ now read; replaces handoff's second-hand description)

- States **package baseline v14.31.4** — ✅ consistent with the ZIP filename and the `index.html` footer. ⚠️ This **contradicts the handoff's claim that "the root README.md still identifies itself as NEXT v6.3"** — the README actually supplied says v14.31.4. Treat the handoff statement as stale; current README is consistent.
- "Static HTML/CSS/JS, no `package.json`, Live Server, CDN SDK, internet required" — ✅ matches attached files (no `package.json` present).
- "Main application files" list — ✅ matches the attached file set exactly (verified file-by-file).
- Backend safety rules (next-nigeria only, WELLCOME* protected, no service-role keys in browser code, never disable RLS) — ✅ all confirmed in code (`backend-config.js` has only URL + publishable key; every migration header repeats the WELLCOME warning).
- Migration guidance: history through `0021`, some already applied, **do not rerun the folder**, duplicate `0010`/`0014` prefixes, inspect live migration history — ✅ duplicates confirmed present; live state ❌ unknown.
- Cloud troubleshooting globals (`NEXT_CLOUD_SDK_ERROR`, `NEXT_CLOUD_BOOT_ERROR`, `window.supabase`, `window.NEXTCloud`, `NEXTCloud.enabled`) — ✅ all exist in `index.html`/`app.js` (`NEXTCloud?.enabled` used in 20 places in app.js + 2 in index.html). README also correctly warns: a loaded SDK does not prove auth/DB/RLS/Realtime work.
- Release/verification pointers: changelogs v14.31.0–14.31.3 ✅ attached; QA-REPORT-v14.31.3 "latest supplied QA record", static-only, live testing not run — ✅ matches the QA file itself.
- **Product direction paragraph:** Community Voice is explicitly "a roadmap item, not a claim that it is already implemented" — ✅ matches my code finding (0 proposal/vote/poll hits in all JS, no such tables, no nav item, no CSS).

---

## 3. QA-REPORT-v14.31.3.md — CLAIMS CLASSIFIED (✅ now read)

The report contains exactly 5 lines. Classification:

| # | QA claim | Status | My independent check |
|---|---|---|---|
| 1 | HTML bootstrap structure inspected: PASS | ✅ PASSED (documented) | Corroborated: I read the full bootstrap in `index.html`; structure matches description |
| 2 | SDK global verification and CDN fallback logic inspected: PASS | ✅ PASSED (documented) | Corroborated: `window.supabase?.createClient` verified per script load; jsDelivr→unpkg fallback loop present |
| 3 | JavaScript syntax checks PASS (inline bootstrap extracted and checked with Node; app/auth/cloud sources unchanged) | ✅ PASSED (documented) | Corroborated for syntax: I re-ran `node --check` on all 8 src files + extracted inline block — all OK. The "sources unchanged" part is ❌ not independently verifiable (no prior version to diff against) |
| 4 | ZIP integrity: PASS | 📄 PASSED (documented only) | ❌ cannot corroborate — the ZIP is not attached |
| 5 | Live browser/CDN/Supabase authentication and post insert: NOT RUN | ⏭️ NOT RUN (skipped) | Consistent with CHANGELOG-v14.31.1 ("live testing remain pending") and v14.31.2 ("not tested in this environment") |

**Failed tests recorded: none.**
**Never performed (no record anywhere):** two-account RLS isolation tests, realtime subscription tests, evidence upload/storage tests, provider notification/response workflow tests (0018–0021), learning-record cloud persistence tests, health/pharmacy approval flow tests, NEXT AI edge-function tests, mobile/responsive testing, duplicate-submission/retry tests, sign-out/expired-session tests, public deployment checks. In short: **everything live is untested; only static inspection exists.**

---

## 4. ARCHITECTURE MAP (verified ✅ — unchanged from v2, re-confirmed)

Static SPA (no build) → `index.html` loads `app.js` + `backend-config.js` synchronously, then inline async bootstrap: Supabase UMD SDK (jsDelivr → unpkg, accepted only if `window.supabase.createClient` appears; else `NEXT_CLOUD_SDK_ERROR`/`NEXT_CLOUD_BOOT_ERROR`) → sequential modules `auth.js → next-ai.js → cloud.js → notifications.js → provider-inbox.js → provider-response-review.js` → dispatches `next:cloud-modules-ready`. Nav = 20 `.nav-item[data-page]` buttons; footer "NEXT · Version 14.31.4"; `app.js` = state (localStorage `next-prototype-v10`) + `pageTitles`/`setPage`/`render`/`bindPageEvents`; `auth.js` → `NEXT_SUPABASE_CLIENT`, `NEXT_OPEN_AUTH`, `NEXT_REQUIRE_SIGN_IN`, `next-auth-changed`; `cloud.js` → `window.NEXTCloud` (~60 methods, export at line 917) with `currentUser`/`requireActiveCommunityUser`/`requireEcosystemAdmin` gates; realtime via `subscribeCommunityChanges` (6 community tables, publication set in 0008/0009); AI chat via edge function `next-ai`. ⚠️ Known quirk: `providerInbox`/`providerResponses` are nav items but missing from `pageTitles`/`views`, so `setPage` resets them to overview and later `render()` clobbers their content — avoid this pattern for new pages.

---

## 5. DATABASE INVENTORY (all 21 migrations read ✅ — unchanged from v2)

24 tables + 1 view, all referenced correctly by code (no orphans):
`profiles` (0001; no self-promotion; `is_next_admin()` SECURITY DEFINER) · `community_reports` (anon reads only `location_privacy='general'`; admin-only update; delete-own-if-submitted) · `report_evidence` + private bucket `next-report-evidence` · `community_feedback`, `report_moderation`, `public_incident_updates` (0003) · `report_status_history` (trigger-logged), `investigation_entries` (0004) · `report_verification_records`, `field_response_entries` (0005) · `report_follows` with `unique(report_id,user_id)` (0006 — the one-vote pattern) · `next_pharmacies`, `next_medicine_listings`, view `next_approved_pharmacy_directory` (0007) · community groups/memberships/join_requests/posts(+`background_style` via 0010_styled)/events/RSVPs/messages (0008/0009; membership insert admin-only since 0009) · `next_ai_memory`, `next_ai_preferences` (0010/0011, owner-only) · `ecosystem_records` (0013/0014, **admin-only + FORCE RLS**) · `learning_records` (0014, owner-only, FORCE RLS) · `next_user_workspace` (0015), `next_notification_state` (0016), `next_public_service_directory` (0017, **anon-readable when published**, field-limited) · `next_provider_notifications` (0018/0020/0021 — admin deliver, recipient read + column-level `update(read_at)` only) · `next_provider_referral_responses` (0019/0021 — insert-only, `unique(notification_id)`, no UPDATE/DELETE grant = immutable) · `audit_events` (admin read).
Realtime publication covers **only** the 6 community tables from 0008/0009.

---

## 6. CHANGELOG ↔ CODE RECONCILIATION (verified ✅)

| Claim | Verdict |
|---|---|
| v14.31.2: SDK before modules, CDN fallback, `NEXT_CLOUD_SDK_ERROR` | ✅ in `index.html` |
| v14.31.3: explicit UMD URLs, verify `createClient` global, fallback, bootstrap diagnostics | ✅ in `index.html` |
| v14.31.1: no Accounts redirect on publish; sign-in message; cloud-only posts; no local fallback; inline write errors | ✅ in `app.js` `communityPostForm` handler (~line 1622) |
| v14.31.0: 0021 column-level `read_at` update; responses immutable; in-app inbox only (no email/SMS/WhatsApp/push) | ✅ in `0021` + `cloud.js` (`markProviderNotificationRead` updates only `read_at`; responses insert-only) + `notifications.js` copy |

---

## 7. DISCREPANCY REGISTER (⚠️)

1. ~~Handoff: "root README identifies as v6.3"~~ → **resolved/contradicted**: supplied README says v14.31.4. ✅ consistent.
2. Version-label noise remains elsewhere: ZIP internal root folder `…v14.7.0…` ❌ (ZIP not attached); JS file-header comments say v0.8 (cloud.js), v14.20.0, v14.28.0, v14.30.0; `app.js` exported report JSON embeds `version:'11.0.0'`/`'11.7.0'`; no `CHANGELOG-v14.31.4.md` exists though the release is named 14.31.4. **Authoritative user-visible version: 14.31.4** (footer + ZIP name + README). All others are cosmetic stale metadata.
3. Duplicate migration prefixes `0010`/`0014` ✅ confirmed — the dedicated NEXT database has no public application migration-history table, so execution order must be confirmed by direct schema inspection, not a history table ❌ live state.
4. Module-page routing quirk (`providerInbox`/`providerResponses` not in `pageTitles`) ⚠️ — see §4.
5. Realtime published for only 6 community tables ⚠️ — new tables must be added to the publication in their migration.
6. Mixed residency ✅ confirmed: cloud-backed when signed in (reports, community, provider, notifications, learning diagnostics, workspace) vs `localStorage` demo/seed state in app.js (3 seed reports, 3 sample pharmacies flagged `sample:true`, 2 sample events) — demo data must stay labelled.
7. `#demoRole` preview is cosmetic only ✅ — real authorization = RLS + `is_next_admin()`.
8. QA coverage gap: only static checks documented; **zero live/RLS/realtime/workflow tests exist** (§3). Any "works in the cloud" claim is currently 📄 documented-only at best.

---

## 8. VERIFIED vs DOCUMENTED-ONLY vs UNVERIFIED (final)

- **✅ Verified in attached source:** entire frontend architecture & bootstrap; all 21 migrations; RLS/grant design; changelog claims v14.31.0–14.31.3 (all matched to code); README statements (file list, safety rules, troubleshooting globals, Community Voice = roadmap only); QA syntax/bootstrap claims (independently re-run); absence of any proposal/vote feature; dedicated next-nigeria config; no secrets in frontend.
- **📄 Documented-only:** ZIP integrity PASS; "sources unchanged"; "some migrations already applied" (README/BACKEND-SETUP); QA-REPORT-v14.31.0/2 contents ❌ not attached; RELEASE-*/README-v* contents ❌.
- **❌ Unverified (needs live testing):** which migrations are applied in next-nigeria; actual live policies/publication; sign-in/sign-up/email-confirmation; `NEXTCloud.enabled === true` in a real browser; any cloud write (report/post/vote/evidence); RLS isolation between two accounts; realtime delivery; edge function behavior; any public deployment; real user adoption.

---

## 9. COMMUNITY VOICE PLAN (Priority 1 — grounded, unchanged)

Greenfield confirmed. Stage A: migration `0022_next_community_voice.sql` (next-nigeria only, after live history check) — `next_community_proposals` (status CHECK distinct from reports: `draft, submitted, under_discussion, open_for_voting, community_priority, awaiting_response, accepted, rejected, completed, archived`), `next_proposal_votes` (PK `(proposal_id,user_id)` = DB-enforced one vote), `next_proposal_comments` (author_id stored; `is_anonymous` presentation flag per 0009 precedent), `next_proposal_status_history` (trigger, actor=`auth.uid()`, per 0004 precedent); RLS+grants mirroring community posts; guarded `alter publication supabase_realtime add table`; indexes. Stage B: `cloud.js` +~9 methods, extend export line 917. Stage C: `src/community-voice.js` module + nav item + script entry in `index.html` + `voice` in `pageTitles`/`views` in app.js (avoiding quirk #4); "community signal — not an official decision" labeling. Stage D: append-only `.proposal-*` CSS. Stage E: two-account live verification before any "works" claim. **New migration necessary: YES.**

---

## 10. RECOMMENDED SINGLE SAFEST NEXT TASK

**Write the complete draft of `supabase/migrations/0022_next_community_voice.sql` into the workspace for review — no execution, no code changes, no Supabase access.**

Rationale: Priority 0 (baseline) is now complete at the documentation level — README ✅, QA ✅, all code ✅, all migrations ✅. The only remaining unknown is live DB state, which needs your Supabase session, not code. 0022 is inert until deliberately applied, touches nothing working, reuses only patterns proven in 0001–0021, and fixes the exact schema contract that the cloud.js and UI stages will code against. In parallel (your side, when convenient, read-only): run direct read-only schema inspection in the next-nigeria SQL editor (e.g. `information_schema.tables`, `pg_policies` — there is no public application migration-history table), plus the extended `0012` audit and `verify_provider_workflow_privileges.sql` — this confirms the 0001–0021 baseline objects and that the five Community Voice tables are absent before 0022 is ever run.

---

## 11. ADDENDUM — v14.32.0 Community Voice implemented (2026-12-14)

Built in `/home/user/NEXT/` (pristine originals remain in `/home/user/uploads/`):
- `supabase/migrations/0022_next_community_voice.sql` — final: 5 tables (proposals, votes, comments, **follows**, status history) + vote-totals view; follows table was added during implementation because the follow/unfollow requirement needed it. Static checks 30/30 PASS.
- `src/cloud.js` — 15 additive Community Voice methods; original export untouched; identity columns never selected.
- `src/community-voice.js` — new page module; registered properly in `app.js` (`pageTitles` + `views`) and `index.html` (nav + script), avoiding the provider-page quirk.
- `src/styles.css` — append-only voice styles. `index.html` footer → 14.32.0. README/CHANGELOG-v14.32.0/QA-REPORT-v14.32.0 added.
- QA executed: node --check ×9 + bootstrap, render/action smoke 28/28, integration 66/66. NOT run: live Supabase (migration application, auth, two-account RLS, realtime) and real browsers — see QA-REPORT-v14.32.0.md.
- ZIP: `NEXT-v14.32.0-Community-Voice.zip`.
