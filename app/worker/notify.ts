import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import type { Visit } from '../shared/types.ts'
import { hm, longDate, type Locale } from '../shared/time.ts'
import type { Tx } from './db.ts'
import { alerts, auditLog, clients, pushSubs, staff, user } from './schema.ts'

export interface Note { title: string; body: string; link: string }

const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
const text = (s: string) => new TextEncoder().encode(s)

/** Signs in to a browser's push service (VAPID). The key is a private JWK. */
export async function vapidHeader(endpoint: string, privateJwk: string, publicKey: string, contact: string) {
  const key = await crypto.subtle.importKey('jwk', JSON.parse(privateJwk) as JsonWebKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const head = `${b64u(text(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))}.${b64u(text(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact })))}`
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(head))
  return `vapid t=${head}.${b64u(sig)}, k=${publicKey}`
}

/** Saves alerts and returns a job that wakes those phones. The push carries no content: the phone asks us what is new. */
export async function notify(db: Tx, env: Pick<Env, 'VAPID_PRIVATE_KEY' | 'VAPID_PUBLIC_KEY'>, origin: string, userIds: (string | null | undefined)[], note: Note | ((l: Locale) => Note)) {
  const ids = [...new Set(userIds.filter((x): x is string => !!x))]
  if (!ids.length) return async () => {}
  const people = await db.select({ id: user.id, locale: user.locale }).from(user).where(and(inArray(user.id, ids), eq(user.active, true)))
  if (!people.length) return async () => {}
  await db.insert(alerts).values(people.map((p) => ({ userId: p.id, ...(typeof note === 'function' ? note(p.locale) : note) })))
  const subs = await db.select().from(pushSubs).where(inArray(pushSubs.userId, people.map((p) => p.id)))
  return async () => {
    if (!env.VAPID_PRIVATE_KEY?.startsWith('{')) return
    await Promise.allSettled(subs.map(async (s) => {
      const Authorization = await vapidHeader(s.endpoint, env.VAPID_PRIVATE_KEY, env.VAPID_PUBLIC_KEY, origin)
      const r = await fetch(s.endpoint, { method: 'POST', headers: { Authorization, TTL: '86400', 'Content-Length': '0' } })
      if (r.status === 404 || r.status === 410) await db.delete(pushSubs).where(eq(pushSubs.endpoint, s.endpoint))
      else if (!r.ok) console.warn(JSON.stringify({ event: 'push_failed', status: r.status }))
    }))
  }
}

export const deskUsers = async (db: Tx) => {
  const rows = await db.select({ id: user.id, role: user.role }).from(user).where(and(inArray(user.role, ['desk', 'owner']), eq(user.active, true)))
  const desk = rows.filter((r) => r.role === 'desk')
  return (desk.length ? desk : rows).map((r) => r.id)
}
export const staffUsers = async (db: Tx, v: Visit) =>
  (await db.select({ id: staff.userId }).from(staff).where(inArray(staff.id, v.items.map((i) => i.staffId)))).map((r) => r.id)
export const clientUser = async (db: Tx, clientId: string) => (await db.select({ id: clients.userId }).from(clients).where(eq(clients.id, clientId)))[0]?.id

export const latestAlerts = (db: Tx, userId: string, unreadOnly = false, limit = 30) =>
  db.select().from(alerts).where(and(eq(alerts.userId, userId), unreadOnly ? isNull(alerts.readAt) : undefined)).orderBy(desc(alerts.createdAt)).limit(limit)

/** Short text for alerts. Private services are never named. */
export const brief = (v: Visit) =>
  `${v.items.some((i) => i.discreet) ? 'Private service' : v.items.map((i) => i.service + (i.consult ? ' consultation' : '')).join(', ')}, ${longDate(v.date, 'en')} ${hm(v.start)}`

const CLIENT = {
  en: { confirmed: ['You’re booked', 'Your visit on {t} is confirmed.'], moved: ['Your visit was moved', 'New time: {t}.'], cancelled: ['Visit cancelled', 'Your visit on {t} was cancelled. You can choose another time.'], declined: ['Please choose another time', 'Sorry, {t} isn’t possible.'], remind: ['See you tomorrow', '{t}. Tell us today if you can’t come.'], return: ['Time for your next visit', 'Choose a time that suits you.'] },
  my: { confirmed: ['ချိန်းဆိုမှု အတည်ပြုပြီးပါပြီ', '{t}'], moved: ['ချိန်းဆိုချိန် ပြောင်းထားပါသည်', 'အချိန်အသစ် {t}'], cancelled: ['ချိန်းဆိုမှု ပယ်ဖျက်ပြီးပါပြီ', '{t}'], declined: ['အခြားအချိန် ရွေးပေးပါ', '{t} တွင် မအားပါ။'], remind: ['မနက်ဖြန် တွေ့ကြမယ်', '{t}'], return: ['ပြန်လည်လာရောက်ရန် အချိန်တန်ပါပြီ', 'အချိန် ရွေးပါ။'] },
} as const
export type ClientNews = keyof (typeof CLIENT)['en']
export const clientNote = (kind: ClientNews, v: Visit | null) => (l: Locale): Note => {
  const [title, body] = CLIENT[l][kind]
  const t = v ? (l === 'my' ? `${longDate(v.date, l)} ${hm(v.start)} နာရီ` : `${longDate(v.date, l)} at ${hm(v.start)}`) : ''
  return { title, body: body.replace('{t}', t), link: kind === 'return' ? '/' : '/visits' }
}

export const audit = (db: Tx, by: { id: string | null; name: string }, action: string, target = '', visitId: string | null = null) =>
  db.insert(auditLog).values({ actor: by.name, actorId: by.id, action, target, visitId })
