# Give More

Give More (givemore.ie) is a social giving platform. Tagline: **Give a little. Together, give more.**

This repository is an invitation-only proof of concept for group giving. Friends, families and colleagues join a group, share from an admin-managed balance into the group fund, choose charities together, and see the collective impact. The platform does **not** process card payments. In the pilot, only an administrator can top up balances (typically €1). The administrator makes real donations outside the app and records evidence here.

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
3. Joining via invite is immediate (limited by the group’s participant cap) and credits a one-time €1 pilot balance. Members must allocate that €1 into the open round before voting. An administrator can remove a participant if needed.
4. After allocating, participants tap charities in a collage view (up to three). Live vote counts show on the group page.
5. Administrator closes voting, previews results, and confirms winners.
6. Administrator donates externally, then records amount and evidence.
7. Participants see impact history, can leave feedback, express non-binding interest in future contributions, and request new groups.

Each profile has `balance_cents` — the amount currently available to share. Only admins can credit or set balances in the POC. Allocating into a round debits the member’s balance. Money movement is recorded in `balance_transactions` with a **counterparty** (`admin` | `card` | `group` | `cause`) for the other party to each credit or debit.

## Deploy on Railway

Production is served at `https://givemore.ie` from this repository.

`railway.json` builds with Railpack. Each deploy runs `npm run build`, applies `supabase/migrations` with `npm run db:migrate`, then starts the Node server with `npm start`. That start command is what keeps Node in the image for the migration. `engines.node` (`>=24`) selects the Node 24 line.

1. Create a Railway service from this GitHub repository.
2. Set these service variables before the first deploy. Names match `.env.example`.
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Vite reads these while building the client, so a change needs a new deploy.
   - `DATABASE_URL`. The pre-deploy migration uses this Supabase Postgres URI. Use the session pooler string so Railway can connect over IPv4. Keep it server-side, with no `VITE_` prefix.
3. Run `supabase/schema.sql` once in the Supabase SQL editor before the first deploy. Later schema changes go in `supabase/migrations/` and run on deploy.
4. Add the custom domain `givemore.ie` on the service. Create both DNS records Railway shows: the routing record (CNAME, or ALIAS/ANAME at the apex) and the TXT ownership record. Railway routes the domain after the TXT record verifies. An apex name needs a DNS host that supports CNAME flattening, such as Cloudflare, DNSimple, Namecheap, or bunny.net. Add `www.givemore.ie` the same way if that host should serve the app.
5. In Supabase Auth, set the Site URL to `https://givemore.ie` and allow `https://givemore.ie/**` plus `http://localhost:5173/**`.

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
