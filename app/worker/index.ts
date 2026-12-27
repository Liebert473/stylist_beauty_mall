import { DurableObject, env } from 'cloudflare:workers'
import { Client } from 'pg'
export class Board extends DurableObject { ping() { return 'pong' } }
export default {
  async fetch() {
    const c = new Client({ connectionString: env.DB.connectionString }); await c.connect()
    const r = await c.query('select 1 as one'); await c.end()
    return Response.json({ r: r.rows, b: await env.BOARD.get(env.BOARD.idFromName('x')).ping() })
  },
  async scheduled() {},
}
