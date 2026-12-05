# Development

## Prerequisites

- Node.js 22.13 or newer and npm.
- Docker, the Supabase CLI, and Deno for the Edge Function/Postgres workflow.
- Expo Go or a development build on a device, an iOS Simulator, an Android emulator, or a browser.
- Phone and dev machine on the same network when testing the local API from a physical device.

```sh
cd frontend && npm install
cd ../backend && npm install
```

## Running the Supabase backend

Copy `supabase/functions/api/.env.example` to the ignored `supabase/functions/api/.env` and fill in `TICKETMASTER_API_KEY` and the temporary `ADMIN_TOKEN`.

```sh
supabase start
supabase functions serve api --env-file supabase/functions/api/.env
```

The API is served at `http://127.0.0.1:54321/functions/v1/api/...`; health check: `GET http://127.0.0.1:54321/functions/v1/api/health`. Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` automatically inside Edge Functions.

Serve the account-deletion function separately when testing the authenticated flow:

```sh
supabase functions serve delete-account
```

It is available at `http://127.0.0.1:54321/functions/v1/delete-account` and has gateway JWT verification enabled in `supabase/config.toml`.

## Verify against the hosted Supabase project (no Docker needed)

The hosted workflow does not require `supabase start`. Link the project, apply the migrations, set secrets from the ignored function env file, and deploy:

```sh
supabase link --project-ref <project-ref>
supabase db push
supabase secrets set --env-file supabase/functions/api/.env
supabase functions deploy api
supabase functions deploy delete-account
```

Then set the frontend base URL in the ignored `frontend/.env`:

```sh
EXPO_PUBLIC_API_BASE_URL=https://<project-ref>.supabase.co/functions/v1
```

Restart Expo after changing it. The app appends the existing `/api/...` paths. Only the `supabase/functions/api/.env.example` variable names belong in Git; never commit populated function or frontend env files.

## Running the Express compatibility backend

Keep this working until production parity and data migration are verified:

```sh
cd backend
npm run dev        # tsx watch, port 3000 by default (PORT to change)
npm run build      # compile
npm start          # run compiled output
```

The legacy settings remain documented in `backend/.env.example`. Never read, paste, or commit `.env` files.

## Running the app

```sh
cd frontend
npm start          # or npm run ios / android / web
```

Set `EXPO_PUBLIC_API_BASE_URL` in `frontend/.env` to the functions base URL: `http://127.0.0.1:54321/functions/v1` locally. Use the computer's LAN address instead of `127.0.0.1` for a physical device. Existing API clients append `/api/...`; do not include that suffix. Leave it unset for the clearly labelled sample catalog.

Optional account sign-in additionally requires `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. The frontend accepts only the public anon key; never use a service-role key. When either value is absent, the app remains usable and account sign-in is shown as unavailable. **Restart Expo after changing frontend environment variables.**

## Tests, lint, and typecheck

```sh
# Backend
cd backend
npm test                      # tsx --test tests/*.test.ts
npm run build                 # also serves as the backend typecheck

# Shared + Supabase
deno test --allow-env supabase/functions/api/handler_test.ts supabase/functions/delete-account/handler_test.ts
supabase test db

# Frontend
cd frontend
npm run typecheck             # tsc --noEmit
node --test tests/*.test.cjs  # all frontend tests (or pass a single file)
npm run lint                  # expo lint (ESLint flat config)
npm run doctor                # npx expo-doctor
```

Add or update tests for every behaviour change. The frontend tests mock native storage and file APIs; they do not replace testing on devices (see the manual regression checklist ideas in the feature docs).

## Migrating existing submissions

With the legacy SQLite database available:

```sh
node scripts/export-sqlite-submissions.mjs backend/data/raveorb.db > /tmp/raveorb-submissions.sql
psql "$LOCAL_OR_PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -f /tmp/raveorb-submissions.sql
```

The export inserts only missing UUIDs, so it can be inspected and rerun safely. Apply the Supabase migrations first. Confirm counts and a few approved records through the admin function before switching frontend traffic.

## Git branch workflow

1. Create a focused feature branch from the integration branch: `git checkout -b feature/<name>`.
2. Inspect `git status` before editing; keep unrelated work intact.
3. Commit on the branch; run the relevant checks and review `git diff --check` plus the diff first.
4. Merge back with an explicit merge commit: `git checkout main && git merge --no-ff feature/<name>`.
5. Delete the branch: `git branch -d feature/<name>`.

Do not commit local `.env` files, device data (`backend/data/*.db*`), or secrets.

## Expo Go cache reset ("Cannot find native module" errors)

When Expo Go or Metro serves stale bundles — typically surfacing as `Cannot find native module '...'` — clear the Metro cache:

```sh
cd frontend
npx expo start -c
```

Then force-quit and reopen Expo Go on the device. If the error persists for a module that genuinely ships native code (e.g. `expo-calendar`), it is not a cache issue: Expo Go only bundles its built-in native modules, so the feature needs a development build (`npx expo run:ios|android` or `eas build --profile development`).

## Dev tools inside the app (development builds, `__DEV__` only)

On **My RaveOrb → Developer tools**:

- **Load / remove sample Nights** — eight fictional 2026 Nights plus a fictional Going event starting ~2 hours from now (unlocks Orbit, recommendations, and Beacon testing). Removal deletes everything whose event name starts with `[Sample]`.
- **Load / remove sample festival** — a two-day fictional festival with a prefilled, partially starred plan (planner + Beacon integration testing).
- **Night-of switches** — *Force Beacon window* and *Force after event* override Beacon's time window for testing.

See [frontend/AGENTS.md](../frontend/AGENTS.md) for Expo-specific agent/development conventions.
