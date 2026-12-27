import { and, eq, ne, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { PAY_METHODS } from '../../shared/rules.ts'
import { Answers } from '../../shared/schemas.ts'
import { addDays, at, dateOf, hm, minOf } from '../../shared/time.ts'
import type { Visit } from '../../shared/types.ts'
import { allow, body, change, forStylist, isDesk, tell, visitFor, type App, type Ctx } from '../app.ts'
import { extendItem, getSettings, insertVisit, lockCalendar, moveVisit, oneVisit, planItems } from '../booking.ts'
import { clientCard, verifyPhone } from '../clients.ts'
import { must, Problem, type Tx } from '../db.ts'
import { audit, brief, clientNote, clientUser, deskUsers, staffUsers } from '../notify.ts'
import { storePhoto } from '../photos.ts'
import { clients, followUps, messages, payments, visitItems, visits } from '../schema.ts'
import { DateStr, Item, Minute } from './public.ts'

/** What staff do to one booking. Mounted at /visits/:id. */
export const visitRoutes = new Hono<App>()
const P = '/visits/:id'
const wrong = (v: Visit) => new Problem(`This booking is already ${{ requested: 'waiting for an answer', confirmed: 'confirmed', arrived: 'marked as arrived', in_service: 'in service', to_pay: 'ready to pay', done: 'finished', cancelled: 'cancelled', no_show: 'marked as a no-show' }[v.status]}.`, 409, 'wrong_state')

/** Loads the visit under the calendar lock, applies a change, and answers with the fresh visit. */
const step = (c: Ctx, fn: (tx: Tx, v: Visit, by: { id: string; name: string }) => Promise<unknown>) => async () => {
  const phones = isDesk(c.get('me')) || (await getSettings(c.get('db'))).stylistsSeePhones
  const v = await change(c, async (tx) => {
    await lockCalendar(tx)
    const { me, v } = await visitFor(c, tx, c.req.param('id')!)
    await fn(tx, v, me)
    return (await oneVisit(tx, v.id))!
  })
  return c.json(isDesk(c.get('me')) ? v : forStylist(v, phones))
}

visitRoutes.get(P, async (c) => {
  const db = c.get('db')
  const { me, v } = await visitFor(c, db, c.req.param('id'))
  const desk = isDesk(me)
  const phones = desk || (await getSettings(db)).stylistsSeePhones
  const card = await clientCard(db, v.clientId, { phones: desk })
  return c.json({ visit: desk ? v : forStylist(v, phones), card: { ...card, phone: phones ? card.phone : null } })
})

visitRoutes.post(`${P}/accept`, async (c) => step(c, async (tx, v, me) => {
  if (v.status !== 'requested') throw wrong(v)
  await tx.update(visits).set({ status: 'confirmed', wantsOtherTime: false }).where(eq(visits.id, v.id))
  await audit(tx, me, 'accepted', `${v.name}, ${brief(v)}`, v.id)
  await tell(c, tx, [await clientUser(tx, v.clientId)], clientNote('confirmed', v))
  await tell(c, tx, await staffUsers(tx, v), { title: 'Request accepted', body: `${v.name}: ${brief(v)}`, link: `/team/visit/${v.id}` })
  await tell(c, tx, await deskUsers(tx), { title: 'Send the confirmation', body: `${v.name}: ${brief(v)}`, link: `/desk?visit=${v.id}` })
})())

visitRoutes.post(`${P}/other-time`, async (c) => step(c, async (tx, v, me) => {
  if (v.status !== 'requested' && v.status !== 'confirmed') throw wrong(v)
  await tx.update(visits).set({ wantsOtherTime: true }).where(eq(visits.id, v.id))
  await audit(tx, me, 'asked for another time', `${v.name}, ${brief(v)}`, v.id)
  await tell(c, tx, await deskUsers(tx), { title: 'Find another time', body: `${me.name} asks to move ${v.name}: ${brief(v)}`, link: `/desk?visit=${v.id}` })
})())

visitRoutes.post(`${P}/arrived`, async (c) => {
  const b = await body(c, z.object({ verified: z.boolean().default(false) }))
  return step(c, async (tx, v, me) => {
    if (v.status !== 'confirmed') throw wrong(v)
    if (v.date !== dateOf(Date.now())) throw new Problem('Only today’s clients can be marked as arrived.', 409)
    await tx.update(visits).set({ status: 'arrived', arrivedAt: new Date() }).where(eq(visits.id, v.id))
    if (b.verified) { allow(c, 'desk', 'owner'); await verifyPhone(tx, v.clientId) }
    await audit(tx, me, b.verified ? 'marked as arrived, phone confirmed' : 'marked as arrived', v.name, v.id)
    await tell(c, tx, await staffUsers(tx, v), { title: `${v.name} has arrived`, body: brief(v), link: `/team/visit/${v.id}` })
  })()
})

/** Puts the last tap right: arrived → confirmed, or a no-show who came after all. */
visitRoutes.post(`${P}/undo`, async (c) => step(c, async (tx, v, me) => {
  allow(c, 'desk', 'owner')
  if (v.status !== 'arrived' && v.status !== 'no_show') throw new Problem('There is nothing to undo here.', 409)
  await tx.update(visits).set({ status: 'confirmed', arrivedAt: null }).where(eq(visits.id, v.id))
  await audit(tx, me, 'undid ' + (v.status === 'arrived' ? 'arrival' : 'no-show'), v.name, v.id)
})())

visitRoutes.post(`${P}/no-show`, async (c) => step(c, async (tx, v, me) => {
  allow(c, 'desk', 'owner')
  if (v.status !== 'confirmed') throw wrong(v)
  if (at(v.date, v.start) > new Date()) throw new Problem('This visit hasn’t started yet.', 409)
  await tx.update(visits).set({ status: 'no_show' }).where(eq(visits.id, v.id))
  await audit(tx, me, 'marked as a no-show', `${v.name}, ${brief(v)}`, v.id)
})())

visitRoutes.post(`${P}/cancel`, async (c) => {
  const b = await body(c, z.object({ reason: z.string().trim().max(200).default(''), declined: z.boolean().default(false) }))
  return step(c, async (tx, v, me) => {
    allow(c, 'desk', 'owner')
    if (!['requested', 'confirmed', 'arrived'].includes(v.status)) throw wrong(v)
    await tx.update(visits).set({ status: 'cancelled', cancelledAt: new Date(), cancelledBy: 'salon', cancelReason: b.reason }).where(eq(visits.id, v.id))
    await audit(tx, me, b.declined ? 'declined' : 'cancelled', `${v.name}, ${brief(v)}${b.reason ? ` (${b.reason})` : ''}`, v.id)
    await tell(c, tx, [await clientUser(tx, v.clientId)], clientNote(b.declined ? 'declined' : 'cancelled', v))
    await tell(c, tx, await staffUsers(tx, v), { title: 'Visit cancelled', body: `${v.name}: ${brief(v)}`, link: '/team' })
  })()
})

visitRoutes.post(`${P}/move`, async (c) => {
  const b = await body(c, z.object({ date: DateStr, start: Minute, staffId: z.uuid().optional() }))
  return step(c, async (tx, v, me) => {
    allow(c, 'desk', 'owner')
    if (!['requested', 'confirmed', 'arrived'].includes(v.status)) throw wrong(v)
    if (v.status === 'arrived' && b.date !== v.date) throw new Problem('This client is already here. Undo the arrival first.', 409)
    const before = await staffUsers(tx, v)
    await moveVisit(tx, await getSettings(tx), v, b.date, b.start, { desk: true, staffId: b.staffId })
    const n = (await oneVisit(tx, v.id))!
    await audit(tx, me, 'moved', `${v.name}, ${brief(v)} to ${brief(n)}`, v.id)
    await tell(c, tx, [await clientUser(tx, v.clientId)], clientNote('moved', n))
    await tell(c, tx, [...before, ...(await staffUsers(tx, n))], { title: 'Visit moved', body: `${n.name}: ${brief(n)}`, link: '/team' })
  })()
})

visitRoutes.post(`${P}/note`, async (c) => {
  const b = await body(c, z.object({ deskNote: z.string().trim().max(500) }))
  return step(c, async (tx, v) => { allow(c, 'desk', 'owner'); await tx.update(visits).set({ deskNote: b.deskNote }).where(eq(visits.id, v.id)) })()
})
visitRoutes.post(`${P}/card`, async (c) => {
  const b = await body(c, z.object({ allergies: z.string().trim().max(500), preferences: z.string().trim().max(500) }))
  return step(c, async (tx, v) => { await tx.update(clients).set(b).where(eq(clients.id, v.clientId)) })()
})

/* ---- the service itself ---- */
const itemOf = (c: Ctx, v: Visit) => {
  const it = must(v.items.find((i) => i.id === c.req.param('item')))
  const me = c.get('me')!
  if (me.role === 'stylist' && it.staffId !== me.staffId) throw new Problem('A colleague does this service.', 403)
  return it
}
visitRoutes.post(`${P}/items/:item/start`, async (c) => step(c, async (tx, v, me) => {
  const it = itemOf(c, v)
  if (!['confirmed', 'arrived', 'in_service'].includes(v.status) || it.state !== 'waiting') throw wrong(v)
  if (v.date !== dateOf(Date.now())) throw new Problem('This visit isn’t today.', 409)
  await tx.update(visitItems).set({ state: 'started', startedAt: new Date() }).where(eq(visitItems.id, it.id))
  await tx.update(visits).set({ status: 'in_service', arrivedAt: v.arrivedAt ? new Date(v.arrivedAt) : new Date() }).where(eq(visits.id, v.id))
  await audit(tx, me, 'started', `${v.name}, ${it.discreet ? 'private service' : it.service}`, v.id)
})())

visitRoutes.post(`${P}/items/:item/extend`, async (c) => {
  const b = await body(c, z.object({ minutes: z.number().int().min(5).max(180) }))
  const phones = isDesk(c.get('me')) || (await getSettings(c.get('db'))).stylistsSeePhones
  const r = await change(c, async (tx) => {
    await lockCalendar(tx)
    const { me, v } = await visitFor(c, tx, c.req.param('id'))
    const it = itemOf(c, v)
    if (!['confirmed', 'arrived', 'in_service'].includes(v.status) || it.state === 'finished') throw wrong(v)
    const hit = await extendItem(tx, v, it.id, b.minutes)
    if (hit.blockedAt !== undefined) {
      const who = hit.blockedBy?.name ?? 'Blocked time'
      await tell(c, tx, await deskUsers(tx), { title: `${it.staff} needs more time`, body: `${v.name} is running over and ${who} is next at ${hm(hit.blockedAt)}.`, link: `/desk?visit=${hit.blockedBy?.id ?? v.id}` })
      return { blocked: `${who} starts at ${hm(hit.blockedAt)}. Front desk has been told.` }
    }
    await audit(tx, me, `added ${b.minutes} minutes`, v.name, v.id)
    return { visit: (await oneVisit(tx, v.id))! }
  })
  if (r.blocked) throw new Problem(r.blocked, 409, 'blocked')
  return c.json(isDesk(c.get('me')) ? r.visit : forStylist(r.visit!, phones))
})

visitRoutes.post(`${P}/items/:item/finish`, async (c) => {
  const b = await body(c, z.object({ note: z.string().trim().max(1000).default(''), nextWeeks: z.number().int().min(0).max(52).nullable().default(null) }))
  return step(c, async (tx, v, me) => {
    const it = itemOf(c, v)
    if (v.status !== 'in_service' || it.state !== 'started') throw new Problem('Start the service first.', 409)
    // Finishing early gives the rest of the time back.
    const now = Math.ceil(minOf(new Date()) / 5) * 5
    const early = it.date === dateOf(Date.now()) && now < it.end
    await tx.update(visitItems).set({ state: 'finished', finishedAt: new Date(), note: b.note, nextWeeks: b.nextWeeks, ...(early && { endsAt: at(it.date, Math.max(now, it.start + 5)) }) }).where(eq(visitItems.id, it.id))
    await tx.update(visits).set({ endsAt: sql`(select max(i.ends_at) from visit_items i where i.visit_id = ${v.id})` }).where(eq(visits.id, v.id))
    const left = await tx.select({ id: visitItems.id }).from(visitItems).where(and(eq(visitItems.visitId, v.id), ne(visitItems.state, 'finished')))
    if (!left.length) {
      await tx.update(visits).set({ status: 'to_pay', finishedAt: new Date() }).where(eq(visits.id, v.id))
      await tell(c, tx, await deskUsers(tx), { title: `${v.name} is ready to pay`, body: brief(v), link: `/desk?visit=${v.id}` })
    }
    await audit(tx, me, 'finished', `${v.name}, ${it.discreet ? 'private service' : it.service}`, v.id)
  })()
})

const Next = z.object({ date: DateStr, start: Minute, items: z.array(Item).min(1).max(5) })
visitRoutes.post(`${P}/checkout`, async (c) => {
  const b = await body(c, z.object({ amount: z.number().int().min(0).max(100_000_000), discount: z.number().int().min(0).max(100_000_000).default(0), method: z.enum(PAY_METHODS), note: z.string().trim().max(200).default(''), next: Next.nullable().default(null) }))
  return step(c, async (tx, v, me) => {
    allow(c, 'desk', 'owner')
    if (v.status !== 'to_pay') throw wrong(v)
    await tx.insert(payments).values({ visitId: v.id, amount: b.amount, discount: b.discount, method: b.method, note: b.note, createdBy: me.id })
    await tx.update(visits).set({ status: 'done' }).where(eq(visits.id, v.id))
    // Remember when each service is due again. The next booking below settles the ones it covers.
    await tx.update(followUps).set({ status: 'dismissed' }).where(and(eq(followUps.clientId, v.clientId), eq(followUps.status, 'open')))
    const due = v.items.map((i) => ({ i, weeks: i.nextWeeks ?? i.returnWeeks })).filter((x) => x.weeks > 0)
    if (due.length) await tx.insert(followUps).values(due.map(({ i, weeks }) => ({ clientId: v.clientId, serviceId: i.serviceId, staffId: i.staffId, fromVisit: v.id, weeks, dueOn: addDays(v.date, weeks * 7) })))
    await audit(tx, me, 'took payment', `${v.name}, ${b.amount.toLocaleString('en-US')} Ks by ${b.method}`, v.id)
    if (b.next) {
      const plan = await planItems(tx, b.next.items, {}, { fullSession: true })
      const id = await insertVisit(tx, await getSettings(tx), {
        clientId: v.clientId, bookedName: v.name, status: 'confirmed', source: 'desk', date: b.next.date, start: b.next.start, answers: Answers.parse({}), plan,
        anyStaff: b.next.items.map((i) => !i.staffId), firstVisit: false, rebookedFrom: v.id, createdBy: me.id,
      }, { desk: true })
      const n = (await oneVisit(tx, id))!
      await audit(tx, me, 'booked the next visit', `${v.name}, ${brief(n)}`, id)
      await tell(c, tx, [await clientUser(tx, v.clientId)], clientNote('confirmed', n))
      await tell(c, tx, await staffUsers(tx, n), { title: 'Client rebooked', body: `${v.name}: ${brief(n)}`, link: `/team/visit/${id}` })
    }
  })()
})
visitRoutes.post(`${P}/void-payment`, async (c) => {
  const b = await body(c, z.object({ reason: z.string().trim().min(3, 'Please write why.').max(200) }))
  return step(c, async (tx, v, me) => {
    allow(c, 'owner')
    if (!v.payment) throw new Problem('There is no payment to correct.', 409)
    await tx.update(payments).set({ voidedAt: new Date(), voidedBy: me.id, voidReason: b.reason }).where(eq(payments.id, v.payment.id))
    await tx.update(visits).set({ status: 'to_pay' }).where(eq(visits.id, v.id))
    await audit(tx, me, 'removed a payment', `${v.name}, ${v.payment.amount.toLocaleString('en-US')} Ks (${b.reason})`, v.id)
  })()
})

visitRoutes.post(`${P}/messaged`, async (c) => {
  const b = await body(c, z.object({ kind: z.enum(['confirm', 'remind', 'moved', 'declined', 'cancelled']), body: z.string().trim().min(1).max(1500) }))
  return step(c, async (tx, v, me) => {
    allow(c, 'desk', 'owner')
    await tx.insert(messages).values({ clientId: v.clientId, visitId: v.id, kind: b.kind, body: b.body, sentBy: me.id })
    if (b.kind !== 'cancelled' && b.kind !== 'declined') await tx.update(visits).set(b.kind === 'remind' ? { remindedAt: new Date() } : { confirmedMsgAt: new Date() }).where(eq(visits.id, v.id))
  })()
})
visitRoutes.post(`${P}/photo/:kind`, async (c) => {
  const kind = z.enum(['before', 'after']).safeParse(c.req.param('kind'))
  if (!kind.success) throw new Problem('Not found.', 404)
  const { v } = await visitFor(c, c.get('db'), c.req.param('id'))
  return c.json(await change(c, (tx) => storePhoto(c, tx, { clientId: v.clientId, visitId: v.id, kind: kind.data, max: 6 })), 201)
})
