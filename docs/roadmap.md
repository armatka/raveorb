# Roadmap

For what must be true before App Store release, see [launch-checklist.md](./launch-checklist.md).

## Next steps

1. **Finish the Supabase backend cutover.** Run the new Edge/Postgres suites in CI, deploy with function secrets, export SQLite submissions, switch the frontend base URL, and verify parity before deleting `backend/`. Then replace the temporary admin bearer token with Supabase Auth + admin role claims.
2. **Accounts and private backup.** Optional sign-in and encrypted/private backup of device data (Nights, statuses, preferences, follows, plans) are planned so a lost phone doesn't mean a lost journal.
   - In-app account deletion is implemented before backup ships: a JWT-verified Edge Function deletes only the authenticated caller, rate limits attempts, and clears the remembered sign-in email. Device data remains unless the user explicitly selects local erasure.
   - When cloud backup is added, the account-deletion flow must also delete that backup.
3. **Opt-in community stats.** Aggregate, anonymized scene stats (e.g. busiest nights, popular styles per city) built only from users who opt in; anonymous contributions allowed — see [decisions.md](./decisions.md).

## Later ideas

- **More event sources** via the provider abstraction (`shared/src/providers/`), as sources with usable APIs/terms appear (several were evaluated and rejected — see [decisions.md](./decisions.md)).
- **Push notifications** for artist alerts and event changes (both are currently in-app only, refreshed at most every six hours).
- **Crew** — shared plans and night coordination with friends.
- **Sign in with Apple** once accounts exist.
- **Consumables log** — an optional, private harm-reduction log attached to Nights.
