# My Nights

My Nights is a device-local journal for recording an event's date, venue, artists, friends, rating, cost, favorite moments, notes, consumables, photos, and voice notes. Nights can be created directly, prefilled from a discovered event or Beacon, edited, and reopened from timeline, calendar, stats, Orbit, artist history, or friend history.

## Artists and friends

- Artists are added one at a time with the row's `+` control or the keyboard submit action. Names are trimmed; empty values are ignored; exact duplicates are ignored case-insensitively. Each artist appears as a removable chip. A pending non-empty artist draft is committed when the Night is saved.
- Friends are structured records with a stable ID, first and last name, phone, Instagram handle, and email. The `+` control adds a bordered card that can be removed or collapsed.
- A friend card must have a first name or Instagram handle. Fully empty cards are dropped on save. Email is checked only when provided; phone is stored trimmed without format validation.
- Instagram handles are stored without a leading `@` and displayed with one in the form and detail screen.
- First-name and Instagram entry show a small inline list of distinct friends from previous Nights. Selecting a suggestion fills every field while preserving the current card ID.
- Existing Nights continue to work after migration. Legacy friend strings become `firstName` values in full; they are not split. Their generated IDs and migrated records are persisted.

## Moments, notes, and consumables

- Favorite moments and notes are separate `{ id, text }` entries. Add/remove controls keep entry identity stable while editing; blank entries are dropped on save.
- Consumables are private journal cards with one category (`food`, `alcohol`, `cigarettes`, `drugs`, or `other`), optional item, amount, free-text time, and notes. A category-only card is valid; a blank draft without a category is omitted. Amount and time are not interpreted or aggregated.
- These fields are displayed in Night details and searchable locally where appropriate. Consumable data is not counted in Orbit or community statistics.

## Privacy

Phone, email, and Instagram contact details stay in the device-local Nights store. They are shown only in the Night detail screen and Night create/edit form. Moments, notes, consumables, and media references are also strictly local; they are never uploaded or included in Orbit share output, Beacon payloads, community stats, analytics, or network calls. Search remains local. Friend identity uses the normalized Instagram handle when present, otherwise the normalized full name or first name.

## Photos and voice notes

- The form's **Photos & Voice** area can add photos from the library or launch the in-app camera. Camera capture uses `expo-image-picker`'s `launchCameraAsync` with EXIF disabled and image quality `0.8`; the existing 12-photo limit applies. Photos stay in app storage and are not saved to the device photo library.
- Voice memos use `expo-audio` (not deprecated `expo-av`): AAC in `.m4a`, mono, 44.1 kHz, 96 kbps. A live timer warns at 9:30 and recording stops at 10:00. Audio interruption or app backgrounding finalizes and keeps the recording; background recording itself is disabled. Playback is foreground-only, and starting a recording pauses voice-note playback.
- **Attach audio file** uses `expo-document-picker` with audio-only MIME filtering. Imported files are limited to 50 MB; there is no duration cap. The picker was not previously a dependency and is now installed.
- Voice notes can be played, renamed, and removed in the form; Night details provide playback, title/date-time, duration, and the total managed media size for that Night.
- Photos and voice notes are copied into app-managed `night-photos/` and `night-audio/` directories. Only safe relative filenames are stored; `nightMediaStorage.ts` resolves them to local URIs. Temporary camera, picker, and recorder URIs are never written to the journal.
- Removing a media entry or Night deletes its managed file. Optional device-data erasure deletes both managed media directories.
- At launch, orphan cleanup runs only after a successful validated journal read. It removes unreferenced files older than 24 hours, leaves younger files alone, and skips cleanup while any Night form is open or has staged media. Removed filenames are logged locally; this is not analytics.

### Permissions and platform setup

- Camera permission is requested only when **Take photo** is tapped. Microphone permission is requested only when **Record voice memo** is tapped. A denied permission produces an explanation and a Settings link. The image-library picker uses the system picker; there is no library-save feature or library-write permission.
- `app.json` configures the image-picker camera/photo usage descriptions and the expo-audio microphone description. Background recording and playback capabilities are disabled. Rebuild the native app after changing these config plugins.
- `expo-document-picker` adds no microphone, camera, or photo-library permission.
- Expo SDK 58's `expo-file-system` media APIs are native-only, so managed photo/audio capture and playback are available in the iOS/Android apps, not the browser build. Existing schema 1 browser data containing absolute photo URIs cannot be copied into native managed storage in the browser; migration preserves its backup and surfaces the failed migration rather than writing another absolute URI.

### Physical iPhone checklist

The simulator cannot verify microphone/camera hardware, actual audio routing/quality, permission prompts and Settings recovery, phone-call/audio interruptions, Bluetooth/headphone behavior, or background/lock-screen transitions. Verify on a physical iPhone:

1. Take a photo, cancel camera capture, hit the 12-photo limit, and confirm the photo is visible only in RaveOrb rather than Photos.
2. Deny camera and microphone access, confirm each feature explains the denial, then enable it from its Settings link and retry.
3. Record, watch the timer, stop manually, play/pause, rename, and remove. Confirm the warning appears at 9:30 and automatic stop/save at 10:00 (shorten the test cap only in a local test build if needed).
4. Start playback, begin recording, and confirm playback stops. Confirm only one recording can run at a time.
5. Receive a phone call or cause an audio interruption, and background the app during recording; confirm the partial memo is saved and playable after returning.
6. Import audio below, at, and above 50 MB; confirm non-audio files are unavailable and oversized imports show a clear error.
7. Cancel a form with newly staged photos/audio, relaunch after 24 hours in a test build, and confirm only unreferenced old files are removed. Delete a Night and erase device data; confirm its managed media is removed.

Journal entries and media can include sensitive personal information and other people. They are not uploaded or included in Orbit, Beacon/share payloads, community stats, analytics, or any network call. Keep app-store descriptions and permission text neutral and explain that these are private, on-device journal features. Review applicable App Store policies for user-entered drug-related journal content before release.

## Data and implementation

- Model: `frontend/src/types/Night.ts`
- Identity, display, normalization, and validation helpers: `frontend/src/lib/nightPeople.ts`
- Text-list and consumable normalization: `frontend/src/lib/nightEntries.ts`
- Form: `frontend/src/components/NightForm.tsx`
- Reusable text entry list: `frontend/src/components/MultiTextEntryList.tsx`
- Consumable cards and category chips: `frontend/src/components/ConsumableCard.tsx`, `frontend/src/components/CategoryChips.tsx`
- Device storage and versioned migration: `frontend/src/lib/nightsStorage.ts`
- Managed media copying, filename resolution, size reporting, and launch orphan cleanup: `frontend/src/lib/nightMediaStorage.ts`
- Audio session coordination: `frontend/src/lib/nightAudioSession.ts`
- Media UI and audio controls: `frontend/src/components/MediaSection.tsx`, `VoiceRecorder.tsx`, `VoiceNotePlayer.tsx`
- Detail: `frontend/src/screens/NightDetailScreen.tsx`
- Aggregate consumers: `nightTimeline.ts`, `nightStats.ts`, `orbit.ts`, `friendHistory.ts`, `FriendLinks.tsx`, `NightCard.tsx`
- Storage key: `raveorb.nights.v1`
- Current schema version: `2`; unversioned legacy arrays are version `0`; schema 1 migrates any absolute photo references to managed relative filenames.
- Migration backups: `raveorb.nights.v1.backup-pre-migration` and the legacy `raveorb.nights.v1.backup-pre-friends`.

Before a migration rewrite, the untouched serialized payload is saved as `{ fromSchemaVersion, createdAt, raw }` unless a newer backup already exists. Both backup keys are removed only after a successful validated read on the next app launch. Malformed or unsupported journal data is rejected before rewrite and is never overwritten.

Photos and voice notes are copied to app-managed document storage and the journal stores relative filenames; UI surfaces resolve filenames to local URIs. Schema 1 absolute photo URIs migrate to filenames before schema 2 is written. Nights, media filenames, titles, and media bytes remain device-local; no backend, Supabase, or Express API stores them.

## Deferred

“Add from lineup” is deferred. Event-based creation already prefills the discovered event's artists; a separate lineup picker can be added later without changing the stored model.

## Future

Autocomplete remains deferred.

## Testing

Run:

```text
cd frontend && npm run typecheck
cd frontend && npm run lint
cd frontend && node --test tests/*.test.cjs
```

Test schema 0/1 migrations and backup retention, photo-reference migration/resolution, media copying/deletion/orphan rules, device erasure, voice-note round trips, stable entry IDs, text-list normalization, category-only consumables, artist deduplication, friend validation and identity, legacy aggregate compatibility, and the absence of private text, consumables, media filenames/titles/URIs, and contact values from Orbit and Beacon/share payloads.
