# Changelog

Newest first. One entry per merged feature, built from `git log --merges --oneline`. Two features landed as direct commits to the integration branch and are marked *(direct commit)*.

## 2026-12-08 — Private Night media capture and playback

- Add in-app camera capture and managed photo storage; photos remain private to the app and use the existing 12-photo limit.
- Add voice memo recording, playback, renaming, and audio-only file import with the 10-minute recording and 50 MB import limits.
- Store relative media filenames, migrate schema 1 photo URIs to schema 2, delete managed media with entries/erasure, and clean old orphans after a validated launch read.
- Add camera/microphone usage descriptions, local privacy sentinels, media size display, and an iPhone hardware test checklist.

## 2026-12-08 — Structured My Nights entries and versioned storage

- Replace single moment/notes strings with stable-ID text lists and add private consumable cards with radio-style categories.
- Add schema-versioned Night payloads, a migration snapshot retained through the next validated app launch, and migration from managed absolute photo URIs to relative filenames.
- Add voice-note metadata to the Night model and migration defaults in schema 1 so the UI stage needs no metadata migration.
- Keep moments, notes, consumables, and media references out of Orbit share output and Beacon payloads.

## 2026-12-08 — Structured Artists and Friends in My Nights

- Add artist chips with one-at-a-time entry, case-insensitive duplicate prevention, and removal from create/edit forms.
- Add stable structured friend cards with collapse/remove controls, inline prior-friend autocomplete, validation, and private contact fields.
- Migrate legacy friend strings safely with a preserved backup, stable generated IDs, match-key-based history/stats/filters/Orbit behavior, and name-only aggregate/share payloads.

## 2026-12-04 — In-app account deletion

- Add a separate JWT-verified Supabase Edge Function that authenticates, rate-limits, and permanently deletes only the signed-in caller.
- Add a destructive My RaveOrb confirmation with a `DELETE` typing gate and default-off optional erasure of RaveOrb-owned device data and managed photos.
- Preserve local data, remembered email, and session state on failure; on success clear remembered email and local session state after optional device cleanup.

## 2026-11-27 — Optional email code sign-in

- Add optional Supabase Auth sign-in with a six-digit email OTP, persisted sessions, resend cooldown, native token-refresh lifecycle handling, and local-scoped sign-out.
- Keep sign-in graceful when Supabase is not configured by showing `Unavailable` and leaving the app usable while signed out.
- Keep all existing app data and features available while signed out; no cloud synchronization is introduced.

## 2026-11-27 — Supabase backend cutover foundation

- Add the Deno Edge API, Postgres submissions/cache/rate-limit migrations, RLS tests, and handler tests.
- Move provider, classification, deduplication, event, geocoding, and validation logic to `shared/src`.
- Add SQLite-to-Postgres export tooling and keep the Express backend as a verified compatibility path during migration.

## 2026-11-26

- **Home icon consistency** (`fix/home-icon-consistency`) — Home top icons match the panels; Orbit shortcut added to the icon bar.
- **Calendar tab** (`feature/calendar-tab`) — Calendar replaces the Venues tab; month view of saved events and Nights; Venues opens from Home.
- **Status-bar safe area** (`fix/status-bar-safe-area`) — `Screen` owns the top safe-area inset; content no longer renders under the status bar.
- **Home redesign** (`feature/home-redesign`) — centered enlarged logo hero with reduce-motion support, reusable HomePanel with a responsive six-panel grid, icon bar with profile and alert links, shared home theme tokens.
- **Festival planner** *(direct commit)* — device-local planner with clash detection, stage grid, and Beacon integration; dev sample festival.
- **Night-of mode (Beacon)** (`feature/night-of-mode`) — set times, meeting spot, share-my-plan and "I'm home" check-in, dev test switches.

## 2026-11-25

- **Smart recommendations** (`feature/smart-recommendations`) — taste profile, explainable "Picked for you" rail, For-you sort, Not interested.
- **Orbit** (`feature/orbit`) — year-in-review with shareable card; dev sample Nights.
- **Add to calendar** (`feature/add-to-calendar`) — device-calendar integration (dev builds), ESLint setup and lint fixes.

## 2026-11-24

- **Follow artists** (`feature/follow-artists`) — follows with suggestions, nearby artist alerts, Discovery "Following" filter.
- **Event changes** (`feature/event-changes`) — cancellations, postponements, and material changes detected and surfaced in-app.
- **Deduplication** (`feature/deduplication`) — cross-provider event deduplication and duplicate warnings in admin review.

## 2026-11-13

- **Submit an event + admin review** *(direct commit)* — community submissions with SQLite storage and approve-first moderation.
- **Event source abstraction** (`feature/event-source-abstraction`) — provider contract and registry; Ticketmaster pagination-total fix.
- **Saved preferences** (`feature/saved-preferences`) — cities, favourite styles, radius, and default date range.

## 2026-11-12

- **Location-aware discovery** (`feature/location-aware-discovery`) — city search with country selection via Open-Meteo, presets, and radius search.
- **Electronic discovery** (`feature/electronic-discovery`) — electronic classification and relevance layer.
- **Ticketmaster discovery** (`feature/ticketmaster-discovery`) — Ticketmaster Discovery API integration behind the backend.
