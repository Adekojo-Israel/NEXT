# NEXT v15.0.1 — Community Experience Release: QA Report

**Release:** v15.0.1 (built on the verified v15.0.0 freeze-fix tree)
**Deliverable ZIP:** `NEXT-v15.0.1-Community-Experience.zip` (SHA-256 in §8)
**Date:** 2026-12-14 (Africa/Lagos)
**Scope:** 10 community-experience tasks. Health and Education/learning/tutorials modules were **not modified**.

---

## 1. What changed (exact changed-file list vs the v15.0.0 ZIP)

Compared byte-for-byte (SHA-256 per file) against the extracted v15.0.0 deliverable
(`NEXT-v15.0.0-Integrated-Platform.zip`, sha256 `466685a405ef0c438258ea3302f5ed48ed08bbf3b002cf88459ff59c77c019b2`):

| File | Change |
|---|---|
| `index.html` | Incidents nav button removed (comment documents it); footer version → 15.0.1. `backend-config.js` script tag order and file untouched. |
| `src/app.js` | Tasks 1–7, 9, 10 + 3 regression fixes found during browser testing (see §4). |
| `src/cloud.js` | `onUploadProgress` callbacks added to `submitReport` (report evidence) and `uploadPostMedia` (community media). No query/policy changes. |
| `src/project-tracking.js` | Task 8 card/detail redesign. |
| `src/styles.css` | Appended v15.0.1 styles only (original content preserved as prefix — QA-verified). |
| `qa/integration-qa.py` | v15.0.1 checks added; version/anchor assertions updated to 15.0.1. |
| `qa/v15-0-1-community-smoke.js` | **New** — 46 static/sandboxed checks for the 10 tasks. |
| `qa/v15-integration-crosscheck.js` | Footer version assertion → 15.0.1. |
| `README.md` | v15.0.1 release note added. |

**Removed files: none (0).** No migration, no DB artifact, no backend-config change.

## 2. Task-by-task implementation and verification

### Task 1 — Coloured-background text posts, max 80 chars
- `COLOURED_MAX = 80` in the composer. Live counter (`#communityPostCounter`, `n / 600 characters`, `aria-live`) and a transition notice (`#communityPostStyleNotice`, `role="status"`).
- At **exactly 80** the coloured background is kept and the notice reads "0 characters left before it switches to plain text".
- At **81** the style auto-switches to `plain` with a clear notice ("…published as plain text. Your full text is kept — nothing is removed."). The textarea keeps `maxlength="600"` — **nothing is ever truncated**; the submit handler also re-checks `message.length > COLOURED_MAX` and publishes as plain. The plain swatch always remains available; selecting a colour while >80 is refused with an explanatory notice; editing back under 80 leaves the user in control.
- **Browser (matrix A, real Chromium):** 80 chars → style stays `sunset`, counter "80 / 600 characters"; 81 chars → style `plain`, notice correct, value still 81 chars. Also verified in the sandboxed smoke test (43→46 checks).

### Task 2 — Image posts: image + plain caption
- `feedCard`: coloured art block is rendered **only for text-only posts** (`bg!=="plain" && !media.length`); when media exists the image renders normally and the message renders as a plain `.feed-caption` underneath (`.feed-caption{white-space:pre-wrap}` — line breaks preserved, no coloured background). Selecting a photo in the composer forces plain mode with a notice.
- **Browser (matrix B):** seeded image post shows `img.feed-img`, zero `.community-post-art`, one `.feed-caption` containing both caption lines, computed `white-space: pre-wrap`; identical on a 390 px mobile viewport. A text-only 80-char coloured post still renders its coloured art.

### Task 3 — Join Group fix (root cause below)
- New `performGroupToggle()` checks `NEXTCloud.currentUser()` **first**: signed-in → joins/leaves directly through the cloud (no account panel); signed-out → stores `__nextPendingGroup`, opens the sign-in panel **once**, and a `next-auth-changed` replay listener completes the join on the original page after sign-in.
- Duplicate protection: memberships table PK `(group_id,user_id)` (migration 0008) + unique partial index on pending join requests (0009); a `23505` duplicate is treated as already-requested, not an error. Button disables with "Saving…" and re-renders immediately (Member ✓ / Request pending), persisted server-side (survives refresh). Errors show a toast and keep the page/input.
- **Browser (matrix C, signed out — see §6 for the signed-in limitation):** Join click → exactly one auth modal, `__nextPendingGroup` set, hash unchanged, no reload, button restored; repeat click after closing → still one modal, no loop.

### Task 4 — Event RSVP fix (root cause below)
- New `performRsvp()` — same auth-first pattern; `setCommunityRsvp` upserts on `(event_id,user_id)` (0008) so **no duplicate RSVP rows**; changing the selection is a plain upsert; empty value deletes. Saving indicator ("Saving your response…"), select disabled while saving, rollback to the previous value on error, event page stays visible, toast feedback. Signed-out → pending RSVP stored and replayed after sign-in.
- Sample events (`evt-clean-2027`, `evt-learn-2027`) keep their disclaimers ("A sample event card…", "Event details are illustrative only. NEXT has not verified organisers, venues or attendance.") — **browser-verified still present**.
- **Browser (matrix D, signed out):** RSVP change → one auth modal, selection rolled back (no false success), `__nextPendingRsvp` set, page stays on `#community`; second change handled the same way.

### Task 5 — Page/scroll persistence
- `setPage` records the outgoing page's scroll offset (`window.__nextScrollPositions`), a passive scroll listener keeps it current, `pagehide` snapshots `{hash, y}` to `sessionStorage`, and `render()` restores either the per-page offset (back/forward) or the sessionStorage snapshot (refresh) via rAF. Invalid hashes still fall back to a real page (no stale routes); no new render loop (nav storm test passes).
- **Browser (matrix E):** refresh keeps `#community` and restores scroll (~450 px); Back → `#map`, Forward → `#tracking`; invalid hash does not create a stale route.

### Task 6 — Upload progress on community media / evidence uploads
- `cloud.js`: both `submitReport` (report evidence, bucket `next-report-evidence`) and `uploadPostMedia` (bucket `next-community-media`) now pass `onUploadProgress`; percent is computed **only when the browser reports a total**, otherwise the UI says "Uploading… x/y" (honest indeterminate — no fake bar). Private-bucket permissions untouched.
- Composer/report form: immediate "Publishing…/Uploading photos…/Uploading evidence…" state, submit button disabled while in flight (no duplicate submits), success toast **only after the backend returns the saved record**, failure keeps the draft/post and offers a no-reload **Retry photo upload** button; no page reload anywhere.
- **Verified:** statically (both `onUploadProgress` hooks, duplicate-submit guards, retry path) and in-browser for the UI states; the live signed-in upload itself could not be executed (no test credentials — see §6).

### Task 7 — Comment section redesign
- `Discussion` heading + live count, clean comment cards, full-width labelled textarea (`Add a comment` label above), placeholder exactly "Share evidence, ideas or questions...", neat disabled "Post anonymously" checkbox with an honest tooltip (migration 0024 has **no** `is_anonymous` column on comments; comments always store an author — anonymity applies to posts), appropriately sized **Post Comment** button, responsive.
- Submit is async with a busy-flag dedupe, "Posting…" loading state, append + count update on success via `submitComment`, and on error the **draft is kept** (no re-render on failure). Migration 0025's column-level UPDATE restriction is untouched (`editPostComment` still updates only `body` + `updated_at` — QA-pinned).
- **Browser (matrix G, demo mode):** section opens with heading+count; textarea/label/placeholder/anon/button all present; submit → no reload, comment appended, count 0→1 in heading and stat, button re-enabled, no auth prompt.
- **Regression fix found by browser testing:** the delegated feed click handler was re-registered on every `render()`, so the comment-section toggle fired N times (even N = no visible change). It is now registered once (`window.__nextFeedDelegated`). Browser-verified: toggle opens the section reliably.

### Task 8 — Public projects presentation
- `projectCard` now has a clear hierarchy: category tag + status pill (visually distinct), title, description, progress bar **only when a real progress value exists** (otherwise an honest "No progress percentage recorded yet."), and a `<dl class="proj-meta">` grid (location, reference, updates, last updated). Detail view adds category/status/registered/last-updated/source rows and an explicit notice that responsible organisation, budget and official timelines are shown **only when a verified source supplies them**. Empty/loading/signed-out states preserved; no invented data; records and permissions untouched; citizens get no management privileges (unchanged code paths).
- **Browser (matrix H):** projects page renders without error; no invented org/budget claims; responsive.

### Task 9 — Remove Incidents from user-facing nav/entry points ONLY
- Removed the `data-page="incidents"` nav button and the `"incidents"` entry from all three role access lists. **Kept:** `incidents.js` module wiring, `pageTitles`/`views` entries, the `data-go-incident` deep-link handler (a dependency of Track-a-report's linked-incident display), the Incident **Map** page and **Track a report** page, and migration **0028** byte-identical (sha256 `6e41072b…d05a8`, QA-pinned). No DB table touched; no other reporting functionality removed.
- **Browser (matrix I):** no Incidents nav button in the shell; Map + Track-a-report nav present and functional; marker→report flow works (see task 10).

### Task 10 — Map testing/improvement
- The old "map" was a **static OSM embed iframe** (fixed Lagos bbox) — not interactive, no zoom/pan, no markers. Root cause of "map doesn't really work": it was never an interactive map.
- Replaced with an interactive **Leaflet + OpenStreetMap** map (`#nextMap`): zoom controls + keyboard + touch, drag pan, real markers **only for reports whose author chose exact-location sharing** (`privacy==="exact"` with valid lat/lon; private/approximate never plotted — no fabricated markers), marker popups with report details and an "Open report details" button that navigates to Track a report with the reference pre-filled and the lookup run, a "◎ Use my location" button (granted → centres on device location with an approximate circle, nothing saved/shared; denied/unavailable → honest message, default view kept), a `tileerror` status line (honest partial-tile-failure message), and a **static OSM fallback iframe** if the Leaflet library cannot load at all.
- **Regression fix found by browser testing:** the tracking page's incident-link lookup (`fillTrackingIncidentLink`) called a cloud function that opens the NEXT ACCOUNT panel when signed out; opening that modal re-rendered the app and wiped the tracking result. It now checks `currentUser()` first and shows a neutral sign-in note instead.
- **Browser (matrix J, real Chromium, real network):** Leaflet instantiated, OSM tiles actually loaded, zoom controls change tile z, drag pans, exactly 1 marker for the 1 synthetic exact-location report, honest status line, popup → Track-a-report with ref filled and result rendered, location granted → map centres + status text, location denied → honest fallback, library blocked (unpkg/jsdelivr aborted) → static OSM fallback shown, map still interactive after denial; map renders correctly after nav/refresh and at 390 px.

## 3. Root causes of the Join Group and RSVP bugs

- **Join Group:** the click handler gated on `state.communityCloud?.loaded` *before* checking the signed-in user, and the cloud helpers (`requestCommunityGroup` / `leaveCommunityGroup` → `requireActiveCommunityUser()`) open the NEXT ACCOUNT modal whenever no session is cached. So a signed-in user whose shared-community snapshot had not been loaded (the snapshot is reset to `null` on every `next-auth-changed`) — or any transient signed-out state — got the account panel instead of a join. Fix: check `currentUser()` first, load the hub directly when signed in, and defer to a single sign-in prompt + replay when signed out.
- **RSVP:** identical pattern — the change handler only acted when `communityCloud?.loaded` and otherwise redirected to the account panel; `setCommunityRsvp` itself re-prompted through `requireActiveCommunityUser`. Same fix (auth-first, upsert, rollback, saving indicator).

## 4. Real-browser test matrix (Chromium, required)

Binary: `/opt/playwright/browsers/chromium-1247/chrome-linux64/chrome` (`--no-sandbox --disable-dev-shm-usage`), app loaded from `file:///home/user/NEXT/index.html` against the real `src/backend-config.js` (project `next-nigeria`, ref `uvzreyitzqmncfqdkzwy`).

**Result: 71/71 checks PASS, 0 console errors, 0 page errors / unhandled rejections, main thread responsive throughout (nav storm + 12-step resize storm included).**

Matrix coverage: A load/nav (10 pages) · 80-char and 81-char composer behaviour incl. counter/notice/no-truncation · image-post rendering incl. photo-forces-plain, caption line breaks, mobile · signed-out Join (single modal, pending group, no reload, no loop) · signed-out RSVP ×2 (single modal, rollback, pending, changeable, disclaimer intact) · refresh page+scroll restore, Back/Forward, invalid hash · comment section (heading/count/textarea/placeholder/anon/button, async no-reload submit, append, count, draft rules) · projects presentation · incidents nav removed while map/tracking intact · interactive map (instantiation, tiles, zoom, pan, exact-only markers, popup→report details, location granted/denied, library-blocked fallback) · responsive 390 px (no horizontal overflow) · resize/nav storms · zero console/page errors. Full log: 71 `[PASS]` lines; results JSON at `/home/user/.cache/v151_matrix_results.json`.

**Honest limitation (§6):** no live test account credentials were available in this session, so the *signed-in* live paths (actual cloud join/RSVP/comment/upload writes to Supabase) were **not executed against the live project** and are not claimed. They are verified statically (auth-first ordering, PK/upsert dedupe, RLS-preserving calls only) and their signed-out counterparts were browser-tested as above. The agent never executed SQL or created accounts on the live project.

## 5. Static QA / syntax results (workspace tree)

- `python3 qa/integration-qa.py` → **373/373 PASS** (0 fail, 0 skip in the workspace run; baseline-dependent checks that cannot be verified report SKIPPED — NOT VERIFIED, never PASS).
- JS QA harnesses: **18/18 files PASS**, including the new `qa/v15-0-1-community-smoke.js` → **46/46 PASS** (includes a sandboxed execution of the real composer style block proving the exact 80/81 behaviour and no truncation).
- `node --check` → **30/30 files OK** (all `src/*.js` + `qa/*.js`).

## 6. What was NOT performed (no false claims)

- No signed-in live Supabase writes (join/RSVP/comment/upload) — no credentials available; nothing was executed against the live project (no SQL, no account creation, no service_role use).
- No changes to Health, Education/learning/tutorials modules.
- No new migration was needed (none created; justification: all required columns/constraints already exist in 0008/0009/0024/0025).

## 7. Fresh-ZIP-extraction verification (actually performed)

The packaged `NEXT-v15.0.1-Community-Experience.zip` was extracted to a clean directory (`/home/user/.cache/fresh151`) and verified:

- `diff -r` between the workspace `/home/user/NEXT` and the extracted tree: **identical** (the ZIP is exactly the delivered tree).
- `unzip -t`: **no errors detected**.
- Packaged QA run **from the extracted tree**: `qa/integration-qa.py` → **360/360 PASS, 13 SKIPPED (baseline unavailable — NOT VERIFIED)** (the original `uploads/` baseline is not part of the package; those checks are never counted as PASS); `qa/v15-0-1-community-smoke.js` → **46/46 PASS**; all **18/18** JS QA files PASS; `node --check` **30/30** OK.
- Pins re-verified inside the fresh extract: `src/backend-config.js` sha256 `97989ea5…46d1`; `supabase/migrations/0028_next_incidents.sql` sha256 `6e41072b…d05a8`.
- Fresh-ZIP browser check (same Chromium recipe against the extracted `index.html`): **8/8 PASS** — app loads and main thread responsive, no Incidents nav, footer 15.0.1, interactive map with loaded OSM tiles and exactly 1 marker for the 1 synthetic exact-location report, 81-char auto-switch to plain, projects page OK, 0 console/page errors. (The map was checked before visiting Community because, in signed-out cloud mode, the pre-existing `refreshCloudReports` hides local demo records — that hiding is intended v≤15.0.0 behaviour, not a map defect.)

## 8. Deliverable and SHA-256

- ZIP: `NEXT-v15.0.1-Community-Experience.zip` (complete project tree, 113 entries, `unzip -t` clean)
- **SHA-256:** recorded in the companion `SHA256SUMS-v15.0.1.txt` next to the ZIP and in the delivery message (a ZIP cannot contain its own hash; it is computed over the exact delivered bytes after zipping).

## 9. Final numbers

- ZIP: 113 entries · `unzip -t` clean · SHA-256 in `SHA256SUMS-v15.0.1.txt` / delivery message
- Fresh-extraction QA: integration 360/360 PASS + 13 SKIPPED (NOT VERIFIED) · smoke 46/46 · JS QA 18/18 · node --check 30/30 · fresh-ZIP browser 8/8 PASS, 0 errors · extracted tree byte-identical to workspace
- Workspace QA: integration **373/373 PASS** · JS QA **18/18 files** (new smoke **46/46**) · node --check **30/30**
- Real-browser matrix: **71/71 PASS** · 0 console errors · 0 page errors / unhandled rejections

## 10. Explicit confirmations

- `src/backend-config.js` is **byte-for-byte unchanged**, sha256 `97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1` (QA-pinned). Only its script-tag position in `index.html` was already correct from the v15.0.0 hotfix; the file itself was not touched.
- Migrations **0001–0029 are unchanged**: 30 migration files (0010 and 0014 each have two parts; 0012 is a read-only diagnostics script under `supabase/diagnostics/`, not a migration). 0001–0025 are byte-identical to the original uploads baseline (QA-verified); 0026/0027/0028/0029 sha256 pins unchanged (`027fbddc…05e`, `bceb1628…db94`, `6e41072b…d05a8`, `6510c84b…e070`). RLS was never disabled; no permission was weakened; no service_role key exists in the frontend.
- No page reloads are used for joins, RSVPs, comments or uploads; no fake success responses; sample/demo data keeps its disclaimers and is never presented as verified real-world data.
