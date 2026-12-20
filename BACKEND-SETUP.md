# NEXT — Backend Setup and Safety

## Dedicated backend

Use the dedicated Supabase project named `next-nigeria` only. The browser-safe project URL and publishable key are already configured in `src/backend-config.js`. Do not ask the project owner to re-enter them unless inspection proves the file is missing or corrupted.

## Protected projects

WELLCOME, WELLCOME HYBRID and WELLCOME TRANS are separate protected production projects. Never connect this app to their Supabase backend, run NEXT migrations there, or modify their data, authentication or deployment settings.

## Local run

Open the project folder in VS Code and run `index.html` using Live Server. The Supabase browser SDK is loaded from a CDN, so internet access is required for cloud functionality.

## Migration safety

The repository includes migration history through `0021`. Previous work confirms that multiple migrations have already been applied to the NEXT project. Before applying anything, inspect the live migration history, schema and policies. Do not rerun all migrations. The directory contains duplicate numeric prefixes (`0010` and `0014`) with distinct filenames; determine the actual execution order from the database history.

Never run these migrations against a WELLCOME project. Never disable RLS to make a request succeed.

## Secrets and permissions

Never put a service-role key, database password or private API secret in frontend code. Use publishable/anon credentials in the browser. Enforce permissions with RLS and trusted server-side operations; a client-side role selector is not authorisation.

## Verification

Check SDK loading, authentication, database reads/writes, RLS and Realtime independently. A `window.NEXTCloud.enabled` value alone is not proof that every workflow is operational. See `README.md` and `QA-REPORT-v14.31.3.md`.
