# Running NEXT (incl. NEXT Learn) locally

NEXT is a static SPA — no build step, no server-side code of its own.

## Option A — VS Code Live Server (recommended)
1. Open the extracted project folder (`NEXT/`) in VS Code.
2. Install the **Live Server** extension ( ritwickdey.LiveServer ).
3. Click **"Go Live"** in the status bar, or right-click `index.html` → **"Open with Live Server"**.
4. The app opens at `http://127.0.0.1:5500/` (or the shown port). Navigate to **NEXT Learn** in the sidebar.

## Option B — any static file server
```bash
cd NEXT            # the extracted project root (contains index.html)
python3 -m http.server 5500
# then open http://127.0.0.1:5500/
```
or `npx serve .`, `php -S 127.0.0.1:5500`, etc.

## Option C — open directly
`index.html` also works from `file://` for fully offline use of the local features (dashboard, diagnostics, tutorials, planner, notes). Cloud sign-in requires serving over http(s) because Supabase auth uses browser storage/cookies scoped to an origin.

## Notes
- No environment variables, no build, no package install are required for the static app.
- Cloud features (sign-in, NEXT AI, learning_records sync) use the project in `src/backend-config.js` (`next-nigeria`, ref `uvzreyitzqmncfqdkzwy`). The file contains only the publishable anon key; never add service-role keys.
- Migrations 0001–0029 live in `supabase/migrations/` and are applied by the project owner in Supabase — **never run them from the browser workflow**; migration 0029 is PENDING USER APPLICATION.
- QA harnesses used during development are in `qa/` (Node, no dependencies) and were run with real Chromium; see `QA-REPORT-v15.1.0.md`.
