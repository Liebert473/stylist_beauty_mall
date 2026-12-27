import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { beforeAll, describe, expect, it } from 'vitest'
import { visitMessage } from '../../shared/messages.ts'
import { morning, sweep } from '../../worker/cron.ts'
import { vapidHeader } from '../../worker/notify.ts'
import * as schema from '../../worker/schema.ts'
import { crew, day, gel, PASS, Person, phone, query, S, signUp, URL_ } from './helpers.ts'

let t: Awaited<ReturnType<typeof crew>>
beforeAll(async () => { t = await crew(); await query(`update visits set status = 'cancelled'`) })
const e164 = (p: string) => '+95' + p.slice(1)
const status = async (p: Person, m: string, path: string, b?: unknown) => (await p.raw(m, path, b)).status

describe('accounts', () => {
  it('signs up, signs out and signs in again however the number is typed', async () => {
    const p = await signUp()
    expect(await p.get('/me')).toMatchObject({ name: 'Ma Su Su', role: 'client', verified: false })
    await p.post('/logout')
    expect(await p.get('/me')).toBeNull()
    await p.post('/login', { phone: '+95 ' + p.phone.slice(1), password: PASS })
    expect((await p.get('/me')).name).toBe('Ma Su Su')
    expect(await status(new Person(), 'POST', '/login', { phone: p.phone, password: 'wrong-password' })).toBe(401)
    expect(await status(new Person(), 'POST', '/signup', { name: 'Copy', phone: p.phone, password: PASS })).toBe(409)
  })
  it('refuses weak passwords and stores only a hash', async () => {
    const ph = phone()
    for (const password of ['short', '12345678', 'aaaaaaaaaa', ph]) expect(await status(new Person(), 'POST', '/signup', { name: 'Ma Weak', phone: ph, password }), password).toBe(400)
    const p = await signUp()
    const [row] = await query('select a.password from account a join "user" u on u.id = a.user_id where u.phone_number = $1', [e164(p.phone)])
    expect(row.password).not.toContain(PASS)
    expect(row.password.length).toBeGreaterThan(80)
  })
  it('slows down password guessing', async () => {
    const p = await signUp()
    const codes: number[] = []
    for (let i = 0; i < 12; i++) codes.push(await status(new Person(), 'POST', '/login', { phone: p.phone, password: 'guess-' + i + '-xyz' }))
    expect(codes).toContain(429)
  })
  it('doesn’t show past visits to someone who only knows the phone number', async () => {
    const ph = phone()
    const v = await t.desk.post('/desk/book', { name: 'Daw Real', phone: ph, items: gel(), date: day(2), start: 600 })
    const thief = new Person()
    await thief.post('/signup', { name: 'Someone', phone: ph, password: PASS })
    expect((await thief.get('/me/home')).next).toEqual([])
    const dup = (await t.desk.get('/desk/todo')).duplicates.find((d: any) => d.name === 'Someone')
    expect(dup.mainId).toBe(v.clientId)
    // Front desk checks in person, then joins the records.
    await t.desk.post(`/desk/clients/${v.clientId}/merge`, { duplicateId: dup.id })
    expect((await thief.get('/me/home')).next.map((x: any) => x.id)).toEqual([v.id])
  })
  it('keeps a guest’s own booking when they create an account from it', async () => {
    const ph = phone(); const g = new Person()
    const v = await g.post('/book', { items: gel(), date: day(3), start: 600, name: 'Ma Guest', phone: ph })
    await g.post('/signup', { name: 'Ma Guest', phone: ph, password: PASS, token: v.token })
    expect((await g.get('/me/home')).next.map((x: any) => x.id)).toEqual([v.id])
  })
  it('resets a password with a link that works once and signs out old phones', async () => {
    const p = await signUp()
    const [c] = await query('select id from clients where phone = $1', [e164(p.phone)])
    const { token } = await t.desk.post(`/desk/clients/${c.id}/reset`)
    expect(await p.get('/me')).toBeNull()
    const q = new Person()
    expect(await q.get(`/access/${token}`)).toMatchObject({ kind: 'reset', needsPhone: false })
    await q.post(`/access/${token}`, { password: 'new-golden-comb-8' })
    expect((await q.get('/me')).name).toBe('Ma Su Su')
    expect(await status(new Person(), 'POST', `/access/${token}`, { password: 'another-pass-9' })).toBe(404)
    expect(await status(new Person(), 'POST', '/login', { phone: p.phone, password: PASS })).toBe(401)
  })
  it('switches off a staff login at once', async () => {
    const ph = phone()
    const { token } = await t.owner.post('/owner/logins', { name: 'Temp', phone: ph, role: 'desk' })
    const temp = new Person(); await temp.post(`/access/${token}`, { password: PASS })
    expect(await status(temp, 'GET', '/desk/todo')).toBe(200)
    const id = (await temp.get('/me')).id
    const { token: unused } = await t.owner.post('/owner/logins', { name: 'Not yet', phone: phone(), role: 'desk' })
    expect(unused).toBeTruthy()
    const { logins } = await t.owner.get('/owner/setup')
    expect(['Temp', 'Not yet'].map((n) => logins.find((l: any) => l.name === n).ready)).toEqual([true, false])
    await t.owner.post(`/owner/logins/${id}/active`, { active: false })
    expect(await status(temp, 'GET', '/desk/todo')).toBe(401)
    expect(await status(new Person(), 'POST', '/login', { phone: ph, password: PASS })).toBe(403)
  })
  it('refuses actions started from another website', async () => {
    expect((await t.owner.raw('PUT', '/owner/settings', {}, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await t.owner.raw('POST', '/logout', {}, { origin: URL_ })).status).toBe(200)
    t = await crew()
  })
})

describe('who can see and do what', () => {
  it('keeps every staff route closed to clients, guests and the wrong role', async () => {
    const client = await signUp(); const guest = new Person()
    const v = await t.desk.post('/desk/book', { name: 'Ma Wall', phone: phone(), items: gel(), date: day(4), start: 600 })
    const desk = [['GET', '/desk/day'], ['GET', '/desk/todo'], ['GET', '/desk/clients'], ['GET', `/desk/clients/${v.clientId}`], ['POST', '/desk/book'], ['POST', '/desk/block'], ['POST', `/desk/clients/${v.clientId}/reset`]] as const
    const owner = [['GET', '/owner/setup'], ['GET', '/owner/reports'], ['GET', '/owner/log'], ['PUT', '/owner/settings'], ['POST', '/owner/services'], ['POST', '/owner/staff'], ['POST', '/owner/logins'], ['POST', '/owner/import']] as const
    const visit = [['GET', ''], ['POST', '/accept'], ['POST', '/cancel'], ['POST', '/arrived'], ['POST', '/checkout'], ['POST', '/move']] as const
    for (const [m, p] of [...desk, ...owner, ...visit.map(([m, p]) => [m, `/visits/${v.id}${p}`] as const), ['GET', '/team/day'], ['GET', '/live']] as const) {
      const b = m === 'GET' ? undefined : { amount: 1, method: 'Cash', date: day(5), start: 600 }
      expect(await status(guest, m, p, b), `guest ${m} ${p}`).toBe(401)
      expect(await status(client, m, p, b), `client ${m} ${p}`).toBe(403)
    }
    for (const [m, p] of [...desk, ...owner]) expect(await status(t.ei, m, p, m === 'GET' ? undefined : {}), `stylist ${m} ${p}`).toBe(403)
    for (const [m, p] of owner) expect(await status(t.desk, m, p, m === 'GET' ? undefined : {}), `desk ${m} ${p}`).toBe(403)
    // A colleague can't open someone else's client; the right stylist can't cancel, move or take payment.
    expect(await status(t.hnin, 'GET', `/visits/${v.id}`)).toBe(403)
    expect(await status(t.ei, 'POST', `/visits/${v.id}/cancel`, {})).toBe(403)
    expect(await status(t.ei, 'POST', `/visits/${v.id}/move`, { date: day(5), start: 600 })).toBe(403)
    expect(await status(t.desk, 'POST', `/visits/${v.id}/void-payment`, { reason: 'because' })).toBe(403)
  })
  it('hides phone numbers, links and payments from stylists unless the owner allows it', async () => {
    const ph = phone()
    const v = await t.desk.post('/desk/book', { name: 'Ma Hidden', phone: ph, items: gel(), date: day(5), start: 600 })
    const seen = JSON.stringify([await t.ei.get(`/visits/${v.id}`), await t.ei.get(`/team/day?date=${day(5)}`)])
    expect(seen).toContain('Ma Hidden')
    expect(seen).not.toContain(ph.slice(2))
    expect(seen).not.toContain(v.token)
    const { settings } = await t.owner.get('/owner/setup')
    await t.owner.do('PUT', '/owner/settings', { ...settings, stylistsSeePhones: true })
    expect((await t.ei.get(`/visits/${v.id}`)).visit.phone).toBe(e164(ph))
    await t.owner.do('PUT', '/owner/settings', settings)
  })
  it('never names a private service in a message or alert', async () => {
    const v = await t.desk.post('/desk/book', { name: 'Ma Quiet', phone: phone(), items: [{ serviceId: 'privatewax', staffId: S.hnin }], date: day(5), start: 600 })
    for (const l of ['en', 'my'] as const) for (const k of ['confirm', 'remind', 'moved', 'cancelled'] as const) expect(visitMessage(k, { ...v, clientLocale: l }, 'x', 'Salon')).not.toMatch(/wax|private|ဝက်စ်|ကိုယ်ရေး/i)
    expect((await t.hnin.get('/alerts'))[0].body).toContain('Private service')
    expect(JSON.stringify(await t.owner.get('/owner/log'))).not.toContain('ladies')
  })
  it('keeps client photos private', async () => {
    const p = await signUp('Ma Photo')
    const v = await p.post('/book', { items: gel(), date: day(6), start: 600 })
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    const pic = await p.post(`/v/${v.token}/photo`, jpg)
    const path = pic.url.replace('/api', '')
    expect([await status(p, 'GET', path), await status(t.ei, 'GET', path), await status(t.desk, 'GET', path)]).toEqual([200, 200, 200])
    expect([await status(t.hnin, 'GET', path), await status(await signUp(), 'GET', path), await status(new Person(), 'GET', path)]).toEqual([404, 404, 401])
    expect((await p.raw('POST', `/v/${v.token}/photo`, new TextEncoder().encode('<script>alert(1)</script>'))).status).toBe(400)
  })
  it('only accepts real push services', async () => {
    const p = await signUp()
    expect(await status(p, 'POST', '/push', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc' })).toBe(200)
    for (const e of ['https://evil.example/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'http://169.254.169.254/']) expect(await status(p, 'POST', '/push', { endpoint: e }), e).toBe(400)
  })
})

describe('owner tools', () => {
  it('changes a price, a person’s hours and the rules, and records who did it', async () => {
    const cat = await t.owner.get('/catalog')
    const g = cat.services.find((s: any) => s.id === 'gel')
    await t.owner.post('/owner/services', { ...g, price: 35000 })
    expect((await new Person().get('/catalog')).services.find((s: any) => s.id === 'gel').price).toBe(35000)
    const { staff } = await t.owner.get('/owner/setup')
    const ei = staff.find((s: any) => s.id === S.ei)
    await t.owner.post('/owner/staff', { ...ei, hours: [{ weekday: 1, start: 600, end: 720 }] })
    const week = await new Person().post('/slots', { items: gel(), from: day(1), days: 7 })
    expect(week.filter((d: any) => d.starts.length)).toHaveLength(1)
    await t.owner.post('/owner/staff', ei)
    expect((await t.owner.get('/owner/log')).map((l: any) => l.target)).toContain('Gel colour, price 30,000 to 35,000 Ks')
  })
  it('hides prices from clients when the owner wants', async () => {
    const { settings } = await t.owner.get('/owner/setup')
    await t.owner.do('PUT', '/owner/settings', { ...settings, showPrices: false })
    expect((await new Person().get('/catalog')).services.every((s: any) => s.price === 0)).toBe(true)
    expect((await t.desk.get('/catalog')).services.some((s: any) => s.price > 0)).toBe(true)
    await t.owner.do('PUT', '/owner/settings', settings)
  })
  it('imports regular clients once', async () => {
    const a = phone(); const rows = [{ name: 'Daw Import', phone: a }, { name: 'Again', phone: a }, { name: 'Bad', phone: '123' }]
    expect(await t.owner.post('/owner/import', { rows })).toEqual({ added: 1, known: 0, bad: ['Bad 123'] })
    expect(await t.owner.post('/owner/import', { rows })).toMatchObject({ added: 0, known: 1 })
  })
  it('counts the five numbers correctly', async () => {
    await query(`delete from payments; delete from follow_ups; delete from photos; delete from messages; delete from visits`)
    const [c1, c2, c3] = (await query(`insert into clients (name) values ('R1'),('R2'),('R3') returning id`)).map((r) => r.id)
    // d = days ago; made = days ago it was booked
    const add = async (c: string, d: number, st: string, src = 'online', made = d + 1, price = 10000) => {
      const [v] = await query(`insert into visits (client_id, booked_name, status, source, starts_at, ends_at, token, created_at) values ($1,'x',$2,$3, now() - $4 * interval '1 day', now() - $4 * interval '1 day' + interval '1 hour', gen_random_uuid()::text, now() - $5 * interval '1 day') returning id`, [c, st, src, d, made])
      await query(`insert into visit_items (visit_id, seq, service_id, staff_id, starts_at, ends_at, price, holds) select id, 0, 'gel', $2, starts_at, ends_at, $3, status not in ('cancelled','no_show') from visits where id = $1`, [v.id, S.ei, price])
      if (st === 'done') await query(`insert into payments (visit_id, amount, method, created_by) values ($1, $2, 'Cash', 'x')`, [v.id, price])
    }
    await add(c1, 120, 'done'); await add(c1, 100, 'done', 'phone', 120) // rebooked the same day, and back within 90 days
    await add(c2, 110, 'done', 'walkin') // never came back
    await add(c3, 105, 'no_show')
    await add(c3, 104, 'cancelled')
    const r = (await t.owner.get(`/owner/reports?from=${day(-130)}&to=${day(-91)}`)).all
    expect(r).toMatchObject({ visits: 3, rebooked: 1, back90: 1, back90Of: 3, noShows: 1, noShowOf: 4, online: 2, booked: 3, amount: 30000 })
    expect(r.chair).toBeCloseTo((3 * 60) / (40 * 4 * 1440), 4)
    const own = (await t.owner.get(`/owner/reports?from=${day(-130)}&to=${day(-91)}`)).staff
    expect(own).toHaveLength(1)
    expect(own[0].name).toBe('Ma Ei Ei')
  })
})

describe('scheduled jobs', () => {
  const run = async <T>(fn: (db: any) => Promise<T>) => { const c = new pg.Client((process.env.LOCAL_PG ?? 'postgres://postgres:x@localhost:5433') + '/stylist_test'); await c.connect(); try { return await fn(drizzle(c, { schema })) } finally { await c.end() } }
  const keys = { VAPID_PRIVATE_KEY: '', VAPID_PUBLIC_KEY: '' }
  it('frees the time of a request nobody answered', async () => {
    const v = await new Person().post('/book', { items: gel(), date: day(1), start: 600, name: 'Ma Wait', phone: phone() })
    expect(await run((db) => sweep(db, keys, URL_))).toBe(0)
    expect(await run((db) => sweep(db, keys, URL_, new Date(Date.now() + 3 * 86_400_000)))).toBe(1)
    expect(await query('select status, cancelled_by from visits where id = $1', [v.id])).toEqual([{ status: 'cancelled', cancelled_by: 'expired' }])
    expect(await query('select holds from visit_items where visit_id = $1', [v.id])).toEqual([{ holds: false }])
  })
  it('reminds tomorrow’s clients', async () => {
    const p = await signUp()
    await query('update clients set phone_verified_at = now() where phone = $1', [e164(p.phone)])
    await p.post('/book', { items: gel(), date: day(1), start: 700 })
    expect((await run((db) => morning(db, keys, URL_))).tomorrow).toBeGreaterThan(0)
    expect((await p.get('/alerts')).map((a: any) => a.title)).toContain('See you tomorrow')
  })
  it('signs push requests the way browsers require', async () => {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
    const jwk = JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey))
    const [, tok] = /t=([^,]+), k=PUB/.exec(await vapidHeader('https://fcm.googleapis.com/fcm/send/x', jwk, 'PUB', 'https://a.example'))!
    const [h, b, s] = tok!.split('.')
    expect(JSON.parse(Buffer.from(b!, 'base64url').toString()).aud).toBe('https://fcm.googleapis.com')
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, Buffer.from(s!, 'base64url'), new TextEncoder().encode(`${h}.${b}`))).toBe(true)
  })
})

describe('live board', () => {
  it('tells open staff screens as soon as something changes', async () => {
    const { default: WS } = await import('ws').catch(() => ({ default: null as any }))
    const ws = WS ? new WS(`${URL_.replace('http', 'ws')}/api/live`, { headers: { cookie: t.desk.cookie, origin: URL_ } }) : new (WebSocket as any)(`${URL_.replace('http', 'ws')}/api/live`, { headers: { cookie: t.desk.cookie, origin: URL_ } })
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
    const got = new Promise((ok) => { ws.onmessage = (e: any) => ok(String(e.data)) })
    await new Person().post('/book', { items: gel(), date: day(7), start: 600, name: 'Ma Live', phone: phone() })
    expect(await Promise.race([got, new Promise((r) => setTimeout(() => r('nothing'), 4000))])).toBe('changed')
    ws.close()
  })
})
