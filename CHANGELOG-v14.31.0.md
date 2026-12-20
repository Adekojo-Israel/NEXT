# NEXT v14.31.0 — Provider Workflow Security Hardening

- Added migration `0021_next_provider_notification_column_hardening.sql`.
- Tightened provider notification updates from table-wide UPDATE to column-level UPDATE on `read_at` only.
- Preserved recipient-scoped row-level security for notification read markers.
- Explicitly revoked UPDATE and DELETE privileges on provider response records to preserve response immutability.
- Added a deployment and verification checklist for the provider referral workflow.

This release does not add email, SMS, WhatsApp, push delivery, or external provider integrations. The current delivery channel remains the in-app Supabase inbox.
