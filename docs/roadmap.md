# Roadmap

## Next steps

1. **Finish the Supabase backend cutover.** Run the new Edge/Postgres suites in CI, deploy with function secrets, export SQLite submissions, switch the frontend base URL, and verify parity before deleting `backend/`. Then replace the temporary admin bearer token with Supabase Auth + admin role claims.
2. **Accounts and private backup, with in-app account deletion.** Optional sign-in; encrypted/private backup of device data (Nights, statuses, preferences, follows, plans) so a lost phone doesn't mean a lost journal. Account deletion must be available in the app and remove the backup.
   - A Supabase Edge Function will verify the caller's JWT and use the service-role key server-side to delete only that authenticated user; My RaveOrb will expose a confirmed destructive action. The deletion flow must clear the locally remembered sign-in email as well as the account's remote backup. **In-app account deletion must ship before App Store submission.**
3. **Opt-in community stats.** Aggregate, anonymized scene stats (e.g. busiest nights, popular styles per city) built only from users who opt in; anonymous contributions allowed — see [decisions.md](./decisions.md).

## Later ideas

- **More event sources** via the provider abstraction (`shared/src/providers/`), as sources with usable APIs/terms appear (several were evaluated and rejected — see [decisions.md](./decisions.md)).
- **Push notifications** for artist alerts and event changes (both are currently in-app only, refreshed at most every six hours).
- **Crew** — shared plans and night coordination with friends.
- **Sign in with Apple** once accounts exist.
- **Consumables log** — an optional, private harm-reduction log attached to Nights.
