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

## Implementation

- `frontend/src/lib/supabase.ts` owns the optional Supabase client. When either public environment variable is missing it exports a null client and creates no native refresh lifecycle; in development it logs one warning. When configured, it persists sessions in AsyncStorage, disables URL-session detection, uses an SSR-safe inert storage adapter during web static rendering, and starts token auto-refresh on active native apps.
- `frontend/src/lib/auth.tsx` exposes `configured`, restores the current session, listens to `onAuthStateChange`, and exposes session/user/loading/sign-out state app-wide. Without configuration it settles immediately as signed out and sign-out is a no-op.
- `frontend/src/app/sign-in.tsx` is the Expo Router route; `frontend/src/screens/SignInScreen.tsx` implements the two-step UI.
- `frontend/src/lib/lastEmailStorage.ts` stores the optional last-used email. Storage read/write failures are ignored so they never block sign-in.
- `frontend/src/screens/MyRaveOrbScreen.tsx` provides sign-in, signed-in email, and sign-out. Without configuration the account row is `Sign in` / `Unavailable` and is not pressable; opening the sign-in route shows an unavailable message with a back action.

## Sessions and local data

Supabase stores the auth session through AsyncStorage so it can survive app restarts. Sign-out uses `supabase.auth.signOut({ scope: "local" })`: this ends the session on the current installation without revoking sessions on other devices. It does not delete the Supabase account, clear the remembered sign-in email, or change any existing RaveOrb journal, preferences, saved-event, follower, Beacon, planner, calendar-link, photo, or sample data.

Only public `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` values are allowed in the app. Never place a service-role key in frontend code or frontend environment variables.

## Testing

Automated tests cover pure email/code/cooldown/error helpers, Supabase client configuration and nullable import behavior, static-render storage safety, native AppState refresh behavior, OTP calls, remembered-email storage and prefill behavior, configured and unavailable account-row rendering, settled unconfigured auth state, local sign-out scope, and navigation constraints without a network.

Manual checklist:

1. Start signed out and confirm existing features still work.
2. Request a code, verify an incorrect/expired code, then verify a valid six-digit code.
3. Confirm resend is disabled for 60 seconds and works after the countdown.
4. Kill/reopen the app and confirm the session is restored.
5. Sign out and confirm all device-local data remains.
6. Confirm numeric keyboard and one-time-code autofill on iOS and Android.
