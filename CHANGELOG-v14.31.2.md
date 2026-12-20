# NEXT v14.31.2 — Supabase SDK Loading Reliability

- Changed cloud bootstrap to load the Supabase browser SDK before auth.js and cloud.js.
- Added a fallback CDN if jsDelivr fails.
- Added an explicit SDK-load diagnostic (`NEXT_CLOUD_SDK_ERROR`) instead of silently presenting an inactive cloud connection.
- Kept the dedicated NEXT project configuration and existing RLS/authentication model unchanged.
- Community posts remain cloud-only; no local fallback was introduced.

## Verification
- Static script-order inspection: passed.
- JavaScript syntax checks: passed.
- ZIP integrity: passed.
- Browser/CDN connectivity, sign-in, SQL/RLS and live post insertion: not tested in this environment.
