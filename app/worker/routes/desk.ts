import { and, asc, count, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { normalPhone } from '../../shared/phone.ts'
import { SOURCES } from '../../shared/rules.ts'
import { Answers } from '../../shared/schemas.ts'
import { addDays, at, dateOf, longDate, weekday } from '../../shared/time.ts'
import type { BoardStaff } from '../../shared/types.ts'
import { allow, body, change, tell, type App } from '../app.ts'
import { makeAccessLink } from '../auth.ts'
import { clientStanding, getSettings, insertVisit, loadVisits, lockCalendar, oneVisit, planItems } from '../booking.ts'
import { clientCard, loadFollowUps, mergeClients, verifyPhone } from '../clients.ts'
import { must, Problem } from '../db.ts'
import { audit, brief, clientNote, clientUser, staffUsers } from '../notify.ts'
import { clients, closures, followUps, messages, payments, session, staff, staffHours, staffServices, timeOff, user, visitItems, visits } from '../schema.ts'
import { clientByPhone, DateStr, Item, Minute, Name } from './public.ts'
import { addBlock, asBlock } from './team.ts'

export const deskRoutes = new Hono<App>()
deskRoutes.use('/desk/*', async (c, next) => { allow(c, 'desk', 'owner'); await next() })

deskRoutes.get('/desk/day', async (c) => {
  const db = c.get('db')
  const date = DateStr.parse(c.req.query('date') ?? dateOf(Date.now()))
  const [a, b] = [at(date, 0), at(addDays(date, 1), 0)]
  const list = await loadVisits(db, and(gte(visits.startsAt, a), lt(visits.startsAt, b), sql`${visits.status} <> 'cancelled'`))
  const used = new Set(list.flatMap((v) => v.items.map((i) => i.staffId)))
  const people = (await db.select().from(staff).orderBy(asc(staff.sort), asc(staff.name))).filter((p) => p.active || used.has(p.id))
  const hours = await db.select().from(staffHours).where(eq(staffHours.weekday, weekday(date)))
  const skills = await db.select().from(staffServices)
  const off = await db.select().from(timeOff).where(and(eq(timeOff.status, 'approved'), lt(timeOff.startsAt, b), gt(timeOff.endsAt, a)))
  const [shut] = await db.select().from(closures).where(eq(closures.day, date))
  const [paid] = await db.select({ n: count(), sum: sql<string>`coalesce(sum(${payments.amount}), 0)` }).from(payments).where(and(isNull(payments.voidedAt), gte(payments.createdAt, a), lt(payments.createdAt, b)))
  return c.json({
    date, closed: shut ? shut.reason || 'Closed' : null, visits: list, blocks: off.map(asBlock), paid: { count: paid!.n, amount: Number(paid!.sum) },
    staff: people.map((p): BoardStaff => {
      const h = hours.find((x) => x.staffId === p.id)
      return { id: p.id, name: p.name, title: p.title, photo: p.photoKey ? `/api/staff-photo/${p.id}?v=${p.photoKey.slice(-6)}` : null, hours: h ? [h.startMin, h.endMin] : null, services: skills.filter((s) => s.staffId === p.id).map((s) => s.serviceId) }
    }),
  })
})

deskRoutes.get('/desk/todo', async (c) => {
  const db = c.get('db')
  const now = new Date()
  const today = dateOf(now)
  const live = await loadVisits(db, and(inArray(visits.status, ['requested', 'confirmed', 'to_pay']), gte(visits.startsAt, at(addDays(today, -7), 0))), { limit: 1000 })
  const future = live.filter((v) => at(v.date, v.start) > now)
  // Booked with someone who has since gone off, or on a day the salon closed.
  const hit = await db.selectDistinct({ id: visitItems.visitId }).from(visitItems).innerJoin(visits, eq(visits.id, visitItems.visitId))
    .where(and(inArray(visits.status, ['requested', 'confirmed']), gt(visitItems.startsAt, now), or(
      sql`exists (select 1 from time_off t where t.staff_id = ${visitItems.staffId} and t.status = 'approved' and t.starts_at < ${visitItems.endsAt} and t.ends_at > ${visitItems.startsAt})`,
      sql`exists (select 1 from closures x where x.day = (${visitItems.startsAt} at time zone 'Asia/Yangon')::date)`,
      sql`exists (select 1 from staff p where p.id = ${visitItems.staffId} and not p.active)`)))
  const affected = new Set(hit.map((h) => h.id))
  const dupes = await db.select({ id: clients.id, name: clients.name, phone: clients.phone, mainId: clients.duplicateOf }).from(clients).where(isNotNull(clients.duplicateOf)).limit(50)
  const off = c.get('me')!.role === 'owner' ? await db.select({ t: timeOff, name: staff.name }).from(timeOff).innerJoin(staff, eq(staff.id, timeOff.staffId)).where(and(eq(timeOff.status, 'pending'), gt(timeOff.endsAt, now))) : []
  return c.json({
    requests: live.filter((v) => v.status === 'requested' && !v.wantsOtherTime && !affected.has(v.id)),
    toMove: future.filter((v) => v.wantsOtherTime || affected.has(v.id)),
    toPay: live.filter((v) => v.status === 'to_pay'),
    toConfirm: future.filter((v) => v.status === 'confirmed' && v.source !== 'walkin' && !v.confirmedMsgAt && v.phone && !v.wantsOtherTime && !affected.has(v.id)),
    // A confirmation sent today is reminder enough, and one not sent yet is listed above.
    toRemind: future.filter((v) => v.status === 'confirmed' && v.date === addDays(today, 1) && !v.remindedAt && v.confirmedMsgAt && dateOf(v.confirmedMsgAt) < today && v.phone && !affected.has(v.id)),
    due: (await loadFollowUps(db, and(lte(followUps.dueOn, addDays(today, 3)), isNull(followUps.sentAt)))).filter((f) => f.phone),
    duplicates: dupes, daysOff: off.map(({ t, name }) => ({ ...asBlock(t), name })),
  })
})

const NewBooking = z.object({
  clientId: z.uuid().optional(), name: z.string().trim().max(80).default(''), phone: z.string().max(40).default(''), items: z.array(Item).min(1).max(5), date: DateStr, start: Minute,
  answers: Answers.default({}), source: z.enum(SOURCES).default('desk'), deskNote: z.string().trim().max(500).default(''), fullSession: z.boolean().default(false), fitIn: z.boolean().default(false), locale: z.enum(['en', 'my']).default('my'),
})
deskRoutes.post('/desk/book', async (c) => {
  const b = await body(c, NewBooking)
  const me = c.get('me')!
  const phone = b.phone ? normalPhone(b.phone) : null
  if (b.phone && !phone) throw new Problem('Please check the phone number.')
  const v = await change(c, async (tx) => {
    await lockCalendar(tx)
    const set = await getSettings(tx)
    let client
    if (b.clientId) client = must((await tx.select().from(clients).where(eq(clients.id, b.clientId)))[0], 'That client no longer exists.')
    else if (phone) client = await clientByPhone(tx, phone, Name.parse(b.name), b.locale)
    else {
      if (b.source !== 'walkin') throw new Problem('Please add a phone number, so the salon can reach the client.')
      client = (await tx.insert(clients).values({ name: b.name || 'Walk-in', locale: b.locale }).returning())[0]!
    }
    const plan = await planItems(tx, b.items, b.answers, { fullSession: b.fullSession })
    const { first } = await clientStanding(tx, client.id, set)
    const id = await insertVisit(tx, set, {
      clientId: client.id, bookedName: b.name || client.name, status: 'confirmed', source: b.source, date: b.date, start: b.start, answers: b.answers, plan,
      anyStaff: b.items.map((i) => !i.staffId), firstVisit: first, deskNote: b.deskNote, createdBy: me.id,
    }, { desk: true, fitIn: b.fitIn })
    const v = (await oneVisit(tx, id))!
    await audit(tx, me, b.source === 'walkin' ? 'added a walk-in' : 'added a booking', `${v.name}, ${brief(v)}`, id)
    await tell(c, tx, await staffUsers(tx, v), { title: b.source === 'walkin' ? 'Walk-in for you' : 'New booking', body: `${v.name}: ${brief(v)}`, link: `/team/visit/${id}` })
    await tell(c, tx, [await clientUser(tx, client.id)], clientNote('confirmed', v))
    return v
  })
  return c.json(v, 201)
})

deskRoutes.post('/desk/block', async (c) => {
  const b = await body(c, z.object({ staffId: z.uuid(), date: DateStr, start: Minute, end: Minute, reason: z.string().trim().max(100).default(''), dayOff: z.boolean().default(false) }))
  const me = c.get('me')!
  const out = await change(c, async (tx) => {
    await lockCalendar(tx)
    const s = must((await tx.select().from(staff).where(eq(staff.id, b.staffId)))[0])
    const row = await addBlock(tx, { ...b, start: b.dayOff ? 0 : b.start, end: b.dayOff ? 1440 : b.end, kind: b.dayOff ? 'day_off' : 'block', status: 'approved', by: me.id, force: b.dayOff })
    await audit(tx, me, b.dayOff ? 'marked a day off' : 'blocked time', `${s.name}, ${longDate(b.date, 'en')}`)
    await tell(c, tx, [s.userId], { title: b.dayOff ? 'Day off' : 'Time blocked', body: longDate(b.date, 'en'), link: '/team' })
    const [n] = await tx.select({ n: sql<number>`count(distinct ${visitItems.visitId})::int` }).from(visitItems).innerJoin(visits, eq(visits.id, visitItems.visitId))
      .where(and(eq(visitItems.staffId, b.staffId), inArray(visits.status, ['requested', 'confirmed']), lt(visitItems.startsAt, row.endsAt), gt(visitItems.endsAt, row.startsAt)))
    return { block: asBlock(row), affected: n!.n }
  })
  return c.json(out, 201)
})

/* ---- clients ---- */
deskRoutes.get('/desk/clients', async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 60)
  const db = c.get('db')
  const digits = q.replace(/\D/g, '').replace(/^(0|95)/, '')
  const like = q.replace(/[%_\\]/g, '\\$&')
  const rows = await db.select({
    id: clients.id, name: clients.name, phone: clients.phone, verified: isNotNull(clients.phoneVerifiedAt), hasAccount: isNotNull(clients.userId), duplicateOf: clients.duplicateOf,
    visits: sql<number>`(select count(*)::int from visits v where v.client_id = clients.id and v.status = 'done')`,
    last: sql<string | null>`(select to_char(max(v.starts_at) at time zone 'Asia/Yangon', 'YYYY-MM-DD') from visits v where v.client_id = clients.id and v.status = 'done')`,
  }).from(clients).where(q ? or(ilike(clients.name, `%${like}%`), digits.length >= 3 ? ilike(clients.phone, `%${digits}%`) : undefined) : undefined)
    .orderBy(sql`(select max(v.starts_at) from visits v where v.client_id = clients.id) desc nulls last`, asc(clients.name)).limit(40)
  return c.json(rows)
})
deskRoutes.get('/desk/clients/:id', async (c) => c.json(await clientCard(c.get('db'), z.uuid().parse(c.req.param('id')), { phones: true })))
deskRoutes.patch('/desk/clients/:id', async (c) => {
  const id = z.uuid().parse(c.req.param('id'))
  const b = await body(c, z.object({ name: Name, phone: z.string().max(40), allergies: z.string().trim().max(500), preferences: z.string().trim().max(500), deskNote: z.string().trim().max(1000) }))
  const phone = b.phone.trim() ? normalPhone(b.phone) : null
  if (b.phone.trim() && !phone) throw new Problem('Please check the phone number.')
  const me = c.get('me')!
  await change(c, async (tx) => {
    const old = must((await tx.select().from(clients).where(eq(clients.id, id)))[0])
    const moved = phone !== old.phone
    if (moved && !phone && old.userId) throw new Problem('This client signs in with their number, so it can’t be empty.')
    if (moved && phone) {
      const [other] = await tx.select({ name: clients.name }).from(clients).where(and(eq(clients.phone, phone), isNull(clients.duplicateOf)))
      if (other) throw new Problem(`${other.name} already has this number.`, 409, 'exists')
    }
    await tx.update(clients).set({ ...b, phone, ...(moved && { phoneVerifiedAt: null }) }).where(eq(clients.id, id))
    if (old.userId) await tx.update(user).set({ name: b.name, ...(moved && { phoneNumber: phone, phoneNumberVerified: false }) }).where(eq(user.id, old.userId))
    if (moved) await audit(tx, me, 'changed a phone number', b.name)
  })
  return c.json({ ok: true })
})
deskRoutes.post('/desk/clients/:id/verify', async (c) => {
  const id = z.uuid().parse(c.req.param('id'))
  await change(c, async (tx) => { await verifyPhone(tx, id); await audit(tx, c.get('me')!, 'confirmed a phone number', (await tx.select().from(clients).where(eq(clients.id, id)))[0]?.name) })
  return c.json({ ok: true })
})
deskRoutes.post('/desk/clients/:id/merge', async (c) => {
  const id = z.uuid().parse(c.req.param('id'))
  const b = await body(c, z.object({ duplicateId: z.uuid() }))
  await change(c, async (tx) => { await mergeClients(tx, id, b.duplicateId); await audit(tx, c.get('me')!, 'joined two client records', (await tx.select().from(clients).where(eq(clients.id, id)))[0]?.name) })
  return c.json({ ok: true })
})
/** A one-time password link for front desk to send to the number on file. */
deskRoutes.post('/desk/clients/:id/reset', async (c) => {
  const id = z.uuid().parse(c.req.param('id'))
  const me = c.get('me')!
  const token = await change(c, async (tx) => {
    const cl = must((await tx.select().from(clients).where(eq(clients.id, id)))[0])
    if (!cl.userId) throw new Problem('This client has no login yet.', 409)
    await tx.delete(session).where(eq(session.userId, cl.userId))
    await audit(tx, me, 'made a new password link', cl.name)
    return makeAccessLink(tx, cl.userId, 'reset', me.id)
  })
  return c.json({ token })
})
deskRoutes.post('/desk/follow-ups/:id', async (c) => {
  const id = z.uuid().parse(c.req.param('id'))
  const b = await body(c, z.object({ do: z.enum(['sent', 'dismiss']), body: z.string().max(1500).default('') }))
  await change(c, async (tx) => {
    const f = must((await tx.select().from(followUps).where(eq(followUps.id, id)))[0])
    await tx.update(followUps).set(b.do === 'sent' ? { sentAt: new Date() } : { status: 'dismissed' }).where(eq(followUps.id, id))
    if (b.do === 'sent') await tx.insert(messages).values({ clientId: f.clientId, kind: 'return', body: b.body, sentBy: c.get('me')!.id })
  })
  return c.json({ ok: true })
})
