# My Nights

My Nights is a device-local journal for recording an event's date, venue, artists, friends, rating, cost, moment, notes, and photos. Nights can be created directly, prefilled from a discovered event or Beacon, edited, and reopened from timeline, calendar, stats, Orbit, artist history, or friend history.

## Artists and friends

- Artists are added one at a time with the row's `+` control or the keyboard submit action. Names are trimmed; empty values are ignored; exact duplicates are ignored case-insensitively. Each artist appears as a removable chip. A pending non-empty artist draft is committed when the Night is saved.
- Friends are structured records with a stable ID, first and last name, phone, Instagram handle, and email. The `+` control adds a bordered card that can be removed or collapsed.
- A friend card must have a first name or Instagram handle. Fully empty cards are dropped on save. Email is checked only when provided; phone is stored trimmed without format validation.
- Instagram handles are stored without a leading `@` and displayed with one in the form and detail screen.
- First-name and Instagram entry show a small inline list of distinct friends from previous Nights. Selecting a suggestion fills every field while preserving the current card ID.
- Existing Nights continue to work after migration. Legacy friend strings become `firstName` values in full; they are not split. Their generated IDs and migrated records are persisted.

## Privacy

Phone, email, and Instagram contact details stay in the device-local Nights store. They are shown only in the Night detail screen and Night create/edit form. Search, stats, Orbit, shares, Beacon payloads, friend links, and future network payloads use a display name or omit the friend. Friend identity uses the normalized Instagram handle when present, otherwise the normalized full name or first name.

## Data and implementation

- Model: `frontend/src/types/Night.ts`
- Identity, display, normalization, and validation helpers: `frontend/src/lib/nightPeople.ts`
- Form: `frontend/src/components/NightForm.tsx`
- Device storage and migration: `frontend/src/lib/nightsStorage.ts`
- Detail: `frontend/src/screens/NightDetailScreen.tsx`
- Aggregate consumers: `nightTimeline.ts`, `nightStats.ts`, `orbit.ts`, `friendHistory.ts`, `FriendLinks.tsx`, `NightCard.tsx`
- Storage key: `raveorb.nights.v1`
- Pre-friends backup: `raveorb.nights.v1.backup-pre-friends`

Before the one-time legacy-friend rewrite, the untouched raw Nights value is copied to the backup key if it does not already exist. Malformed journal data is rejected before backup or rewrite and is never overwritten.

Nights and managed photos remain device-local. No backend, Supabase, or Express API stores journal contact data.

## Deferred

“Add from lineup” is deferred. Event-based creation already prefills the discovered event's artists; a separate lineup picker can be added later without changing the stored model.

## Future

Consumables fields and a voice-dictated custom My Nights format can build on this structured Night and friend data model without changing its device-local privacy boundary.

## Testing

Run:

```text
cd frontend && npm run typecheck
cd frontend && npm run lint
cd frontend && node --test tests/*.test.cjs
```

Test migration backup/ID stability, artist deduplication, friend validation and identity, autocomplete deduplication, legacy aggregate compatibility, and the absence of phone/email/Instagram values from Orbit and Beacon/share payloads.
