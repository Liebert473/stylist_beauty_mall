import { Hono } from 'hono'
import { ZodError } from 'zod'
import type { Me } from '../shared/types.ts'
import { allow, board, myStaffId, type App } from './app.ts'
import { makeAuth } from './auth.ts'
import { morning, sweep } from './cron.ts'
import { openDb, Problem } from './db.ts'
import { deskRoutes } from './routes/desk.ts'
import { meRoutes } from './routes/me.ts'
import { ownerRoutes } from './routes/owner.ts'
import { publicRoutes } from './routes/public.ts'
import { teamRoutes } from './routes/team.ts'
import { visitRoutes } from './routes/visits.ts'

export { Board } from './board.ts'

const app = new Hono<App>().basePath('/api')

app.onError((e, c) => {
  if (e instanceof Problem) return c.json({ error: e.message, code: e.code }, e.status)
  if (e instanceof ZodError) return c.json({ error: e.issues[0]?.message ?? 'Please check the form.', code: 'invalid' }, 400)
  console.error(JSON.stringify({ event: 'error', path: new URL(c.req.url).pathname.replace(/\/v\/[^/]+|\/access\/[^/]+/, '/…'), message: e.message, cause: e.cause instanceof Error ? e.cause.message : undefined, stack: e.stack?.slice(0, 1200) }))
  return c.json({ error: 'Something went wrong on our side. Please try again.', code: 'server' }, 500)
})
app.notFound((c) => c.json({ error: 'Not found.', code: 'not_found' }, 404))

app.use('*', async (c, next) => {
  const origin = new URL(c.req.url).origin
  // Browsers always send Origin on a cross-site POST, so another site can't act with someone's sign-in.
  const from = c.req.header('origin')
  if (from && from !== origin && (c.req.method !== 'GET' || c.req.header('upgrade'))) throw new Problem('This request came from another website.', 403, 'origin')
  const { db, close } = await openDb(c.env.DB.connectionString)
  const jobs: (() => Promise<unknown>)[] = []
  c.set('db', db); c.set('jobs', jobs); c.set('origin', origin); c.set('me', null)
  const auth = makeAuth(db, c.env.AUTH_SECRET, origin)
  c.set('auth', auth)
  try {
    if (c.req.header('cookie')?.includes('stylist.')) {
      const s = await auth.api.getSession({ headers: c.req.raw.headers })
      const u = s?.user as (Me & { phoneNumber?: string | null; phoneNumberVerified?: boolean | null; active: boolean }) | undefined
      if (u?.active) c.set('me', { id: u.id, name: u.name, phone: u.phoneNumber ?? null, role: u.role, locale: u.locale, verified: !!u.phoneNumberVerified, staffId: u.role === 'client' ? null : await myStaffId(db, u.id) })
    }
    await next()
  } finally {
    c.executionCtx.waitUntil((async () => {
      await Promise.allSettled(jobs.map((j) => j()))
      await close()
    })())
  }
  if (c.res.status !== 101 && !c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store')
})

app.get('/live', async (c) => {
  allow(c, 'stylist', 'desk', 'owner')
  return board(c.env).fetch(c.req.raw as never) as never
})
for (const r of [publicRoutes, meRoutes, visitRoutes, teamRoutes, deskRoutes, ownerRoutes]) app.route('/', r)

export default {
  fetch: app.fetch,
  async scheduled(event, env): Promise<void> {
    const { db, close } = await openDb(env.DB.connectionString)
    try {
      const origin = 'https://stylistbeautymall.com'
      const out = event.cron === '30 2 * * *' ? await morning(db, env, origin) : await sweep(db, env, origin)
      console.log(JSON.stringify({ event: 'cron', cron: event.cron, out }))
    } finally {
      await close()
    }
  },
} satisfies ExportedHandler<Env>
