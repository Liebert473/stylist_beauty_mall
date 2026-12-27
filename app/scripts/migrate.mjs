// Applies db/migrations to DATABASE_URL. Add --seed to load the starting catalogue as well.
import { readFileSync } from 'node:fs'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

const url = process.env.DATABASE_URL
if (!url) throw new Error('Set DATABASE_URL first.')
const client = new pg.Client({ connectionString: url })
await client.connect()
await migrate(drizzle(client), { migrationsFolder: new URL('../db/migrations', import.meta.url).pathname })
if (process.argv.includes('--seed')) await client.query(readFileSync(new URL('../db/seed.sql', import.meta.url), 'utf8'))
await client.end()
console.log('Database is up to date.')
