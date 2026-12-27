import { and, asc, eq, gt, gte, lt, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { addDays, at, dateOf, hm, longDate, minOf, weekday } from '../../shared/time.ts'
import type { Block } from '../../shared/types.ts'
import { allow, body, change, forStylist, tell, type App, type Ctx } from '../app.ts'
import { getSettings, loadVisits, lockCalendar } from '../booking.ts'
import { must, Problem, type Tx } from '../db.ts'
import { audit } from '../notify.ts'
import { results } from '../reports.ts'
import { staff, staffHours, timeOff, user, visitItems, visits } from '../schema.ts'
import { DateStr, Minute } from './public.ts'

export const teamRoutes = new Hono<App>()
type OffRow = typeof timeOff.$inferSelect
export const asBlock = (t: OffRow): Block => {
  const date = dateOf(t.startsAt)
  return { id: t.id, staffId: t.staffId, date, start: minOf(t.startsAt), end: dateOf(t.endsAt) > date ? 1440 : minOf(t.endsAt), kind: t.kind, status: t.status, reason: t.reason }
}
const mine = (c: Ctx) => {
  const me = allow(c, 'stylist', 'desk', 'owner')
  if (!me.staffId) throw new Problem('Your login isn’t linked to a stylist yet. Ask the owner.', 409, 'no_staff')
  return { me, staffId: me.staffId }
}

teamRoutes.get('/team/day', async (c) => {
  const { staffId } = mine(c)
  const db = c.get('db')
  const date = DateStr.parse(c.req.query('date') ?? dateOf(Date.now()))
  const [a, b] = [at(date, 0), at(addDays(date, 1), 0)]
  const set = await getSettings(db)
  const ids = db.select({ id: visitItems.visitId }).from(visitItems).where(and(eq(visitItems.staffId, staffId), gte(visitItems.startsAt, a), lt(visitItems.startsAt, b)))
  const list = await loadVisits(db, and(sql`${visits.id} in ${ids}`, sql`${visits.status} <> 'cancelled'`))
  const hours = await db.select().from(staffHours).where(and(eq(staffHours.staffId, staffId), eq(staffHours.weekday, weekday(date))))
  const off = await db.select().from(timeOff).where(and(eq(timeOff.staffId, staffId), lt(timeOff.startsAt, b), gt(timeOff.endsAt, a), sql`${timeOff.status} <> 'declined'`)).orderBy(asc(timeOff.startsAt))
  return c.json({ staffId, date, visits: list.map((v) => forStylist(v, set.stylistsSeePhones)), hours: hours[0] ? [hours[0].startMin, hours[0].endMin] : null, blocks: off.map(asBlock) })
})
teamRoutes.get('/team/results', async (c) => {
  const { staffId } = mine(c)
  const today = dateOf(Date.now())
  return c.json(await results(c.get('db'), addDays(today, -30), today, staffId))
})

/** Refuses to block a time that already has a client in it. */
export async function addBlock(tx: Tx, p: { staffId: string; date: string; start: number; end: number; kind: 'block' | 'day_off'; status: 'approved' | 'pending'; reason: string; by: string; force?: boolean }) {
  const [a, b] = [at(p.date, p.start), at(p.date, p.end)]
  if (b <= a) throw new Problem('The end must be after the start.')
  if (!p.force) {
    const [hit] = await tx.select({ s: visitItems.startsAt }).from(visitItems).where(and(eq(visitItems.staffId, p.staffId), eq(visitItems.holds, true), lt(visitItems.startsAt, b), gt(visitItems.endsAt, a))).limit(1)
    if (hit) throw new Problem(`There is a client at ${hm(minOf(hit.s))}. Ask front desk to move them first.`, 409, 'taken')
  }
  const [row] = await tx.insert(timeOff).values({ staffId: p.staffId, startsAt: a, endsAt: b, kind: p.kind, status: p.status, reason: p.reason, createdBy: p.by }).returning()
  return row!
}
const ownerUsers = async (tx: Tx) => (await tx.select({ id: user.id }).from(user).where(and(eq(user.role, 'owner'), eq(user.active, true)))).map((r) => r.id)

teamRoutes.post('/team/block', async (c) => {
  const { me, staffId } = mine(c)
  const b = await body(c, z.object({ date: DateStr, start: Minute, end: Minute, reason: z.string().trim().max(100).default('') }))
  if (b.end - b.start > 240) throw new Problem('For more than four hours, ask for a day off instead.')
  const row = await change(c, async (tx) => {
    await lockCalendar(tx)
    if (at(b.date, b.end) < new Date()) throw new Problem('That time has passed.')
    await audit(tx, me, 'blocked time', `${longDate(b.date, 'en')} ${hm(b.start)} to ${hm(b.end)}`)
    return addBlock(tx, { ...b, staffId, kind: 'block', status: 'approved', by: me.id })
  })
  return c.json(asBlock(row), 201)
})
teamRoutes.post('/team/day-off', async (c) => {
  const { me, staffId } = mine(c)
  const b = await body(c, z.object({ date: DateStr, reason: z.string().trim().max(100).default('') }))
  const row = await change(c, async (tx) => {
    if (b.date <= dateOf(Date.now())) throw new Problem('For today, please call the front desk.')
    const same = await tx.select({ id: timeOff.id }).from(timeOff).where(and(eq(timeOff.staffId, staffId), eq(timeOff.kind, 'day_off'), eq(timeOff.startsAt, at(b.date, 0)), sql`${timeOff.status} <> 'declined'`))
    if (same.length) throw new Problem('You already asked for that day.', 409)
    await tell(c, tx, await ownerUsers(tx), { title: 'Day off request', body: `${me.name}, ${longDate(b.date, 'en')}${b.reason ? `: ${b.reason}` : ''}`, link: '/owner/team' })
    await audit(tx, me, 'asked for a day off', longDate(b.date, 'en'))
    return addBlock(tx, { ...b, staffId, start: 0, end: 1440, kind: 'day_off', status: 'pending', by: me.id, force: true })
  })
  return c.json(asBlock(row), 201)
})
teamRoutes.delete('/team/block/:id', async (c) => {
  const me = allow(c, 'stylist', 'desk', 'owner')
  await change(c, async (tx) => {
    const t = must((await tx.select().from(timeOff).where(eq(timeOff.id, z.uuid().parse(c.req.param('id')))))[0])
    if (me.role === 'stylist' && (t.staffId !== me.staffId || (t.kind === 'day_off' && t.status === 'approved'))) throw new Problem('Ask the owner to change an approved day off.', 403)
    await tx.delete(timeOff).where(eq(timeOff.id, t.id))
    const [s] = await tx.select().from(staff).where(eq(staff.id, t.staffId))
    await audit(tx, me, 'opened time again', `${s?.name ?? ''}, ${longDate(dateOf(t.startsAt), 'en')}`)
  })
  return c.json({ ok: true })
})
