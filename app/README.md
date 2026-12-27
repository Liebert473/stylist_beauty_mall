# Stylist Beauty Mall app

Booking for clients, a day view for stylists, a board for front desk, and reports for the owner. One app, one address; what you see depends on who signs in.

## How it is built

| Part | Where |
| --- | --- |
| Screens: React, Tailwind, shadcn/ui | `web/src` |
| API: Cloudflare Worker with Hono | `worker` |
| Rules and texts used by both | `shared` |
| Database: Neon Postgres, Singapore | `db/migrations`, `db/seed.sql` |
| Photos: private Cloudflare R2 bucket `stylist-photos` | |
| Cloudflare settings | `cloudflare.config.ts` |

### Screens use shadcn/ui

Standard controls live in `web/src/components/ui`. Add more with `npx shadcn add <name>`; don't write them by hand. The salon's colours are set in `web/src/styles.css`. `web/src/lib/ui.tsx` adds labels, busy states and Burmese text on top.

Custom only where shadcn has nothing suitable: the front desk day board, the phone tab bar and photo thumbnails.

### Things worth knowing

- Times are always Yangon time.
- The database itself refuses double bookings, for stylists and for rooms.
- Every phrase shown to clients and stylists needs Burmese in `web/src/lib/my.ts`; a test fails if one is missing. Front desk and owner screens are English only.
- Prices, lengths and staff in `db/seed.sql` are samples. Change them in the app under Services and Team.

## Work on it

Needs Node and a local Postgres 16 or newer at `localhost:5433` (set `LOCAL_PG` for another address). Put `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_DB`, `AUTH_SECRET`, `VAPID_PRIVATE_KEY` and `VAPID_PUBLIC_KEY` in `.env.local`; any text will do for the last two locally.

```bash
npm ci
scripts/testdb.sh stylist   # makes the local database
npx cf dev
npx tsc --noEmit
npx vitest run              # stop `cf dev` first
```

## Publish

```bash
npx cf deploy
```

The app is at https://stylist-beauty-mall.ygn-apps.workers.dev. Its secrets are already stored on Cloudflare.

In a Claude Code cloud session, uploading changed web files fails with a 401: the session's proxy replaces the upload's one-time pass with the saved API key. Publishing from your own computer (`npx cf auth login` first) is not affected.

For a database change, run `npx drizzle-kit generate`, check the SQL, then `DATABASE_URL=… node scripts/migrate.mjs` with the owner login before publishing. The app itself uses the restricted `stylist_app` login, which can't change the structure.

To move to another address, change `ORIGIN` in `cloudflare.config.ts` and add the domain there.

`node scripts/owner-link.mjs <address>` makes a one-time link for a new owner login.
