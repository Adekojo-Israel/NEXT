# NEXT v16.2.7 — NEXT AI layout QA

**Date:** 21 December 2026

## Changes verified in source

- Recent chat history is nested inside NEXT AI Settings.
- Workspace context toggle and preview are nested inside NEXT AI Settings.
- Learning & Video remains a separate collapsible panel and starts collapsed.
- Conversation and message composer remain outside Settings.
- Expanded/mobile grid no longer reserves a chat-history row.

## Checks

- NEXT AI layout structural regression smoke: **4/4 PASS**.
- JavaScript syntax check for `src/next-ai.js`: **PASS** (`node --check`).
- Existing integration suite: **413/413 PASS; 14 SKIPPED** because historical external baseline files are unavailable (NOT VERIFIED).

## Not verified

- Python bytecode compilation returned exit code 0; the runtime emitted a non-fatal spreadsheet warmup traceback unrelated to NEXT source.

- No live browser visual or interaction test was performed.
- No live Supabase/Edge Function test was performed.
- Migration 0027 remains pending user application; proposal evidence upload remains gated.
- Database runtime, RLS, cross-account security and concurrency remain NOT VERIFIED.
- No SQL was executed and nothing was deployed.
