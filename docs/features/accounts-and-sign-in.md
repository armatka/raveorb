# Accounts and sign-in

RaveOrb accounts are optional. Every discovery, journal, calendar, preference, follower, planner, and Beacon feature continues to work while signed out. Signing in does not move or delete existing device-local data, and this change does not add cloud backup or synchronization.

## Email code flow

- Entry point: the **Account** section on My RaveOrb.
- Email addresses use `supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })`.
- Supabase sends a six-digit one-time code because email OTP length is configured and confirmed as six in the Supabase dashboard.
- The email template uses `{{ .Token }}`; RaveOrb displays the code field inside the app rather than using a magic link.
- Codes are verified with `supabase.auth.verifyOtp({ email, token, type: "email" })`.
- After a successful verification, the normalized email is remembered in AsyncStorage under its own key and pre-fills a future sign-in. It is editable and is not saved when a code is merely sent or verification fails.
- Resending is disabled for 60 seconds after a successful send.
- Resend SMTP is responsible for production email delivery.
- The code field uses a numeric keyboard and platform one-time-code autofill.

Invalid or expired codes, rate limits, and network/service failures receive distinct user-facing messages.

## Account deletion

- The **Account** section on My RaveOrb shows **Delete account** only when Supabase is configured and the user is signed in.
- Confirmation explains that the RaveOrb account and sign-in are permanently deleted, together with any future cloud backup.
- Device data is kept by default. The optional **Also erase RaveOrb data on this device** checkbox is unchecked each time the dialog opens.
- The permanent-delete action remains disabled until the user types `DELETE`, after trimming surrounding whitespace. Matching is case-sensitive.
- The app invokes the separate `delete-account` Edge Function without sending a user ID or email.
- Only the JWT-authenticated caller is deleted. The function verifies the JWT with Supabase Auth, applies the database-backed five-per-hour per-user limit, and then uses the service role to delete that user.
- On successful remote deletion, the app first optionally erases RaveOrb-owned device data, then clears the remembered email, then ends the local Supabase session. A local sign-out error is ignored because the remote account is already deleted.
- On a remote deletion failure, no device data, remembered email, or local session state is changed.

Optional device erasure removes Nights and managed Night photos, current and legacy preferences, followed artists, event statuses, Not interested records, calendar-link metadata, festival plans, Beacon records, Orbit dismissal state, and developer sample records. It does not remove device-calendar events or clear unrelated AsyncStorage data.

User-facing invocation errors distinguish an expired session, rate limiting, network/relay failure, and a generic service failure. Internal Supabase or server errors are never exposed.

## Implementation

- `frontend/src/lib/supabase.ts` owns the optional Supabase client. When either public environment variable is missing it exports a null client and creates no native refresh lifecycle; in development it logs one warning. When configured, it persists sessions in AsyncStorage, disables URL-session detection, uses an SSR-safe inert storage adapter during web static rendering, and starts token auto-refresh on active native apps.
- `frontend/src/lib/auth.tsx` exposes `configured`, restores the current session, listens to `onAuthStateChange`, and exposes session/user/loading/sign-out/deletion state app-wide. Without configuration it settles immediately as signed out and sign-out is a no-op.
- `frontend/src/lib/localDataDeletion.ts` owns the complete allow-list of RaveOrb AsyncStorage keys and prefixes plus the managed Night-photo directory used by optional device erasure.
- `frontend/src/app/sign-in.tsx` is the Expo Router route; `frontend/src/screens/SignInScreen.tsx` implements the two-step UI.
- `frontend/src/lib/lastEmailStorage.ts` stores the optional last-used email. Storage read/write failures are ignored so they never block sign-in.
- `frontend/src/screens/MyRaveOrbScreen.tsx` provides sign-in, signed-in email, and sign-out. Without configuration the account row is `Sign in` / `Unavailable` and is not pressable; opening the sign-in route shows an unavailable message with a back action.
- `supabase/functions/delete-account/` is a separate privileged Edge Function with platform JWT verification enabled. It uses `fetch` only, verifies the user at `/auth/v1/user`, consumes the existing rate-limit RPC, and calls the Supabase Admin Auth delete endpoint with the service-role key.

## Sessions and local data

Supabase stores the auth session through AsyncStorage so it can survive app restarts. Sign-out uses `supabase.auth.signOut({ scope: "local" })`: this ends the session on the current installation without revoking sessions on other devices. It does not delete the Supabase account, clear the remembered sign-in email, or change any existing RaveOrb journal, preferences, saved-event, follower, Beacon, planner, calendar-link, photo, or sample data.

Only public `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` values are allowed in the app. Never place a service-role key in frontend code or frontend environment variables.

## Testing

Automated tests cover pure email/code/cooldown/error helpers, Supabase client configuration and nullable import behavior, static-render storage safety, native AppState refresh behavior, OTP calls, remembered-email storage and prefill behavior, configured and unavailable account-row rendering, settled unconfigured auth state, local sign-out scope, account-deletion error mapping, JWT caller verification, rate limiting, the `DELETE` gate, default-off erasure, cleanup ordering, failure immutability, and navigation constraints without a network.

Manual checklist:

1. Start signed out and confirm existing features still work.
2. Request a code, verify an incorrect/expired code, then verify a valid six-digit code.
3. Confirm resend is disabled for 60 seconds and works after the countdown.
4. Kill/reopen the app and confirm the session is restored.
5. Sign out and confirm all device-local data remains.
6. Open account deletion, confirm the checkbox is off, and confirm deletion stays disabled for anything other than trimmed `DELETE`.
7. Cancel deletion and verify no data or session state changed.
8. Delete an account without selecting erasure and confirm device data remains while the remembered email and local session clear.
9. Delete a test account with erasure selected and confirm RaveOrb data and managed photos are removed without affecting unrelated storage.
10. Force a function failure and confirm local data, remembered email, and session remain unchanged.
11. Confirm numeric keyboard and one-time-code autofill on iOS and Android.
