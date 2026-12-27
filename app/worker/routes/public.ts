import { and, asc, count, eq, gt, inArray, isNull } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { normalPhone } from '../../shared/phone.ts'
import { Answers } from '../../shared/schemas.ts'
import { at, dateOf, isDate } from '../../shared/time.ts'
import type { Catalog, Visit } from '../../shared/types.ts'
import { allow, body, change, forClient, isDesk, limit, signedIn, tell, type App, type Ctx } from '../app.ts'
import { createUser, findAccessLink, goodPassword, hashToken, setPassword } from '../auth.ts'
import { clientStanding, getSettings, insertVisit, loadVisits, lockCalendar, moveVisit, oneVisit, planItems, slotDays } from '../booking.ts'
import { must, Problem, type Tx } from '../db.ts'
import { audit, brief, deskUsers, staffUsers } from '../notify.ts'
import { storePhoto } from '../photos.ts'
import { accessLinks, categories, clients, services, staff, staffServices, user, visits } from '../schema.ts'

export const DateStr = z.string().refine(isDate, 'Choose a date.')
export const Minute = z.number().int().min(0).max(1440)
export const Item = z.object({ serviceId: z.string().max(60), staffId: z.uuid().nullable() })
export const Name = z.string().trim().min(2, 'Please enter a name.').max(80)
export const Phone = z.string().max(40).transform((s, ctx) => {
  const p = normalPhone(s)
  if (!p) ctx.addIssue({ code: 'custom', message: 'Please enter a phone number like 09 420 118 220.' })
  return p ?? z.NEVER
})
const ip = (c: Ctx) => c.req.header('cf-connecting-ip') ?? 'local'

export const publicRoutes = new Hono<App>()

publicRoutes.get('/catalog', async (c) => {
  const db = c.get('db')
  const s = await getSettings(db)
  const cats = await db.select().from(categories).orderBy(asc(categories.sort))
  const svcs = await db.select().from(services).where(isDesk(c.get('me')) ? undefined : eq(services.active, true)).orderBy(asc(services.sort))
  const people = await db.select().from(staff).where(eq(staff.active, true)).orderBy(asc(staff.sort))
  const skills = await db.select().from(staffServices)
  const showPrice = s.showPrices || (c.get('me')?.role ?? 'client') !== 'client'
  const out: Catalog = {
    settings: { salonName: s.salonName, phone: s.phone, viber: s.viber, address: s.address, openMin: s.openMin, closeMin: s.closeMin, slotStep: s.slotStep, maxDaysAhead: s.maxDaysAhead, changeWindowHours: s.changeWindowHours, lateMinutes: s.lateMinutes, replyMinutes: s.replyMinutes, showPrices: s.showPrices, onlineBooking: s.onlineBooking },
    categories: cats,
    services: svcs.map((x) => ({ ...x, price: showPrice ? x.price : 0 })),
    staff: people.map((p) => ({ id: p.id, name: p.name, nameMy: p.nameMy, title: p.title, gender: p.gender, photo: p.photoKey ? `/api/staff-photo/${p.id}?v=${p.photoKey.slice(-6)}` : null, services: skills.filter((k) => k.staffId === p.id).map((k) => k.serviceId) })),
    pushKey: c.env.VAPID_PUBLIC_KEY,
  }
  return c.json(out)
})

const Slots = z.object({
  items: z.array(Item).min(1).max(5), answers: Answers.default({}), from: DateStr, days: z.number().int().min(1).max(14).default(7),
  desk: z.boolean().default(false), fullSession: z.boolean().default(false), fitIn: z.boolean().default(false),
  /** Free the visit's own time while choosing a new one: its secret link, or its id for staff. */
  moving: z.string().max(80).optional(),
})
publicRoutes.post('/slots', async (c) => {
  await limit(c.env.LIMIT_IP, `slots:${ip(c)}`)
  const b = await body(c, Slots)
  const db = c.get('db')
  if (b.desk) allow(c, 'desk', 'owner')
  const set = await getSettings(db)
  const today = dateOf(Date.now())
  const from = b.from < today ? today : b.from
  let needs = (await planItems(db, b.items, b.answers, { fullSession: b.desk && b.fullSession, inactive: !!b.moving })).needs
  let skipVisit: string | undefined
  if (b.moving) {
    const [v] = await loadVisits(db, b.desk ? eq(visits.id, b.moving) : eq(visits.token, b.moving))
    if (!v) throw new Problem('That booking no longer exists.', 404)
    skipVisit = v.id
    needs = v.items.map((i, n) => ({ ...needs[n]!, serviceId: i.serviceId, minutes: i.end - i.start }))
  }
  return c.json(await slotDays(db, set, needs, from, b.days, { desk: b.desk, fitIn: b.desk && b.fitIn, skipVisit }))
})

const Book = z.object({ items: z.array(Item).min(1).max(5), date: DateStr, start: Minute, answers: Answers.default({}), name: Name.optional(), phone: z.string().max(40).optional(), locale: z.enum(['en', 'my']).default('en') })

/** Finds this person's client record, or makes one. */
export async function clientByPhone(tx: Tx, phone: string, name: string, locale: 'en' | 'my') {
  const [old] = await tx.select().from(clients).where(and(eq(clients.phone, phone), isNull(clients.duplicateOf)))
  if (old) return old
  const [made] = await tx.insert(clients).values({ name, phone, locale }).returning()
  return made!
}

publicRoutes.post('/book', async (c) => {
  await limit(c.env.LIMIT_BOOK, `book:${ip(c)}`)
  const b = await body(c, Book)
  const me = c.get('me')
  const own = me?.role === 'client' ? me : null
  const guest = own ? null : { name: Name.parse(b.name ?? ''), phone: Phone.parse(b.phone ?? '') }
  if (guest) await limit(c.env.LIMIT_BOOK, `phone:${guest.phone}`)
  const out = await change(c, async (tx) => {
    const set = await getSettings(tx)
    if (!set.onlineBooking) throw new Problem('Online booking is paused. Please contact the salon.', 409, 'paused')
    await lockCalendar(tx)
    const client = own ? must((await tx.select().from(clients).where(eq(clients.userId, own.id)))[0]) : await clientByPhone(tx, guest!.phone, guest!.name, b.locale)
    const [open] = await tx.select({ n: count() }).from(visits).where(and(eq(visits.clientId, client.id), inArray(visits.status, ['requested', 'confirmed']), gt(visits.startsAt, new Date())))
    if (open!.n >= (client.phoneVerifiedAt ? 6 : 3)) throw new Problem('You already have several visits booked. Please contact the salon to add another.', 409, 'too_many')
    const standing = await clientStanding(tx, client.id, set)
    const plan = await planItems(tx, b.items, b.answers)
    const ask = plan.rows.some((r) => r.mode === 'request' || r.mode === 'event') || standing.needsApproval
    const id = await insertVisit(tx, set, {
      clientId: client.id, bookedName: own ? client.name : guest!.name, status: ask ? 'requested' : 'confirmed', source: 'online', date: b.date, start: b.start,
      answers: b.answers, plan, anyStaff: b.items.map((i) => !i.staffId), firstVisit: standing.first, createdBy: own?.id,
    })
    const v = (await oneVisit(tx, id))!
    await audit(tx, { id: own?.id ?? null, name: v.bookedName }, ask ? 'asked for a booking' : 'booked online', brief(v), id)
    const team = await staffUsers(tx, v)
    await tell(c, tx, team, { title: ask ? 'New request' : 'New booking', body: `${v.name}: ${brief(v)}`, link: `/team/visit/${id}` })
    if (ask) await tell(c, tx, await deskUsers(tx), { title: 'Request to answer', body: `${v.name}: ${brief(v)}`, link: `/desk?visit=${id}` })
    return v
  })
  return c.json(forClient(out), 201)
})

/* ---- one visit, opened from its secret link ---- */
const byToken = async (tx: Tx, token: string): Promise<Visit> => must((await loadVisits(tx, eq(visits.token, token)))[0], 'We can’t find that booking.')
const canChange = (v: Visit, hours: number) => v.status === 'requested' || (v.status === 'confirmed' && at(v.date, v.start).getTime() - Date.now() >= hours * 3_600_000)

publicRoutes.get('/v/:token', async (c) => {
  await limit(c.env.LIMIT_IP, `visit:${ip(c)}`)
  const db = c.get('db')
  const v = await byToken(db, c.req.param('token'))
  const [cl] = await db.select({ userId: clients.userId }).from(clients).where(eq(clients.id, v.clientId))
  return c.json({ visit: forClient(v), canChange: canChange(v, (await getSettings(db)).changeWindowHours), hasAccount: !!cl?.userId })
})
const tooLate = (h: number) => new Problem(`Visits can be changed here until ${h} hours before. Please contact the salon.`, 409, 'too_late')

publicRoutes.post('/v/:token/cancel', async (c) => {
  await limit(c.env.LIMIT_IP, `visit:${ip(c)}`)
  const out = await change(c, async (tx) => {
    await lockCalendar(tx)
    const v = await byToken(tx, c.req.param('token'))
    const set = await getSettings(tx)
    if (v.status === 'cancelled') return v
    if (!canChange(v, set.changeWindowHours)) throw tooLate(set.changeWindowHours)
    await tx.update(visits).set({ status: 'cancelled', cancelledAt: new Date(), cancelledBy: 'client' }).where(eq(visits.id, v.id))
    await audit(tx, { id: c.get('me')?.id ?? null, name: v.name }, 'cancelled', brief(v), v.id)
    await tell(c, tx, [...(await staffUsers(tx, v)), ...(await deskUsers(tx))], { title: 'Client cancelled', body: `${v.name}: ${brief(v)}. The time is free again.`, link: '/' })
    return { ...v, status: 'cancelled' as const }
  })
  return c.json(forClient(out))
})
publicRoutes.post('/v/:token/move', async (c) => {
  await limit(c.env.LIMIT_IP, `visit:${ip(c)}`)
  const b = await body(c, z.object({ date: DateStr, start: Minute }))
  const out = await change(c, async (tx) => {
    await lockCalendar(tx)
    const v = await byToken(tx, c.req.param('token'))
    const set = await getSettings(tx)
    if (!canChange(v, set.changeWindowHours)) throw tooLate(set.changeWindowHours)
    const before = new Set(await staffUsers(tx, v))
    await moveVisit(tx, set, v, b.date, b.start)
    const n = (await oneVisit(tx, v.id))!
    await audit(tx, { id: c.get('me')?.id ?? null, name: v.name }, 'moved', `${brief(v)} to ${brief(n)}`, v.id)
    await tell(c, tx, [...before, ...(await staffUsers(tx, n)), ...(await deskUsers(tx))], { title: 'Client changed the time', body: `${n.name}: ${brief(n)}`, link: '/' })
    return n
  })
  return c.json(forClient(out))
})
publicRoutes.post('/v/:token/photo', async (c) => {
  await limit(c.env.LIMIT_BOOK, `photo:${ip(c)}`)
  const v = await byToken(c.get('db'), c.req.param('token'))
  if (!['requested', 'confirmed'].includes(v.status)) throw new Problem('Photos can be added until the visit starts.', 409)
  return c.json(await change(c, (tx) => storePhoto(c, tx, { clientId: v.clientId, visitId: v.id, kind: 'request', max: 3 })), 201)
})

/* ---- accounts ---- */
const asCookie = async (c: Ctx, phone: string, password: string) => {
  const res = await c.get('auth').api.signInPhoneNumber({ body: { phoneNumber: phone, password }, headers: c.req.raw.headers, asResponse: true })
  if (!res.ok) throw new Problem('The phone number or password isn’t right.', 401, 'wrong_login')
  for (const ck of res.headers.getSetCookie()) c.header('Set-Cookie', ck, { append: true })
}
publicRoutes.post('/login', async (c) => {
  const b = await body(c, z.object({ phone: Phone, password: z.string().min(1, 'Please enter your password.').max(128) }))
  await limit(c.env.LIMIT_LOGIN, `login:${b.phone}`)
  await limit(c.env.LIMIT_IP, `login:${ip(c)}`)
  const [u] = await c.get('db').select().from(user).where(eq(user.phoneNumber, b.phone))
  if (u && !u.active) throw new Problem('This account is switched off. Please ask the salon.', 403, 'inactive')
  await asCookie(c, b.phone, b.password)
  return c.json({ role: u?.role })
})
publicRoutes.post('/logout', async (c) => {
  const res = await c.get('auth').api.signOut({ headers: c.req.raw.headers, asResponse: true })
  for (const ck of res.headers.getSetCookie()) c.header('Set-Cookie', ck, { append: true })
  return c.json({ ok: true })
})
publicRoutes.post('/signup', async (c) => {
  await limit(c.env.LIMIT_BOOK, `signup:${ip(c)}`)
  const b = await body(c, z.object({ name: Name, phone: Phone, password: z.string().max(128), locale: z.enum(['en', 'my']).default('en'), token: z.string().max(80).optional() }))
  goodPassword(b.password, b.phone)
  await change(c, async (tx) => {
    const [taken] = await tx.select({ id: user.id }).from(user).where(eq(user.phoneNumber, b.phone))
    if (taken) throw new Problem('This number already has an account. Sign in, or ask the salon for a new password link.', 409, 'has_account')
    const id = await createUser(tx, c.get('auth'), { name: b.name, phone: b.phone, role: 'client', password: b.password, locale: b.locale })
    const [old] = await tx.select().from(clients).where(and(eq(clients.phone, b.phone), isNull(clients.duplicateOf)))
    if (!old) { await tx.insert(clients).values({ name: b.name, phone: b.phone, userId: id, locale: b.locale }); return }
    // A phone number alone doesn't prove who someone is. Only link past visits when they hold the link to the one visit there is.
    const past = await tx.select({ token: visits.token }).from(visits).where(eq(visits.clientId, old.id)).limit(2)
    if (!old.userId && !old.phoneVerifiedAt && past.length === 1 && b.token && past[0]!.token === b.token)
      await tx.update(clients).set({ userId: id, name: b.name, locale: b.locale }).where(eq(clients.id, old.id))
    else await tx.insert(clients).values({ name: b.name, phone: b.phone, userId: id, locale: b.locale, duplicateOf: old.id })
  })
  await asCookie(c, b.phone, b.password)
  return c.json({ role: 'client' }, 201)
})
publicRoutes.get('/access/:token', async (c) => {
  await limit(c.env.LIMIT_IP, `access:${ip(c)}`)
  const { link, user: u } = await findAccessLink(c.get('db'), c.req.param('token'))
  return c.json({ name: u.name, kind: link.kind, needsPhone: !u.phoneNumber })
})
publicRoutes.post('/access/:token', async (c) => {
  await limit(c.env.LIMIT_IP, `access:${ip(c)}`)
  const b = await body(c, z.object({ password: z.string().max(128), phone: z.string().max(40).optional() }))
  const token = c.req.param('token')
  const u = await change(c, async (tx) => {
    const { user: u } = await findAccessLink(tx, token)
    const phone = u.phoneNumber ?? Phone.parse(b.phone ?? '')
    goodPassword(b.password, phone)
    if (!u.phoneNumber) await tx.update(user).set({ phoneNumber: phone, phoneNumberVerified: true }).where(eq(user.id, u.id))
    await setPassword(tx, c.get('auth'), u.id, b.password)
    await tx.update(accessLinks).set({ usedAt: new Date() }).where(eq(accessLinks.tokenHash, await hashToken(token)))
    await audit(tx, { id: u.id, name: u.name }, 'chose a new password')
    return { role: u.role, phone }
  })
  await asCookie(c, u.phone, b.password)
  return c.json({ role: u.role })
})
publicRoutes.post('/password', async (c) => {
  const me = signedIn(c)
  const b = await body(c, z.object({ current: z.string().max(128), next: z.string().max(128) }))
  await limit(c.env.LIMIT_LOGIN, `password:${me.id}`)
  goodPassword(b.next, me.phone)
  const res = await c.get('auth').api.changePassword({ body: { currentPassword: b.current, newPassword: b.next, revokeOtherSessions: true }, headers: c.req.raw.headers, asResponse: true })
  if (!res.ok) throw new Problem('Your current password isn’t right.', 400)
  for (const ck of res.headers.getSetCookie()) c.header('Set-Cookie', ck, { append: true })
  return c.json({ ok: true })
})
publicRoutes.get('/me', (c) => c.json(c.get('me')))

