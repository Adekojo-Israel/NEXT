# NEXT v16.2.7 — NEXT AI workspace declutter

**Date:** 21 December 2026  
**Baseline:** v16.2.6 submission candidate.

## NEXT AI layout improvements

- Moved recent chat history into the NEXT AI Settings drawer so the conversation is the default focus.
- Moved the optional workspace-context toggle and preview into Settings. The existing opt-in, device-local, question-only behaviour and privacy limits are unchanged.
- Kept personalisation, memory, recommendations and conversation-library management inside Settings.
- Kept Learning & Video as a separate collapsible side panel, collapsed by default to preserve chat space. Users can open it when needed.
- Kept the message composer and conversation visible outside the settings drawer.
- Updated expanded and mobile workspace layout rules to remove the former dedicated chat-history row.

## Protected boundaries

- No Supabase schema, SQL, migrations, RLS policies, auth, cloud methods, Edge Functions or backend configuration were changed.
- No SQL was executed and nothing was deployed.
- All v16.2.6 features and existing backend boundaries are retained.

