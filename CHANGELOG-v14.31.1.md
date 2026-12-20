# NEXT v14.31.1 — Community Publishing Sign-in Routing Fix

- Prevents the Share Update action from redirecting users to Accounts when the NEXT cloud backend is not configured.
- When cloud is configured but the user is signed out, displays an explicit sign-in message and opens the existing authentication flow.
- Keeps community posts cloud-only; no local fallback is used.
- Shows a clear inline error when cloud publishing is unavailable or a cloud write fails.

Validation: JavaScript syntax and ZIP integrity checked. Live Supabase and browser-account testing remain pending.
