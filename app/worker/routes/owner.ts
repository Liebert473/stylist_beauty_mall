import { and, asc, desc, eq, gte, inArray, lt, ne, notInArray, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { normalPhone } from '../../shared/phone.ts'
import { ASKS, MODES, ROOM_KINDS } from '../../shared/rules.ts'
import { Settings } from '../../shared/schemas.ts'
import { addDays, at, dateOf, longDate } from '../../shared/time.ts'
import { allow, body, change, tell, type App } from '../app.ts'
import { createUser, makeAccessLink } from '../auth.ts'
import { getSettings, lockCalendar, randomToken } from '../booking.ts'
import { must, Problem, type Tx } from '../db.ts'
import { audit } from '../notify.ts'
import { readImage } from '../photos.ts'
import { results } from '../reports.ts'
import { auditLog, clients, closures, rooms, services, session, settings, staff, staffHours, staffServices, timeOff, user } from '../schema.ts'
import { DateStr, Minute, Name } from './public.ts'

export const ownerRoutes = new Hono<App>()
ownerRoutes.use('/owner/*', async (c, next) => { allow(c, 'owner'); await next() })
const id = (s: string) => z.uuid().parse(s)

ownerRoutes.get('/owner/setup', async (c) => {
  const db = c.get('db')
  const people = await db.select().from(staff).orderBy(asc(staff.sort), asc(staff.name))
  const skills = await db.select().from(staffServices)
  const hours = await db.select().from(staffHours).orderBy(asc(staffHours.weekday))
  const logins = await db.select({ id: user.id, name: user.name, phone: user.phoneNumber, role: user.role, active: user.active, ready: sql<boolean>`exists (select 1 from account a where a.user_id = "user".id)` })
    .from(user).where(ne(user.role, 'client')).orderBy(asc(user.name))
  const off = await db.select({ t: timeOff, name: staff.name }).from(timeOff).innerJoin(staff, eq(staff.id, timeOff.staffId))
    .where(and(eq(timeOff.kind, 'day_off'), ne(timeOff.status, 'declined'), gte(timeOff.startsAt, at(dateOf(Date.now()), 0)))).orderBy(asc(timeOff.startsAt)).limit(100)
  return c.json({
    settings: await getSettings(db), rooms: await db.select().from(rooms).orderBy(asc(rooms.name)),
    closures: await db.select().from(closures).where(gte(closures.day, dateOf(Date.now()))).orderBy(asc(closures.day)),
    staff: people.map((p) => ({
      id: p.id, name: p.name, nameMy: p.nameMy, title: p.title, gender: p.gender, active: p.active, userId: p.userId, photo: p.photoKey ? `/api/staff-photo/${p.id}?v=${p.photoKey.slice(-6)}` : null,
      services: skills.filter((s) => s.staffId === p.id).map((s) => s.serviceId), hours: hours.filter((h) => h.staffId === p.id).map((h) => ({ weekday: h.weekday, start: h.startMin, end: h.endMin })),
    })),
    logins, daysOff: off.map(({ t, name }) => ({ id: t.id, name, date: dateOf(t.startsAt), status: t.status, reason: t.reason })),
  })
})

ownerRoutes.put('/owner/settings', async (c) => {
  const b = await body(c, Settings)
  await change(c, async (tx) => {
    await tx.insert(settings).values({ id: 1, data: b }).onConflictDoUpdate({ target: settings.id, set: { data: b } })
    await audit(tx, c.get('me')!, 'changed the house rules')
  })
  return c.json(b)
})

const Service = z.object({
  id: z.string().max(60).optional(), categoryId: z.string().max(60), name: z.string().trim().min(2).max(80), nameMy: z.string().trim().max(120).default(''),
  minutes: z.number().int().min(5).max(720), price: z.number().int().min(0).max(100_000_000), priceFrom: z.boolean(), mode: z.enum(MODES), ask: z.enum(ASKS), askMinutes: z.number().int().min(0).max(240),
  consultMinutes: z.number().int().min(10).max(180).default(30), roomKind: z.enum(ROOM_KINDS).nullable(), femaleOnly: z.boolean(), discreet: z.boolean(), hasWait: z.boolean(),
  returnWeeks: z.number().int().min(0).max(52), addon: z.boolean(), active: z.boolean(),
})
ownerRoutes.post('/owner/services', async (c) => {
  const { id: given, ...b } = await body(c, Service)
  const sid = given ?? `${b.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'service'}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`
  await change(c, async (tx) => {
    const [old] = await tx.select().from(services).where(eq(services.id, sid))
    if (given && !old) throw new Problem('That service no longer exists.', 404)
    if (old) await tx.update(services).set(b).where(eq(services.id, sid))
    else await tx.insert(services).values({ ...b, id: sid, sort: sql`(select coalesce(max(sort), 0) + 1 from services)` as unknown as number })
    await audit(tx, c.get('me')!, old ? 'changed a service' : 'added a service', old && old.price !== b.price ? `${b.name}, price ${old.price.toLocaleString('en-US')} to ${b.price.toLocaleString('en-US')} Ks` : b.name)
  })
  return c.json({ id: sid })
})

const Staff = z.object({
  id: z.uuid().optional(), name: Name, nameMy: z.string().trim().max(80).default(''), title: z.string().trim().max(80).default(''), gender: z.enum(['female', 'male']).nullable(), active: z.boolean(),
  services: z.array(z.string().max(60)).max(200), hours: z.array(z.object({ weekday: z.number().int().min(0).max(6), start: Minute, end: Minute }).refine((h) => h.end > h.start, 'Each day must end after it starts.')).max(7),
})
ownerRoutes.post('/owner/staff', async (c) => {
  const { id: given, services: skills, hours, ...b } = await body(c, Staff)
  if (new Set(hours.map((h) => h.weekday)).size !== hours.length) throw new Problem('Each weekday can appear once.')
  const sid = await change(c, async (tx) => {
    await lockCalendar(tx)
    let sid = given
    if (sid) must((await tx.update(staff).set(b).where(eq(staff.id, sid)).returning({ id: staff.id }))[0])
    else sid = (await tx.insert(staff).values({ ...b, sort: sql`(select coalesce(max(sort), 0) + 1 from staff)` as unknown as number }).returning({ id: staff.id }))[0]!.id
    await tx.delete(staffServices).where(skills.length ? and(eq(staffServices.staffId, sid), notInArray(staffServices.serviceId, skills)) : eq(staffServices.staffId, sid))
    if (skills.length) await tx.insert(staffServices).values([...new Set(skills)].map((s) => ({ staffId: sid, serviceId: s }))).onConflictDoNothing()
    await tx.delete(staffHours).where(eq(staffHours.staffId, sid))
    if (hours.length) await tx.insert(staffHours).values(hours.map((h) => ({ staffId: sid, weekday: h.weekday, startMin: h.start, endMin: h.end })))
    await audit(tx, c.get('me')!, given ? 'changed a team member' : 'added a team member', b.name)
    return sid
  })
  return c.json({ id: sid })
})
ownerRoutes.post('/owner/staff/:id/photo', async (c) => {
  const sid = id(c.req.param('id'))
  const old = must((await c.get('db').select().from(staff).where(eq(staff.id, sid)))[0])
  const { bytes, type } = await readImage(c)
  const key = `staff/${sid}/${randomToken(9)}`
  await c.env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: type } })
  await change(c, (tx) => tx.update(staff).set({ photoKey: key }).where(eq(staff.id, sid)))
  if (old.photoKey) await c.env.PHOTOS.delete(old.photoKey)
  return c.json({ ok: true })
})

/* ---- staff logins ---- */
ownerRoutes.post('/owner/logins', async (c) => {
  const b = await body(c, z.object({ name: Name, phone: z.string().max(40), role: z.enum(['stylist', 'desk', 'owner']), staffId: z.uuid().nullable().default(null) }))
  const phone = normalPhone(b.phone)
  if (!phone) throw new Problem('Please enter a phone number like 09 420 118 220.')
  if (b.role === 'stylist' && !b.staffId) throw new Problem('Choose which stylist this login is for.')
  const me = c.get('me')!
  const token = await change(c, async (tx) => {
    const [taken] = await tx.select({ role: user.role }).from(user).where(eq(user.phoneNumber, phone))
    if (taken) throw new Problem(taken.role === 'client' ? 'This number is already used by a client account.' : 'This number already has a staff login.', 409, 'exists')
    const uid = await createUser(tx, c.get('auth'), { name: b.name, phone, role: b.role })
    if (b.staffId) {
      const [ok] = await tx.update(staff).set({ userId: uid }).where(and(eq(staff.id, b.staffId), sql`${staff.userId} is null`)).returning({ id: staff.id })
      if (!ok) throw new Problem('That stylist already has a login.', 409, 'exists')
    }
    await audit(tx, me, `created a ${b.role === 'desk' ? 'front desk' : b.role} login`, b.name)
    return makeAccessLink(tx, uid, 'invite', me.id)
  })
  return c.json({ token, phone }, 201)
})
const staffLogin = async (tx: Tx, uid: string) => {
  const u = must((await tx.select().from(user).where(and(eq(user.id, uid), ne(user.role, 'client'))))[0])
  return u
}
ownerRoutes.post('/owner/logins/:id/active', async (c) => {
  const b = await body(c, z.object({ active: z.boolean() }))
  const me = c.get('me')!
  if (c.req.param('id') === me.id) throw new Problem('You can’t switch off your own login.')
  await change(c, async (tx) => {
    const u = await staffLogin(tx, c.req.param('id'))
    await tx.update(user).set({ active: b.active }).where(eq(user.id, u.id))
    if (!b.active) await tx.delete(session).where(eq(session.userId, u.id))
    await audit(tx, me, b.active ? 'switched a login on' : 'switched a login off', u.name)
  })
  return c.json({ ok: true })
})
ownerRoutes.post('/owner/logins/:id/link', async (c) => {
  const me = c.get('me')!
  const out = await change(c, async (tx) => {
    const u = await staffLogin(tx, c.req.param('id'))
    await tx.delete(session).where(and(eq(session.userId, u.id), ne(session.userId, me.id)))
    await audit(tx, me, 'made a new password link', u.name)
    return { token: await makeAccessLink(tx, u.id, 'invite', me.id), phone: u.phoneNumber }
  })
  return c.json(out)
})

/* ---- days off, rooms, closed days ---- */
ownerRoutes.post('/owner/day-off/:id', async (c) => {
  const b = await body(c, z.object({ approve: z.boolean() }))
  await change(c, async (tx) => {
    await lockCalendar(tx)
    const t = must((await tx.update(timeOff).set({ status: b.approve ? 'approved' : 'declined' }).where(eq(timeOff.id, id(c.req.param('id')))).returning())[0])
    const [s] = await tx.select().from(staff).where(eq(staff.id, t.staffId))
    await audit(tx, c.get('me')!, b.approve ? 'approved a day off' : 'declined a day off', `${s?.name}, ${longDate(dateOf(t.startsAt), 'en')}`)
    await tell(c, tx, [s?.userId], { title: b.approve ? 'Day off approved' : 'Day off not possible', body: longDate(dateOf(t.startsAt), 'en'), link: '/team' })
  })
  return c.json({ ok: true })
})
ownerRoutes.post('/owner/rooms', async (c) => {
  const b = await body(c, z.object({ id: z.uuid().optional(), name: z.string().trim().min(1).max(60), kind: z.enum(ROOM_KINDS), active: z.boolean() }))
  await change(c, async (tx) => { if (b.id) await tx.update(rooms).set(b).where(eq(rooms.id, b.id)); else await tx.insert(rooms).values(b); await audit(tx, c.get('me')!, 'changed a room', b.name) })
  return c.json({ ok: true })
})
ownerRoutes.post('/owner/closures', async (c) => {
  const b = await body(c, z.object({ day: DateStr, reason: z.string().trim().max(80).default(''), open: z.boolean().default(false) }))
  await change(c, async (tx) => {
    await lockCalendar(tx)
    if (b.open) await tx.delete(closures).where(eq(closures.day, b.day))
    else await tx.insert(closures).values({ day: b.day, reason: b.reason }).onConflictDoUpdate({ target: closures.day, set: { reason: b.reason } })
    await audit(tx, c.get('me')!, b.open ? 'opened a day again' : 'closed a day', longDate(b.day, 'en'))
  })
  return c.json({ ok: true })
})

/* ---- reports, history, import ---- */
ownerRoutes.get('/owner/reports', async (c) => {
  const today = dateOf(Date.now())
  const from = DateStr.parse(c.req.query('from') ?? addDays(today, -29))
  const to = DateStr.parse(c.req.query('to') ?? today)
  if (to < from || addDays(from, 400) < to) throw new Problem('Choose a period of up to 400 days.')
  const db = c.get('db')
  return c.json({ from, to, all: (await results(db, from, to))[0] ?? null, staff: await results(db, from, to, undefined, 'staff'), services: await results(db, from, to, undefined, 'service') })
})
ownerRoutes.get('/owner/log', async (c) => {
  const before = c.req.query('before')
  const rows = await c.get('db').select().from(auditLog).where(before && !Number.isNaN(Date.parse(before)) ? lt(auditLog.createdAt, new Date(before)) : undefined).orderBy(desc(auditLog.createdAt)).limit(60)
  return c.json(rows.map((r) => ({ id: r.id, actor: r.actor, action: r.action, target: r.target, at: r.createdAt.toISOString() })))
})
ownerRoutes.post('/owner/import', async (c) => {
  const b = await body(c, z.object({ rows: z.array(z.object({ name: z.string().trim().max(80), phone: z.string().max(40) })).min(1).max(500), locale: z.enum(['en', 'my']).default('my') }))
  const bad: string[] = []
  const good = new Map<string, string>()
  for (const r of b.rows) { const p = normalPhone(r.phone); if (p && r.name.length > 1) good.set(p, r.name); else bad.push(`${r.name} ${r.phone}`.trim()) }
  const out = await change(c, async (tx) => {
    const phones = [...good.keys()]
    const known = phones.length ? new Set((await tx.select({ p: clients.phone }).from(clients).where(inArray(clients.phone, phones))).map((x) => x.p)) : new Set()
    const fresh = phones.filter((p) => !known.has(p))
    if (fresh.length) await tx.insert(clients).values(fresh.map((p) => ({ name: good.get(p)!, phone: p, locale: b.locale })))
    await audit(tx, c.get('me')!, 'imported clients', String(fresh.length))
    return { added: fresh.length, known: phones.length - fresh.length }
  })
  return c.json({ ...out, bad: bad.slice(0, 50) })
})
