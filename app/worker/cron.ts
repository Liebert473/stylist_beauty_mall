import { and, eq, gte, isNull, lt, lte } from 'drizzle-orm'
import { addDays, at, dateOf } from '../shared/time.ts'
import { getSettings, loadVisits, lockCalendar } from './booking.ts'
import { loadFollowUps } from './clients.ts'
import type { Db } from './db.ts'
import { audit, brief, clientNote, clientUser, deskUsers, notify } from './notify.ts'
import { accessLinks, alerts, followUps, session, visits } from './schema.ts'

type Keys = Pick<Env, 'VAPID_PRIVATE_KEY' | 'VAPID_PUBLIC_KEY'>
const SYSTEM = { id: null, name: 'Automatic' }

/** Every 15 minutes: nudge the desk about slow requests, and free the time of requests nobody answered. */
export async function sweep(db: Db, env: Keys, origin: string, now = new Date()): Promise<number> {
  const jobs: (() => Promise<void>)[] = []
  const n = await db.transaction(async (tx) => {
    await lockCalendar(tx)
    const old = await loadVisits(tx, and(eq(visits.status, 'requested'), lte(visits.startsAt, now)))
    for (const v of old) {
      await tx.update(visits).set({ status: 'cancelled', cancelledAt: now, cancelledBy: 'expired' }).where(eq(visits.id, v.id))
      await audit(tx, SYSTEM, 'closed an unanswered request', `${v.name}, ${brief(v)}`, v.id)
      jobs.push(await notify(tx, env, origin, [await clientUser(tx, v.clientId)], clientNote('declined', v)))
    }
    const set = await getSettings(tx)
    const due = new Date(now.getTime() - set.replyMinutes * 60_000)
    const slow = await loadVisits(tx, and(eq(visits.status, 'requested'), lte(visits.createdAt, due), gte(visits.createdAt, new Date(due.getTime() - 15 * 60_000))))
    if (slow.length) jobs.push(await notify(tx, env, origin, await deskUsers(tx), { title: slow.length === 1 ? 'A request is still waiting' : `${slow.length} requests are still waiting`, body: slow.map((v) => v.name).join(', '), link: '/desk' }))
    return old.length
  })
  await Promise.all(jobs.map((j) => j()))
  return n
}

/** Every morning at nine: tomorrow's clients, people due back, and old records nobody needs. */
export async function morning(db: Db, env: Keys, origin: string, now = new Date()) {
  const today = dateOf(now)
  const jobs: (() => Promise<void>)[] = []
  const tomorrow = await loadVisits(db, and(eq(visits.status, 'confirmed'), gte(visits.startsAt, at(addDays(today, 1), 0)), lt(visits.startsAt, at(addDays(today, 2), 0))))
  for (const v of tomorrow) jobs.push(await notify(db, env, origin, [await clientUser(db, v.clientId)], clientNote('remind', v)))
  const due = await loadFollowUps(db, and(eq(followUps.dueOn, today), isNull(followUps.sentAt)))
  for (const id of new Set(due.map((f) => f.clientId))) jobs.push(await notify(db, env, origin, [await clientUser(db, id)], clientNote('return', null)))
  if (tomorrow.length || due.length)
    jobs.push(await notify(db, env, origin, await deskUsers(db), { title: 'Today’s messages', body: `${tomorrow.length} reminder${tomorrow.length === 1 ? '' : 's'} for tomorrow, ${due.length} client${due.length === 1 ? '' : 's'} due back`, link: '/desk' }))
  await db.delete(session).where(lt(session.expiresAt, now))
  await db.delete(accessLinks).where(lt(accessLinks.expiresAt, now))
  await db.delete(alerts).where(lt(alerts.createdAt, new Date(now.getTime() - 60 * 86_400_000)))
  await Promise.all(jobs.map((j) => j()))
  return { tomorrow: tomorrow.length, due: due.length }
}
