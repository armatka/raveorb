# Launch checklist (App Store)

Everything between today's development build and RaveOrb live on the App Store, in rough order. Tick items as they're done and keep this file current; link evidence (PRs, decisions) where useful.

Legend: ✅ done · ⬜ to do · ⚠️ needs a decision

## 1. Backend runs in the cloud (Supabase cutover)

The app must work without the developer's laptop.

- ✅ Supabase project in Canada Central (`raveorb-canada`), repo linked — see [decisions.md](./decisions.md)
- ✅ Database migrations applied (submissions, Edge cache, rate limits)
- ✅ `delete-account` Edge Function deployed (JWT verification on)
- ⬜ `api` Edge Function deployed with its secrets (`TICKETMASTER_API_KEY`, `ADMIN_TOKEN`)
- ⬜ Existing SQLite submissions exported to Postgres and counts verified
- ⬜ Parity check: Express vs Edge responses match for events, cities and submissions
- ⬜ App switched to the Edge Functions URL (`EXPO_PUBLIC_API_BASE_URL`)
- ⬜ CI workflow (GitHub Actions): frontend tests/typecheck/lint, backend tests, Deno function tests
- ⬜ Admin review uses a Supabase admin role instead of the shared `ADMIN_TOKEN`
- ⬜ `backend/` (Express) removed once parity is proven

## 2. Accounts, data and privacy

- ✅ Optional email-code sign-in ([accounts-and-sign-in.md](./features/accounts-and-sign-in.md))
- ✅ In-app account deletion, with optional on-device erase (an App Store requirement)
- ⬜ Private backup of journal data for signed-in users, removed on account deletion
- ⬜ Opt-in community stats (anonymous contributions allowed), off by default
- ⬜ Privacy policy written and hosted at a public URL (what's collected, why, retention, deletion, contact)
- ⬜ Terms of use / community guidelines for submitted events
- ⬜ Inventory of all data leaving the device (email, submissions, backup, stats) — feeds Apple's privacy answers in section 6

## 3. Services and licences

- ⬜ Resend: verify a sending domain (DNS records) and switch the Supabase SMTP sender to it — without it, sign-in codes only reach the Resend account owner
- ⬜ Resend: restrict the SMTP API key to that domain once verified
- ⬜ Supabase: upgrade the organization to Pro before testers rely on it (Free projects pause when idle)
- ⚠️ City search: Open-Meteo's free tier is non-commercial; confirm whether RaveOrb counts as commercial, or swap the provider (isolated in `shared/src/services/geocoding.ts`)
- ⚠️ Ticketmaster: confirm the Discovery API terms allow this use (display, attribution, linking, any monetization)
- ⬜ Attribution shown where required (Open-Meteo/GeoNames, Ticketmaster)
- ⬜ Error/crash reporting chosen and set up (dependency needs approval)

## 4. App configuration (`frontend/app.json`)

- ✅ Permission messages for photos, calendar and location
- ⚠️ Bundle ID `com.raveorb.app` — permanent once published; confirm it's the one to keep
- ⚠️ `ios.supportsTablet` is `true` — then Apple requires iPad screenshots and a good iPad layout. Set to `false` unless the iPad experience is tested
- ⬜ Final app icon (1024×1024, no transparency) and splash screen
- ⬜ Version (`1.0.0`) and build-number scheme agreed
- ⬜ Remove or hide dev-only tools (sample Nights, sample festival, Beacon test switches) in production builds
- ⬜ Hidden admin entry confirmed unreachable for normal users

## 5. Builds and testing

- ⬜ Apple Developer Program enrollment (annual fee; individual or company — company enrollment needs a D-U-N-S number)
- ⬜ App record created in App Store Connect with the bundle ID
- ⬜ EAS set up (`eas.json` with development, preview and production profiles); production build succeeds
- ⬜ Production environment values set for EAS builds (public values only — never a service-role key)
- ⬜ TestFlight internal testing on own devices
- ⬜ TestFlight external testing with friends (first external build goes through a light Apple review)
- ⬜ Manual pass of every feature doc's test checklist on a production build
- ⬜ Account deletion and backup tested end-to-end on a production build

## 6. App Store listing

- ⬜ Name, subtitle, description, keywords, category (likely Music or Entertainment)
- ⬜ Screenshots for the required iPhone sizes (and iPad, if `supportsTablet` stays on)
- ⬜ Privacy policy URL and support URL
- ⬜ App Privacy ("nutrition label") answers, matching the data inventory in section 2
- ⬜ Age rating questionnaire (nightlife and alcohol references will likely mean 17+)
- ⬜ Review notes for Apple: a test email address they can sign in with, and how to reach key features

## 7. Submit and launch

- ⬜ Submit for review; respond to any rejection notes
- ⬜ Choose release type (manual release recommended for the first version)
- ⬜ Post-launch: watch crash reports, Supabase usage and email delivery for the first week
