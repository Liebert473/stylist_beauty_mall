import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt, ne, sql, type SQL } from 'drizzle-orm'
import { findSlots, overlaps, place, type Day, type DayStaff, type Need, type Placed, type Range } from '../shared/slots.ts'
import { addDays, at, dateOf, daysBetween, minOf, weekday } from '../shared/time.ts'
import { serviceMinutes, type Answers, type Source, type VisitStatus } from '../shared/rules.ts'
import { Settings } from '../shared/schemas.ts'
import type { SlotDay, Visit, VisitItem } from '../shared/types.ts'
import { Problem, type Tx } from './db.ts'
import { clients, closures, followUps, payments, rooms, services, settings, staff, staffHours, staffServices, timeOff, visitItems, visits } from './schema.ts'

export type ServiceRow = typeof services.$inferSelect
export interface ItemAsk { serviceId: string; staffId: string | null }

export const getSettings = async (db: Tx): Promise<Settings> => {
  const [row] = await db.select().from(settings).limit(1)
  return Settings.parse(row?.data ?? {})
}

export const randomToken = (bytes = 18) =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')

/** One booking change at a time. A salon makes a few an hour, and it keeps every rule check exact. */
export const lockCalendar = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(4711)`)

/** Minutes of `date` covered by a period, or null when it doesn't touch that day. */
const clip = (date: string, a: Date, b: Date): Range | null => {
  const d0 = at(date, 0).getTime()
  const s = Math.max(0, Math.floor((a.getTime() - d0) / 60_000))
  const e = Math.min(1440, Math.ceil((b.getTime() - d0) / 60_000))
  return e > s ? [s, e] : null
}

export interface DayOptions {
  now?: Date
  /** Ignore this visit's own times, when moving it. */
  skipVisit?: string
  /** Front desk: no notice period, any minute. */
  desk?: boolean
  /** Front desk: treat a colour or perm in progress as free time. */
  fitIn?: boolean
}

/** Loads everything that decides free time for `n` days from `from`. */
export async function loadDays(db: Tx, from: string, n: number, set: Settings, o: DayOptions = {}): Promise<{ date: string; closed: boolean; day: Day }[]> {
  const now = o.now ?? new Date()
  const start = at(from, 0)
  const end = at(addDays(from, n), 0)
  const people = await db.select().from(staff).where(eq(staff.active, true)).orderBy(asc(staff.sort), asc(staff.name))
  const skills = await db.select().from(staffServices)
  const hours = await db.select().from(staffHours)
  const off = await db.select().from(timeOff).where(and(eq(timeOff.status, 'approved'), lt(timeOff.startsAt, end), gt(timeOff.endsAt, start)))
  const booked = await db
    .select({ staffId: visitItems.staffId, roomId: visitItems.roomId, a: visitItems.startsAt, b: visitItems.endsAt, visitId: visitItems.visitId, wait: services.hasWait })
    .from(visitItems).innerJoin(services, eq(services.id, visitItems.serviceId))
    .where(and(eq(visitItems.holds, true), lt(visitItems.startsAt, end), gt(visitItems.endsAt, start), o.skipVisit ? ne(visitItems.visitId, o.skipVisit) : undefined))
  const roomRows = await db.select().from(rooms).where(eq(rooms.active, true)).orderBy(asc(rooms.name))
  const shut = new Set((await db.select().from(closures).where(and(gte(closures.day, from), lt(closures.day, addDays(from, n))))).map((c) => c.day))

  const today = dateOf(now)
  const nowMin = minOf(now)
  return Array.from({ length: n }, (_, i) => {
    const date = addDays(from, i)
    const closed = shut.has(date)
    const ahead = daysBetween(today, date)
    // Notice can reach past midnight, so count it from today's clock.
    const earliest = ahead < 0 ? 1440 : (o.desk ? (ahead ? 0 : Math.floor(nowMin / 5) * 5) : nowMin + set.noticeMinutes - ahead * 1440)
    const mine = booked.map((b) => ({ ...b, r: clip(date, b.a, b.b) })).filter((b) => b.r)
    return {
      date,
      closed,
      day: {
        open: [set.openMin, set.closeMin],
        earliest: Math.max(0, earliest),
        step: set.slotStep,
        staff: closed ? [] : people.map((p): DayStaff => ({
          id: p.id,
          gender: p.gender,
          services: skills.filter((s) => s.staffId === p.id).map((s) => s.serviceId),
          hours: hours.filter((h) => h.staffId === p.id && h.weekday === weekday(date)).map((h) => [h.startMin, h.endMin]),
          busy: [
            ...mine.filter((b) => b.staffId === p.id && !(o.fitIn && b.wait)).map((b) => b.r!),
            ...off.filter((t) => t.staffId === p.id).map((t) => clip(date, t.startsAt, t.endsAt)).filter((r) => r !== null),
          ],
        })),
        rooms: roomRows.map((r) => ({ id: r.id, kind: r.kind, busy: mine.filter((b) => b.roomId === r.id).map((b) => b.r!) })),
      },
    }
  })
}

export interface Plan { rows: ServiceRow[]; needs: Need[]; consult: boolean[] }

/** Turns what the person chose into lengths, room and staff requirements. */
export async function planItems(db: Tx, items: ItemAsk[], answers: Answers, o: { fullSession?: boolean; inactive?: boolean } = {}): Promise<Plan> {
  if (!items.length || items.length > 5) throw new Problem('Choose between one and five services.')
  const found = await db.select().from(services).where(inArray(services.id, items.map((i) => i.serviceId)))
  const rows = items.map((i) => {
    const s = found.find((f) => f.id === i.serviceId && (f.active || o.inactive))
    if (!s) throw new Problem('That service is no longer offered.', 404, 'service_gone')
    return s
  })
  const consult = rows.map((s) => s.mode === 'consult' && !o.fullSession)
  return {
    rows,
    consult,
    needs: rows.map((s, i) => ({
      serviceId: s.id,
      minutes: serviceMinutes(s, answers, consult[i]),
      staffId: items[i]!.staffId,
      gender: s.femaleOnly ? 'female' : s.ask === 'therapist' && answers.therapist && answers.therapist !== 'any' ? answers.therapist : null,
      roomKind: consult[i] ? null : s.roomKind,
    })),
  }
}

export async function slotDays(db: Tx, set: Settings, needs: Need[], from: string, n: number, o: DayOptions = {}): Promise<SlotDay[]> {
  const last = addDays(dateOf(o.now ?? new Date()), set.maxDaysAhead)
  const days = await loadDays(db, from, n, set, o)
  return days.map(({ date, closed, day }) => {
    if (!o.desk && date > last) return { date, closed: true, starts: [] }
    const none = closed || !day.staff.some((s) => s.hours.length && needs.some((x) => (!x.staffId || x.staffId === s.id) && s.services.includes(x.serviceId)))
    return { date, closed: none, starts: findSlots(day, needs) }
  })
}

const TAKEN = 'That time was just taken. Please choose another.'

/** Places the services at an exact time, or explains why not. Call inside the calendar lock. */
export async function placeAt(tx: Tx, set: Settings, needs: Need[], date: string, start: number, o: DayOptions = {}): Promise<Placed[]> {
  const today = dateOf(o.now ?? new Date())
  if (!o.desk && daysBetween(today, date) > set.maxDaysAhead) throw new Problem('That date is too far ahead.', 409, 'too_far')
  const [d] = await loadDays(tx, date, 1, set, o)
  const placed = place(d!.day, needs, start)
  if (!placed) throw new Problem(TAKEN, 409, 'taken')
  return placed
}

export interface NewVisit {
  clientId: string; bookedName: string; status: VisitStatus; source: Source; date: string; start: number
  answers: Answers; plan: Plan; anyStaff: boolean[]; firstVisit: boolean; deskNote?: string; rebookedFrom?: string; createdBy?: string | null
}
export async function insertVisit(tx: Tx, set: Settings, v: NewVisit, o: DayOptions = {}): Promise<string> {
  // Only skip the overlap guard when the time really sits inside a colour's waiting time.
  let inWait = false
  const placed = await placeAt(tx, set, v.plan.needs, v.date, v.start, { ...o, fitIn: false }).catch((e: unknown) => {
    if (!o.fitIn || !(e instanceof Problem) || e.code !== 'taken') throw e
    inWait = true
    return placeAt(tx, set, v.plan.needs, v.date, v.start, o)
  })
  const [row] = await tx.insert(visits).values({
    clientId: v.clientId, bookedName: v.bookedName, status: v.status, source: v.source, answers: v.answers, firstVisit: v.firstVisit,
    deskNote: v.deskNote ?? '', rebookedFrom: v.rebookedFrom, createdBy: v.createdBy ?? null, token: randomToken(),
    startsAt: at(v.date, v.start), endsAt: at(v.date, placed.at(-1)!.end),
  }).returning({ id: visits.id })
  await tx.insert(visitItems).values(placed.map((p, i) => ({
    visitId: row!.id, seq: i, serviceId: p.serviceId, staffId: p.staffId, roomId: p.roomId, startsAt: at(v.date, p.start), endsAt: at(v.date, p.end),
    anyStaff: v.anyStaff[i]!, consult: v.plan.consult[i]!, price: v.plan.consult[i] ? 0 : v.plan.rows[i]!.price, overlapOk: inWait,
  })))
  // Booking something we suggested settles the suggestion.
  await tx.update(followUps).set({ status: 'booked' }).where(and(eq(followUps.clientId, v.clientId), eq(followUps.status, 'open'), inArray(followUps.serviceId, v.plan.rows.map((r) => r.id))))
  return row!.id
}

/** Moves a whole visit, keeping its lengths. `staffId` replaces the person on every service they can do. */
export async function moveVisit(tx: Tx, set: Settings, visit: Visit, date: string, start: number, o: DayOptions & { staffId?: string } = {}) {
  const rows = await tx.select().from(services).where(inArray(services.id, visit.items.map((i) => i.serviceId)))
  const needs: Need[] = visit.items.map((i) => {
    const s = rows.find((r) => r.id === i.serviceId)!
    return {
      serviceId: i.serviceId, minutes: i.end - i.start, staffId: o.staffId ?? (i.anyStaff ? null : i.staffId), roomKind: i.consult ? null : s.roomKind,
      gender: s.femaleOnly ? 'female' : s.ask === 'therapist' && visit.answers.therapist && visit.answers.therapist !== 'any' ? visit.answers.therapist : null,
    }
  })
  const placed = await placeAt(tx, set, needs, date, start, { ...o, skipVisit: visit.id })
  // Step aside first, so services in this visit can swap places without tripping the overlap guard.
  await tx.update(visitItems).set({ holds: false }).where(eq(visitItems.visitId, visit.id))
  for (const [i, p] of placed.entries())
    await tx.update(visitItems).set({ staffId: p.staffId, roomId: p.roomId, startsAt: at(date, p.start), endsAt: at(date, p.end), holds: true, overlapOk: false, anyStaff: o.staffId ? false : visit.items[i]!.anyStaff }).where(eq(visitItems.id, visit.items[i]!.id))
  await tx.update(visits).set({ startsAt: at(date, start), endsAt: at(date, placed.at(-1)!.end), wantsOtherTime: false, confirmedMsgAt: null, remindedAt: null }).where(eq(visits.id, visit.id))
}

/** Lengthens one service and pushes later services in the same visit back. */
export async function extendItem(tx: Tx, visit: Visit, itemId: string, minutes: number): Promise<{ blockedBy: Visit | null; blockedAt?: number }> {
  const i = visit.items.findIndex((x) => x.id === itemId)
  const rest = visit.items.slice(i)
  for (const it of rest) {
    const span: Range = [it.start + (it === rest[0] ? 0 : minutes), it.end + minutes]
    const from = at(it.date, span[0]); const to = at(it.date, span[1])
    const [hit] = await tx.select({ visitId: visitItems.visitId, a: visitItems.startsAt }).from(visitItems)
      .where(and(eq(visitItems.staffId, it.staffId), eq(visitItems.holds, true), eq(visitItems.overlapOk, false), ne(visitItems.visitId, visit.id), lt(visitItems.startsAt, to), gt(visitItems.endsAt, from)))
      .orderBy(asc(visitItems.startsAt)).limit(1)
    if (hit) return { blockedBy: (await loadVisits(tx, eq(visits.id, hit.visitId)))[0]!, blockedAt: minOf(hit.a) }
    const [blk] = await tx.select().from(timeOff).where(and(eq(timeOff.staffId, it.staffId), eq(timeOff.status, 'approved'), lt(timeOff.startsAt, to), gt(timeOff.endsAt, from))).limit(1)
    if (blk) return { blockedBy: null, blockedAt: minOf(blk.startsAt) }
  }
  for (const it of [...rest].reverse())
    await tx.update(visitItems).set({ startsAt: at(it.date, it.start + (it === rest[0] ? 0 : minutes)), endsAt: at(it.date, it.end + minutes) }).where(eq(visitItems.id, it.id))
  await tx.update(visits).set({ endsAt: at(visit.date, visit.end + minutes) }).where(eq(visits.id, visit.id))
  return { blockedBy: null }
}

type Where = SQL | undefined

/** Visits with their services, staff, room and payment. */
export async function loadVisits(db: Tx, where: Where, o: { limit?: number; newest?: boolean } = {}): Promise<Visit[]> {
  const rows = await db.select({ v: visits, c: clients }).from(visits).innerJoin(clients, eq(clients.id, visits.clientId))
    .where(where).orderBy(o.newest ? desc(visits.startsAt) : asc(visits.startsAt)).limit(o.limit ?? 500)
  if (!rows.length) return []
  const ids = rows.map((r) => r.v.id)
  const items = await db.select({ i: visitItems, s: services, p: staff, room: rooms.name }).from(visitItems)
    .innerJoin(services, eq(services.id, visitItems.serviceId)).innerJoin(staff, eq(staff.id, visitItems.staffId)).leftJoin(rooms, eq(rooms.id, visitItems.roomId))
    .where(inArray(visitItems.visitId, ids)).orderBy(asc(visitItems.seq))
  const pays = await db.select().from(payments).where(and(inArray(payments.visitId, ids), isNull(payments.voidedAt)))
  return rows.map(({ v, c }): Visit => {
    const pay = pays.find((p) => p.visitId === v.id)
    return {
      id: v.id, status: v.status, source: v.source, date: dateOf(v.startsAt), start: minOf(v.startsAt), end: minOf(v.endsAt),
      name: c.name, bookedName: v.bookedName, clientId: c.id, phone: c.phone, phoneVerified: !!c.phoneVerifiedAt, clientLocale: c.locale,
      firstVisit: v.firstVisit, wantsOtherTime: v.wantsOtherTime, answers: v.answers, deskNote: v.deskNote, arrivedAt: v.arrivedAt?.toISOString() ?? null,
      confirmedMsgAt: v.confirmedMsgAt?.toISOString() ?? null, remindedAt: v.remindedAt?.toISOString() ?? null, cancelledBy: v.cancelledBy, token: v.token, createdAt: v.createdAt.toISOString(),
      payment: pay ? { id: pay.id, amount: pay.amount, discount: pay.discount, method: pay.method, note: pay.note } : null,
      items: items.filter((x) => x.i.visitId === v.id).map(({ i, s, p, room }): VisitItem => ({
        id: i.id, serviceId: s.id, service: s.name, serviceMy: s.nameMy, staffId: p.id, staff: p.name, staffMy: p.nameMy, room, date: dateOf(i.startsAt), start: minOf(i.startsAt), end: minOf(i.endsAt),
        price: i.price, priceFrom: s.priceFrom && !i.consult, consult: i.consult, discreet: s.discreet, hasWait: s.hasWait, overlap: i.overlapOk, anyStaff: i.anyStaff, state: i.state, note: i.note, nextWeeks: i.nextWeeks, returnWeeks: i.consult ? 0 : s.returnWeeks,
      })),
    }
  })
}
export const oneVisit = async (db: Tx, id: string) => (await loadVisits(db, eq(visits.id, id)))[0] ?? null

/** Does this client's online booking wait for the front desk? */
export async function clientStanding(db: Tx, clientId: string, set: Settings) {
  const rows = await db.select({ status: visits.status, n: count() }).from(visits).where(eq(visits.clientId, clientId)).groupBy(visits.status)
  const n = (s: VisitStatus) => rows.find((r) => r.status === s)?.n ?? 0
  const [c] = await db.select().from(clients).where(eq(clients.id, clientId))
  const first = n('done') === 0
  return { first, noShows: n('no_show'), needsApproval: n('no_show') >= set.noShowLimit || (set.confirmFirstTime && first && !c?.phoneVerifiedAt) }
}
export { overlaps }
