import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from './schema.ts'

export type Db = NodePgDatabase<typeof schema>
export type Tx = Db | Parameters<Parameters<Db['transaction']>[0]>[0]

export const openDb = async (url: string) => {
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  return { db: drizzle(client, { schema }) as Db, close: () => client.end() }
}

/** Something the person can act on. Everything else becomes a plain 500. */
export class Problem extends Error {
  constructor(message: string, readonly status: 400 | 401 | 403 | 404 | 409 | 429 = 400, readonly code = 'problem') { super(message) }
}
export const must = <T>(v: T | null | undefined, message = 'Not found.'): T => {
  if (v === null || v === undefined) throw new Problem(message, 404, 'not_found')
  return v
}
/** Postgres error code, looking through Drizzle's wrapper. */
export const pgCode = (e: unknown): string | undefined => {
  for (let x = e as { code?: string; cause?: unknown } | undefined; x; x = x.cause as typeof x) if (typeof x.code === 'string' && /^[0-9A-Z]{5}$/.test(x.code)) return x.code
}
