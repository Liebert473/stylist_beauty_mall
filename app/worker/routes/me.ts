import { and, desc, eq, isNull } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { allow, body, forClient, isDesk, signedIn, type App } from '../app.ts'
import { loadVisits } from '../booking.ts'
import { must, Problem } from '../db.ts'
import { latestAlerts } from '../notify.ts'
import { photoRef, sendObject } from '../photos.ts'
import { alerts, clients, photos, pushSubs, staff, user, visitItems, visits } from '../schema.ts'
import { loadFollowUps } from '../clients.ts'
import { Name } from './public.ts'
import type { Alert } from '../../shared/types.ts'

export const meRoutes = new Hono<App>()

meRoutes.get('/me/home', async (c) => {
  const me = allow(c, 'client')
  const db = c.get('db')
  const [cl] = await db.select().from(clients).where(eq(clients.userId, me.id))
  if (!cl) return c.json({ next: [], past: [], followUps: [], photos: [] })
  const all = await loadVisits(db, eq(visits.clientId, cl.id), { newest: true, limit: 60 })
  const next = all.filter((v) => ['requested', 'confirmed', 'arrived', 'in_service', 'to_pay'].includes(v.status)).reverse()
  const pics = await db.select().from(photos).where(eq(photos.clientId, cl.id)).orderBy(desc(photos.createdAt)).limit(40)
  return c.json({
    next: next.map(forClient), past: all.filter((v) => v.status === 'done').map(forClient),
    followUps: (await loadFollowUps(db, eq(clients.id, cl.id))).map((f) => ({ ...f, phone: null })), photos: pics.map(photoRef),
  })
})
meRoutes.patch('/me', async (c) => {
  const me = signedIn(c)
  const b = await body(c, z.object({ name: Name.optional(), locale: z.enum(['en', 'my']).optional() }))
  if (!Object.keys(b).length) return c.json({ ok: true })
  const db = c.get('db')
  await db.update(user).set({ ...b, updatedAt: new Date() }).where(eq(user.id, me.id))
  if (me.role === 'client') await db.update(clients).set(b).where(eq(clients.userId, me.id))
  return c.json({ ok: true })
})
meRoutes.get('/alerts', async (c) => {
  const me = signedIn(c)
  const rows = await latestAlerts(c.get('db'), me.id, c.req.query('unread') === '1')
  return c.json(rows.map((a): Alert => ({ id: a.id, title: a.title, body: a.body, link: a.link, read: !!a.readAt, at: a.createdAt.toISOString() })))
})
meRoutes.post('/alerts/read', async (c) => {
  const me = signedIn(c)
  await c.get('db').update(alerts).set({ readAt: new Date() }).where(and(eq(alerts.userId, me.id), isNull(alerts.readAt)))
  return c.json({ ok: true })
})
// Only real browser push services, so this can't be used to make our server call other addresses.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/
meRoutes.post('/push', async (c) => {
  const me = signedIn(c)
  const b = await body(c, z.object({ endpoint: z.url().max(1000) }))
  const u = new URL(b.endpoint)
  if (u.protocol !== 'https:' || u.port || !PUSH_HOSTS.test(u.hostname)) throw new Problem('This browser’s notifications aren’t supported.')
  await c.get('db').insert(pushSubs).values({ endpoint: b.endpoint, userId: me.id }).onConflictDoUpdate({ target: pushSubs.endpoint, set: { userId: me.id } })
  return c.json({ ok: true })
})
meRoutes.post('/push/off', async (c) => {
  const me = signedIn(c)
  const b = await body(c, z.object({ endpoint: z.string().max(1000) }))
  await c.get('db').delete(pushSubs).where(and(eq(pushSubs.endpoint, b.endpoint), eq(pushSubs.userId, me.id)))
  return c.json({ ok: true })
})

/** Client photos stay private: their owner, the people who serve them, and front desk. */
meRoutes.get('/photo/:id', async (c) => {
  const me = signedIn(c)
  const db = c.get('db')
  const id = c.req.param('id')
  if (!z.uuid().safeParse(id).success) throw new Problem('Not found.', 404)
  const p = must((await db.select().from(photos).where(eq(photos.id, id)))[0])
  let ok = isDesk(me)
  if (me.role === 'client') ok = !!(await db.select({ id: clients.id }).from(clients).where(and(eq(clients.id, p.clientId), eq(clients.userId, me.id))))[0]
  if (me.role === 'stylist' && me.staffId)
    ok = !!(await db.select({ id: visitItems.id }).from(visitItems).innerJoin(visits, eq(visits.id, visitItems.visitId)).where(and(eq(visits.clientId, p.clientId), eq(visitItems.staffId, me.staffId))).limit(1))[0]
  if (!ok) throw new Problem('Not found.', 404)
  return sendObject(c, p.key, 'private, max-age=86400')
})
meRoutes.get('/staff-photo/:id', async (c) => {
  const id = c.req.param('id')
  if (!z.uuid().safeParse(id).success) throw new Problem('Not found.', 404)
  const s = must((await c.get('db').select().from(staff).where(eq(staff.id, id)))[0])
  return sendObject(c, must(s.photoKey), 'public, max-age=604800')
})
