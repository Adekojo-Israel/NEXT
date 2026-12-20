# QA REPORT — NEXT v14.38.0 (0026 applied + public projects page fixes)

**Scope:** static/offline QA of the v14.38.0 changes. **No SQL was executed
and no live Supabase/browser test was run by the agent** — the agent has no
live credentials and does not touch the database. Migration 0026's application
and security verification were performed by the **owner** (recorded in
inventory §8f and `docs/0026-APPLY-INSTRUCTIONS.md`); the owner-run live
behavioural matrix remains outstanding and is not claimed here.

## Results

- `node --check` on all 11 `src/*.js` files: **PASS**.
- Integration QA (`qa/integration-qa.py`): **275/275 PASS, 0 FAIL**.
- Smoke suites: **12/12 ALL PASS** — incl. `project-tracking-smoke.js` 20/20
  (data layer vs applied 0026 schema) and new `project-tracking-render-smoke.js`
  18/18 (offline page journey).
- ZIP integrity: `unzip -t` clean (sha256 in chat report).

## What was verified for v14.38.0

- 0026 APPLIED status recorded consistently (inventory §1.1/§1.2/§3/§7/§8f,
  0026 instructions doc, README) with owner evidence "Success. No rows
  returned" and the six confirmed policy points; "PENDING APPLICATION: none";
  do-not-rerun everywhere; migration files 0001–0026 byte-untouched (0026
  pinned by sha256; header keeps original wording exactly like 0025).
- The faulty §2 verification assertion was relaxed to a whitespace-normalized
  semantic comparison; the correct policy was NOT modified (QA-asserted).
- Page fixes: in-place search filtering (no DOM rewrite on input — focus
  preserved, asserted by the render smoke via innerHTML-set counting),
  loadList early-return removed so signed-out/cloud-off notices render,
  detail opens via loadDetail (no empty flash), mobile media query present.
- Render smoke drives the real module offline: boot/list, register form,
  disclaimer, in-place filter (match/no-match/count/empty), detail with
  timeline incl. system status-change entry, owner edit form only for own
  projects, admin-only status form, 42P01 pending notice with create
  disabled, signed-out notice.

## Honest outstanding items (NOT RUN / owner-run)

- Live authenticated browser journey on Public projects (register → Announced
  → detail → update → timeline → owner status-change denied → admin status
  change visible in timeline) — needs real sessions; not claimed.
- Savepoint-safe rolled-back 0026 live SQL matrix (`docs/0026-APPLY-INSTRUCTIONS.md`
  step 5) — owner-run; not claimed.
- All pre-existing outstanding live items from earlier QA reports/inventory.
