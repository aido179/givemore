# Give More

Give More (givemore.ie) is a social giving platform. Tagline: **Give a little. Together, give more.**

This repository is an invitation-only proof of concept for group giving. Friends, families and colleagues join a group, receive a founder-funded €1 charitable allocation, choose charities together, and see the collective impact. The platform does **not** accept donations or process payments. The administrator makes real donations outside the app and records evidence here.

## Run locally

Use Node 24 or later.

```sh
npm ci
npm run dev
```

Open the Vite URL (usually `http://localhost:5173`). `npm start` serves the production build on port 3000.

## Connect Supabase

Use a **new** Supabase project for Give More.

1. Run `supabase/schema.sql` once in the SQL editor before creating users.
2. Apply the pilot migration:

```sh
npm run db:migrate
```

3. Enable email/password auth. Set Site URL and redirect URLs for local and production origins, including `/invite/*` and `/home`.
4. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local`.
5. Create your admin account through the app, then promote it:

```sql
update public.profiles set is_admin = true where email = 'you@example.com';
```

6. In `/admin`, create a pilot group with a funding limit and voting window. Share the invite link over WhatsApp.

## Pilot journey

1. Administrator creates a group and sets the funding limit.
2. Participant opens `/invite/<token>`, registers or signs in, and joins.
3. Administrator approves the participant and allocates €1 founder funding.
4. The group fund updates. The participant chooses up to three charities.
5. Administrator closes voting, previews results, and confirms winners.
6. Administrator donates externally, then records amount and evidence.
7. Participants see impact history, can leave feedback, express non-binding interest in future contributions, and request new groups.

Language in the product describes founder-funded charitable allocations, not user balances.

## Deploy on Railway

1. Create a Railway service from this repository.
2. `railway.json` runs `npm run build` then `npm start`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` before the build.
4. Optionally set pre-deploy to `npm run db:migrate` with private `DATABASE_URL`.
5. Point `givemore.ie` at the service and use that HTTPS origin in Supabase Auth.

## Database

- `supabase/schema.sql` — profiles and auth signup trigger
- `supabase/migrations/` — product tables and RPCs (`app_migrations.applied`)

Pending migrations run with `npm run db:migrate`. Name new files `YYYYMMDDHHMMSS_description.sql`.

## Verify

```sh
npm run build
npm test
```

Tests cover the migration runner, profile name updates, fund splitting and winner selection.
