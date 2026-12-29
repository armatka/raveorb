# Architecture

RaveOrb is an Expo (React Native) app with a Supabase Edge Function API. The phone owns all personal data; the API talks to event providers, normalizes and classifies their data, and stores community event submissions. The prior Express backend remains during cutover verification.

```text
┌────────────────────────────── Phone ──────────────────────────────┐
│ Expo Router app (frontend/src)                                    │
│  screens ── lib (logic + AsyncStorage stores) ── services (API)   │
└───────────────────────────────┬───────────────────────────────────┘
                                │ HTTP (EXPO_PUBLIC_API_BASE_URL)
┌───────────────────────────────▼───────────────────────────────────┐
│ Supabase Edge Function (supabase/functions/api)                   │
│  handler ── shared providers/services (shared/src)                │
│  providers: ticketmaster ─► Ticketmaster Discovery API v2         │
│             submitted    ─► Postgres/RLS                          │
│  city search ─► Open-Meteo Geocoding API                          │
└──────────────────────────────────────────────────────────────────┘

┌──────────────── Authenticated account deletion ────────────────┐
│ Supabase Edge Function (supabase/functions/delete-account)      │
│  JWT verification ─► Auth user lookup ─► rate limit ─► delete   │
│  service-role key remains server-side                           │
└───────────────────────────────────────────────────────────────────┘
```

## Frontend (Expo Router app, `frontend/src`)

- **`app/`** — routes only. Expo Router maps every file to a screen; `_layout.tsx` is a `Stack` inside `SafeAreaProvider`, `(tabs)/_layout.tsx` defines the five tabs (Home, My Nights, Events, Calendar, Stats). Route files render screens; no logic lives here. Navigation hooks are imported from `expo-router` only (lint-enforced).
- **`screens/`** — screen implementations (`HomeScreen`, `CalendarScreen`, `BeaconScreen`, `FestivalPlannerScreen`, `AdminReviewScreen`, …).
- **`components/`** — shared UI. `Screen` owns the top safe-area inset and keyboard avoidance; `ScreenHeader` renders in-content headers; `components/home/` holds the Home hero/panels.
- **`lib/`** — device-local logic and storage: validated AsyncStorage wrappers (`nightsStorage`, `preferencesStorage`, `eventStatusStorage`, `followedArtistsStorage`, `beaconStorage`, `festivalPlannerStorage`, `calendarLinkStorage`, `notInterestedStorage`, `orbitDismissal`), pure logic (`eventDiscovery`, `raveCalendar`, `tasteProfile`, `homeRecommendations`, `orbit`, `beacon`, `festivalPlanner`, `eventChanges`, `artistMatching`), and dev sample data (`sampleNights`, `sampleEvent`, `sampleFestival`).
- **Auth** — `lib/supabase.ts` owns the public Supabase client and session storage; `lib/auth.tsx` provides optional auth state, sign-out, and account deletion app-wide from the root layout. Native `AppState` controls token auto-refresh. Web static rendering uses inert auth storage when no `window` exists. `app/sign-in.tsx` exposes the sign-in route, implemented by `screens/SignInScreen.tsx`; `localDataDeletion.ts` allow-lists the device data that optional account-deletion erasure may remove.
- **`services/`** — backend access and device integrations: `eventsApi` (base URL + requests), `eventsRepository` (API vs. bundled mock catalog, response validation), `locationsApi`, `submissionsApi`, `artistAlertsService`, `eventChangesService`, `calendarService` (expo-calendar), `calendarBackfill`, `linkedEvents`, `orbitEvents`.
- **`data/`** — bundled development event catalog (used only when the API URL is unset); **`theme/`** — colors, spacing, tokens; **`types/`** — frontend models (`types/event.ts` is kept in sync with `shared/src/types/index.ts`).

## Backend (Supabase Edge Function)

- **`supabase/functions/api/handler.ts`** — the Fetch `Request`/`Response` implementation of all `/api` routes, retaining the existing response bodies, status codes, pagination headers, and CORS exposure. `store.ts` adapts the submission contract to PostgREST and `persistence.ts` owns the persistent Ticketmaster cache/rate-limit calls.
- **`supabase/functions/delete-account/handler.ts`** — a separate JWT-verified, POST-only function. It verifies the bearer JWT at Supabase Auth, rate-limits `delete-account:<user.id>` through the existing database function, and deletes exactly that caller with the service-role key. Fetch and environment access are injected for unit testing. The request body is ignored.
- **`shared/src/`** — runtime-neutral providers, types, event orchestration, deduplication, classification, geocoding, statistics, and submission/change validation. Both Express and Edge Functions consume this code.
- **`supabase/migrations/`** — the private `submissions`, `edge_cache`, and `submission_rate_limits` tables. RLS is enabled; only Edge Functions use the service role to bypass it.
- **`backend/`** — temporary Express compatibility deployment and its SQLite adapter. Remove it after production parity, data migration, and frontend cutover verification.

## How data flows from providers to the app

1. The app builds a search from the user's saved location/radius/date range and calls `GET /api/events` through `eventsRepository` → `eventsApi`.
2. `parseEventSearchQuery` validates every parameter; `searchEvents` fans out to all **configured** providers in parallel (`Promise.allSettled`).
3. Ticketmaster responses are normalized to `EventEntry` in `providers/ticketmaster/mapping.ts`; approved community submissions are converted in `providers/submitted/index.ts`.
4. Results are cross-provider deduplicated, run through electronic classification, filtered (`electronicOnly`, cancelled events hidden unless `includeCancelled=true`), and date-sorted when more than one provider contributed.
5. The response carries pagination in `X-Page` / `X-Total-Pages` / `X-Total-Elements` and partial provider failures in `X-Provider-Errors`.
6. The app validates every event record (`eventsRepository.isEventEntry`) before it reaches the UI. When the user saves a status, a snapshot of the event is kept on the phone so Calendar and change detection work offline.
7. Event details (`GET /api/events/:id`) route to the owning provider by ID prefix (Ticketmaster keeps raw IDs) and are enriched with duplicates from the other provider.

Without `EXPO_PUBLIC_API_BASE_URL`, the app runs in **mock mode** on the bundled sample catalog; when the URL is set, API errors are surfaced with a retry — never a silent fallback.

## What is stored on the phone vs. the backend

**Phone (AsyncStorage + app document storage) — all personal data, not synced or backed up:**

| Store | Key(s) | Contents |
| --- | --- | --- |
| Nights journal | `raveorb.nights.v1` (schema-versioned payload); `raveorb.nights.v1.backup-pre-migration`, legacy `raveorb.nights.v1.backup-pre-friends`; managed `night-photos/` and `night-audio/` dirs | Device-local Nights (event, venue, artists, structured friends, moments/notes `{id,text}` lists, consumables, voice-note metadata, rating, cost+currency). Photos and voice notes are copied to app-managed document storage and only relative filenames are persisted; `nightMediaStorage` resolves them at runtime. Backups contain the raw pre-migration serialized value and are deleted after a validated read on the next app launch. |
| Event statuses | `raveorb.event-statuses.v1` | Interested/Going/Attended per event, acknowledged + latest snapshots, refresh cursor |
| Preferences | `raveorb.preferences.v2` | Discovery location, saved locations (≤ 5), favourite styles, radius, default date range |
| Followed artists | `raveorb.followed-artists.v1` | Follows + artist-alert state and seen markers |
| Beacon details | `raveorb.night-of.v1.<eventId>` | Set times, meeting spot, manual-edit flag |
| Festival plans | `raveorb.festival-plan.v1.<eventId>` | Days, stages, sets, starred flags |
| Calendar links | `raveorb.calendar-links.v1` | RaveOrb event ID → device calendar event ID |
| Not interested | `raveorb.not-interested.v1` | Excluded event IDs |
| Orbit dismissal | `raveorb.orbit.dismissed-year.v1` | Dismissed year (legacy `raveorb.wrapped.dismissed-year.v1` migrated) |
| Dev samples | `raveorb.sample-event.v1`, `raveorb.sample-festival.v1` | Fictional dev-only event/festival |

**Supabase Auth:**

- The only stored account data on the device is the Supabase session token set. Sign-in uses a six-digit email OTP and a Resend-delivered template containing `{{ .Token }}`.
- Sign-out uses local scope. It ends the session on this installation but does not revoke other-device sessions or remove the account.
- Existing journals, preferences, statuses, follows, plans, calendar links, photos, voice notes, and other RaveOrb records remain device-local unless account deletion explicitly selects device erasure. This change does not provide cloud synchronization or backup.
- Friend contact fields, moments, notes, consumables, voice-note metadata (including filename and title), media URIs, and media bytes are local-only. Private journal content must not enter Orbit share output, Beacon payloads, community stats, analytics, or network requests. At launch, orphaned managed media is cleaned only after a validated journal read, only when older than 24 hours, and never while a Night form is active.

**Backend:**

- Supabase Postgres `submissions` table: community submissions and review/event-change state. RLS is on and no client-facing policy exposes it; the Edge Function uses the service role. Submitter email is stored but never exposed publicly.
- Supabase `edge_cache`: five-minute Ticketmaster responses. `submission_rate_limits`: atomic five-per-hour buckets. Geocoding still has a short-lived process cache; Edge results additionally benefit from HTTP caching/CDN behavior.
- The backend stores **no** journals or statuses. Supabase Auth stores optional account identities; the separate deletion function removes only the authenticated user and relies on Supabase account cascades for any future associated backup.

## Environment variables (names only — values live in `.env` files, never in docs or source)

Documented in `supabase/functions/api/.env.example`, `backend/.env.example` (compatibility only), and `frontend/.env.example`:

| Variable | Side | Purpose |
| --- | --- | --- |
| `EXPO_PUBLIC_API_BASE_URL` | frontend | Functions base URL, e.g. `http://127.0.0.1:54321/functions/v1` or the deployed `/functions/v1`. The app appends `/api/...`. Unset → mock mode. Never contains secrets. |
| `EXPO_PUBLIC_SUPABASE_URL` | frontend | Supabase project URL used by the public Auth client. |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | frontend | Supabase anon/publishable key used by Auth. It is public by design; never substitute a service-role key. |
| `TICKETMASTER_API_KEY` | function secret | Ticketmaster Discovery API credential. Read server-side at request time; never logged or sent to the client. |
| `ADMIN_TOKEN` | function secret | Temporary shared bearer token for `/api/admin`; admin review is unavailable without it. A later migration should replace it with Supabase Auth and an admin role claim. |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Edge runtime | Supplied automatically by Supabase. Never exposed to the app. |
| `PORT` / `DATABASE_PATH` | Express compatibility | Legacy-only settings for the temporary Express/SQLite deployment. |
