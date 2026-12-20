# NEXT Service — external messaging channel integration PROPOSAL

**STATUS: PROPOSED ONLY — NOTHING IS CONNECTED.** No WhatsApp/SMS/iMessage/voice/Linq credentials,
phone numbers, webhooks or API keys exist in this app or repo. The v16.1.0 NEXT Service centre is an
in-app, device-local inbox (LOCAL) plus the existing signed-in cloud notifications. Nothing in NEXT
sends or receives SMS/email/WhatsApp/push from this prototype, and no such delivery is ever claimed.

## What exists today (verified in source)

- `src/service-centre.js` — NEXT Service page: device-local inbox (`next-service-v1`), track-a-report
  by reference, pillar links, and an explicit "external channels NOT CONNECTED" panel.
- Workforce/Civic events flow into that inbox via `window.NEXT_SERVICE.notify(...)` (LOCAL).
- `src/notifications.js` — cloud activity feed for signed-in users (existing 0016 pattern). In-app only.
- No messaging-provider SDK, webhook endpoint, or phone number anywhere in `src/`.

## What is proposed (requires owner approval + new backend work + provider accounts)

1. **Channel adapter layer (Edge Functions, new — would need a new migration + secrets in Supabase,
   never in the frontend):**
   - **WhatsApp Business Cloud API** (Meta): inbound webhook → verify → map to a NEXT Service
     conversation; outbound template messages for status updates. Requires a Meta Business account,
     verified display phone number, and per-country template approval. Costs per conversation
     (Meta pricing) — not free beyond the limited free tier.
   - **SMS:** e.g. Africa's Talking (real Nigerian-relevant provider, paid per SMS) or Twilio.
     Requires sender-ID registration in Nigeria (NCC-regulated); do not bypass.
   - **Voice:** IVR via the same providers (Twilio/Africa's Talking), or WebRTC calls in-app.
   - **Linq:** exploratory only — no confirmed integration exists; would need Linq's own credentials
     and terms reviewed before any use.
2. **Data model (new migration, RLS-forced):** `next_service_conversations`, `next_service_messages`
   (append-only), linked to `auth.users` via channel identifier (hashed phone number — never store raw
   phone numbers in a publicly readable row), with RLS so users only see their own conversations.
   Reports submitted by message create a normal `community_reports` row (same reference system) so
   Track-a-report works identically from any channel.
3. **Privacy rules:** health data and private-location reports are never sent to messaging channels;
   only status text and references. Opt-in required; STOP/HELP handling mandatory.
4. **Cost controls:** per-project rate limits, queuing, and honest failure messages (never "message sent"
   unless the provider API confirms).

## What is deliberately NOT proposed

- No fake or simulated "WhatsApp" UI inside the app.
- No scraping/unofficial WhatsApp Web automation (violates Meta ToS).
- No purchase of contact lists or unsolicited bulk messaging.
- No credentials in the frontend or in this repository.

## Effort estimate & order

1. In-app NEXT Service centre (DONE in v16.1.0, LOCAL). 2. Cloud-synced conversations (needs the
   workforce/service migration approval). 3. WhatsApp Cloud API pilot for report submission +
   status updates (needs Meta business verification). 4. SMS via a registered Nigerian sender ID.
   5. Voice IVR for low-literacy access. Each step is separately approvable.
