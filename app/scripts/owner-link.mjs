// Makes the first owner login: prints a one-time link where the owner enters their phone number and password.
//   DATABASE_URL=... node scripts/owner-link.mjs https://the-app-address
// With --sql it prints the statement instead of running it, to paste into the Neon SQL editor.
import { createHash, randomBytes } from 'node:crypto'
import pg from 'pg'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const token = randomBytes(24).toString('base64url')
const id = randomBytes(12).toString('hex')
const hash = createHash('sha256').update(token).digest('hex')
const sql = `with u as (insert into "user" (id, name, email, role) values ('${id}', 'Owner', '${id}@no-email.invalid', 'owner') returning id) insert into access_links (token_hash, user_id, kind, expires_at) select '${hash}', id, 'invite', now() + interval '7 days' from u`
if (process.argv.includes('--sql')) console.log(sql)
else {
  const db = new pg.Client(process.env.DATABASE_URL)
  await db.connect(); await db.query(sql); await db.end()
}
console.log(`${base}/access/${token}`)
