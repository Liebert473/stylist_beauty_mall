import { and, asc, desc, eq, ne, type SQL } from 'drizzle-orm'
import type { ClientCard, FollowUp } from '../shared/types.ts'
import { loadVisits } from './booking.ts'
import { must, Problem, type Tx } from './db.ts'
import { photoRef } from './photos.ts'
import { clients, followUps, messages, photos, services, staff, user, visits } from './schema.ts'

export async function loadFollowUps(db: Tx, where: SQL | undefined): Promise<FollowUp[]> {
  const rows = await db.select({ f: followUps, c: clients, s: services, p: staff }).from(followUps)
    .innerJoin(clients, eq(clients.id, followUps.clientId)).innerJoin(services, eq(services.id, followUps.serviceId)).innerJoin(staff, eq(staff.id, followUps.staffId))
    .where(and(eq(followUps.status, 'open'), where)).orderBy(asc(followUps.dueOn)).limit(200)
  return rows.map(({ f, c, s, p }) => ({
    id: f.id, clientId: c.id, name: c.name, phone: c.phone, serviceId: s.id, service: s.name, serviceMy: s.nameMy, discreet: s.discreet, staffId: p.id, staff: p.name, staffMy: p.nameMy,
    dueOn: f.dueOn, weeks: f.weeks, sentAt: f.sentAt?.toISOString() ?? null, locale: c.locale,
  }))
}

export async function clientCard(db: Tx, id: string, o: { phones: boolean }): Promise<ClientCard> {
  const c = must((await db.select().from(clients).where(eq(clients.id, id)))[0], 'That client no longer exists.')
  const list = await loadVisits(db, eq(visits.clientId, id), { newest: true, limit: 40 })
  const pics = await db.select().from(photos).where(eq(photos.clientId, id)).orderBy(desc(photos.createdAt)).limit(24)
  const main = c.duplicateOf ? (await db.select({ id: clients.id, name: clients.name }).from(clients).where(eq(clients.id, c.duplicateOf)))[0] : undefined
  const dups = await db.select({ id: clients.id, name: clients.name }).from(clients).where(eq(clients.duplicateOf, id))
  return {
    id: c.id, name: c.name, phone: o.phones ? c.phone : null, verified: !!c.phoneVerifiedAt, hasAccount: !!c.userId, allergies: c.allergies, preferences: c.preferences,
    deskNote: o.phones ? c.deskNote : '', noShows: list.filter((v) => v.status === 'no_show').length,
    visits: o.phones ? list : list.map((v) => ({ ...v, phone: null, token: '', payment: null })), photos: pics.map(photoRef), duplicate: main ?? null, duplicates: dups,
  }
}

/** Joins a second record into the main one, after front desk has checked in person that it is the same client. */
export async function mergeClients(tx: Tx, mainId: string, dupId: string) {
  const main = must((await tx.select().from(clients).where(eq(clients.id, mainId)))[0])
  const dup = must((await tx.select().from(clients).where(eq(clients.id, dupId)))[0])
  if (main.id === dup.id || main.duplicateOf) throw new Problem('Choose the older record to keep.')
  if (main.userId && dup.userId) throw new Problem('Both records have their own login. Reset the older login instead.', 409)
  await tx.update(clients).set({ duplicateOf: main.id }).where(eq(clients.duplicateOf, dup.id))
  await tx.update(visits).set({ clientId: main.id }).where(eq(visits.clientId, dup.id))
  await tx.update(photos).set({ clientId: main.id }).where(eq(photos.clientId, dup.id))
  await tx.update(followUps).set({ clientId: main.id }).where(eq(followUps.clientId, dup.id))
  await tx.update(messages).set({ clientId: main.id }).where(eq(messages.clientId, dup.id))
  await tx.delete(clients).where(and(eq(clients.id, dup.id), ne(clients.id, main.id)))
  const join = (a: string, b: string) => (b && !a.includes(b) ? [a, b].filter(Boolean).join('. ') : a)
  await tx.update(clients).set({
    userId: main.userId ?? dup.userId, phone: main.phone ?? dup.phone, phoneVerifiedAt: new Date(), locale: dup.userId ? dup.locale : main.locale,
    allergies: join(main.allergies, dup.allergies), preferences: join(main.preferences, dup.preferences), deskNote: join(main.deskNote, dup.deskNote),
  }).where(eq(clients.id, main.id))
  const uid = main.userId ?? dup.userId
  if (uid) await tx.update(user).set({ phoneNumberVerified: true }).where(eq(user.id, uid))
}
export async function verifyPhone(tx: Tx, clientId: string) {
  const [c] = await tx.update(clients).set({ phoneVerifiedAt: new Date() }).where(eq(clients.id, clientId)).returning()
  if (c?.userId) await tx.update(user).set({ phoneNumberVerified: true }).where(eq(user.id, c.userId))
}
