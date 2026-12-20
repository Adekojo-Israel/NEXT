# NEXT v14.31.3 — Supabase SDK Initialization Fix

- Uses explicit UMD browser-build URLs for Supabase JS.
- Verifies `window.supabase.createClient` after each script load, not merely HTTP success.
- Falls back to the second CDN when the first script loads without the expected browser global.
- Emits explicit bootstrap diagnostics when the SDK or NEXT modules fail to initialize.
- Keeps cloud-only community publishing; no local-storage fallback was added.
