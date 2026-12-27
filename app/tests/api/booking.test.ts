import { beforeAll, describe, expect, it } from 'vitest'
import { crew, day, gel, nowMin, Person, phone, query, S, signUp, today } from './helpers.ts'

let t: Awaited<ReturnType<typeof crew>>
beforeAll(async () => { t = await crew() })
const guest = (o = {}) => ({ items: gel(), date: day(2), start: 600, name: 'Ma Yu Yu', phone: phone(), ...o })
/** A returning client: verified, so bookings are instant. */
const regular = async (name = 'Ma Su Su') => {
  const p = await signUp(name)
  await query('update clients set phone_verified_at = now() where user_id = (select id from "user" where phone_number = $1)', ['+95' + p.phone.slice(1)])
  return p
}
/** A visit that is happening now, added by front desk. */
const walkIn = async (o = {}) => t.desk.post('/desk/book', { name: 'Ma Zin', phone: phone(), items: gel(), date: today, start: Math.ceil(nowMin() / 5) * 5, source: 'walkin', ...o })
const clear = () => query(`update visits set status = 'cancelled' where status <> 'cancelled'`)

describe('booking online', () => {
  it('holds a first-time guest’s time until front desk answers', async () => {
    await clear()
    const v = await new Person().post('/book', guest())
    expect(v.status).toBe('requested')
    expect(v.phone).toBeNull()
    const slots = await new Person().post('/slots', { items: gel(), from: day(2), days: 1 })
    expect(slots[0].starts).not.toContain(600)
    expect((await t.desk.get('/desk/todo')).requests.map((x: any) => x.id)).toContain(v.id)
    expect((await t.desk.post(`/visits/${v.id}/accept`)).status).toBe('confirmed')
  })
  it('confirms a known client at once, but still asks about colour', async () => {
    await clear()
    const p = await regular()
    expect((await p.post('/book', { items: gel(), date: day(3), start: 600 })).status).toBe('confirmed')
    expect((await p.post('/book', { items: [{ serviceId: 'color', staffId: S.zaw }], date: day(3), start: 700, answers: { hair: 'long' } })).status).toBe('requested')
  })
  it('lets exactly one of many people have the same time', async () => {
    await clear()
    const r = await Promise.all(Array.from({ length: 12 }, () => new Person().raw('POST', '/book', guest({ date: day(4), start: 660 }))))
    expect(r.map((x) => x.status).sort()).toEqual([201, ...Array(11).fill(409)])
    const rows = await query(`select 1 from visit_items where staff_id = $1 and holds`, [S.ei])
    expect(rows).toHaveLength(1)
  })
  it('refuses overlaps in the database even if the app is bypassed', async () => {
    await clear()
    const v = await new Person().post('/book', guest({ date: day(5) }))
    await expect(query(`insert into visit_items (visit_id, seq, service_id, staff_id, starts_at, ends_at, price) select visit_id, 9, service_id, staff_id, starts_at + interval '10 min', ends_at, 0 from visit_items where visit_id = $1`, [v.id])).rejects.toThrow(/one_client_per_stylist/)
  })
  it('books two services back to back and adds time for old gel', async () => {
    await clear()
    const v = await new Person().post('/book', guest({ items: [...gel(), { serviceId: 'footspa', staffId: S.ei }], answers: { gel: true } }))
    expect(v.items.map((i: any) => [i.start, i.end])).toEqual([[600, 680], [680, 740]])
  })
  it('only offers women for private waxing, and one room at a time', async () => {
    await clear()
    await query(`insert into staff_services values ($1,'privatewax'),($2,'privatewax') on conflict do nothing`, [S.zaw, S.ei])
    const items = [{ serviceId: 'privatewax', staffId: null }]
    expect((await new Person().post('/slots', { items: [{ serviceId: 'privatewax', staffId: S.zaw }], from: day(2), days: 1 }))[0].starts).toEqual([])
    await new Person().post('/book', guest({ items, start: 600 }))
    expect((await new Person().raw('POST', '/book', guest({ items, start: 615 }))).status).toBe(409) // Ma Ei Ei is free, the room isn't
    await query(`delete from staff_services where service_id = 'privatewax' and staff_id <> $1`, [S.hnin])
  })
  it('books a short consultation for a tattoo, free of charge', async () => {
    await clear()
    const v = await new Person().post('/book', guest({ items: [{ serviceId: 'browtattoo', staffId: S.hnin }] }))
    expect(v.items[0]).toMatchObject({ consult: true, price: 0, start: 600, end: 630 })
  })
  it('stops one number from filling the calendar', async () => {
    await clear()
    const ph = phone()
    for (const start of [600, 700, 800]) await new Person().post('/book', guest({ phone: ph, start }))
    expect((await new Person().raw('POST', '/book', guest({ phone: ph, start: 900 }))).status).toBe(409)
  })
  it('asks for approval again after two no-shows', async () => {
    await clear()
    const p = await regular()
    await query(`insert into visits (client_id, booked_name, status, source, starts_at, ends_at, token) select id, name, 'no_show', 'online', now() - interval '9 days', now() - interval '9 days', gen_random_uuid()::text from clients, generate_series(1,2) where phone = $1`, ['+95' + p.phone.slice(1)])
    expect((await p.post('/book', { items: gel(), date: day(3), start: 600 })).status).toBe('requested')
  })
  it('rejects bad input clearly', async () => {
    const p = new Person()
    await expect(p.post('/book', guest({ phone: '12' }))).rejects.toThrow('400 Please enter a phone number')
    await expect(p.post('/book', guest({ date: day(-1) }))).rejects.toThrow('409')
    await expect(p.post('/book', guest({ date: day(300) }))).rejects.toThrow('too far')
    await expect(p.post('/book', guest({ items: [] }))).rejects.toThrow('400')
    await expect(p.post('/book', guest({ items: [{ serviceId: 'nope', staffId: null }] }))).rejects.toThrow('404')
  })
})

describe('changing a visit from its link', () => {
  it('moves and cancels early enough, and tells the staff', async () => {
    await clear()
    const p = await regular()
    const v = await p.post('/book', { items: gel(), date: day(3), start: 600 })
    const g = new Person()
    expect((await g.get(`/v/${v.token}`)).canChange).toBe(true)
    expect((await g.post(`/v/${v.token}/move`, { date: day(4), start: 615 }))).toMatchObject({ date: day(4), start: 615, status: 'confirmed' })
    expect((await g.post(`/v/${v.token}/cancel`)).status).toBe('cancelled')
    expect((await t.ei.get('/alerts')).map((a: any) => a.title)).toEqual(expect.arrayContaining(['Client changed the time', 'Client cancelled']))
    expect((await new Person().post('/slots', { items: gel(), from: day(4), days: 1 }))[0].starts).toContain(615)
  })
  it('lets a visit slide into its own old time', async () => {
    await clear()
    const v = await new Person().post('/book', guest())
    expect((await new Person().post('/slots', { items: gel(), from: day(2), days: 1, moving: v.token }))[0].starts).toContain(615)
    expect((await new Person().post(`/v/${v.token}/move`, { date: day(2), start: 615 })).start).toBe(615)
  })
  it('closes the window 24 hours before', async () => {
    await clear()
    const p = await regular()
    const v = await p.post('/book', { items: gel(), date: day(3), start: 600 })
    await query(`update visits set starts_at = now() + interval '23 hours' where id = $1`, [v.id])
    expect((await p.get(`/v/${v.token}`)).canChange).toBe(false)
    await expect(p.post(`/v/${v.token}/cancel`)).rejects.toThrow('409 Visits can be changed here until 24 hours before')
  })
  it('gives nothing away for a wrong link', async () => {
    expect((await new Person().raw('GET', '/v/not-a-real-token')).status).toBe(404)
  })
})

describe('the visit itself', () => {
  it('runs from arrival to the next booking', async () => {
    await clear()
    const w = await walkIn()
    expect(w).toMatchObject({ status: 'confirmed', source: 'walkin' })
    const id = w.id; const item = w.items[0].id
    expect((await t.desk.post(`/visits/${id}/arrived`, { verified: true })).status).toBe('arrived')
    expect((await t.ei.post(`/visits/${id}/items/${item}/start`)).status).toBe('in_service')
    const longer = await t.ei.post(`/visits/${id}/items/${item}/extend`, { minutes: 30 })
    expect(longer.items[0].end - longer.items[0].start).toBe(90)
    const fin = await t.ei.post(`/visits/${id}/items/${item}/finish`, { note: 'Soft pink, short almond', nextWeeks: 3 })
    expect(fin.status).toBe('to_pay')
    expect(fin.end).toBe(fin.items[0].end)
    expect(fin.items[0].end).toBeLessThan(longer.items[0].end) // finished early, so the time is free again
    expect((await t.desk.get('/desk/todo')).toPay.map((v: any) => v.id)).toContain(id)
    const done = await t.desk.post(`/visits/${id}/checkout`, { amount: 30000, method: 'KBZPay', next: { date: day(21), start: 600, items: gel() } })
    expect(done).toMatchObject({ status: 'done', payment: { amount: 30000, method: 'KBZPay' } })
    const card = await t.desk.get(`/desk/clients/${w.clientId}`)
    expect(card.visits.filter((v: any) => v.status === 'confirmed' && v.date === day(21))).toHaveLength(1)
    expect(card.verified).toBe(true)
    expect((await t.desk.get(`/desk/clients?q=${encodeURIComponent('Ma Zin')}`)).find((c: any) => c.id === w.clientId)).toMatchObject({ visits: 1, last: today })
    expect(await query(`select status from follow_ups where client_id = $1`, [w.clientId])).toEqual([{ status: 'booked' }])
    await expect(t.desk.post(`/visits/${id}/checkout`, { amount: 1, method: 'Cash' })).rejects.toThrow('409 This booking is already finished')
  })
  it('keeps a reminder when nothing is booked, and nothing is lost if the next time is taken', async () => {
    await clear()
    const w = await walkIn(); const item = w.items[0].id
    await t.ei.post(`/visits/${w.id}/items/${item}/start`)
    await t.ei.post(`/visits/${w.id}/items/${item}/finish`, { nextWeeks: 3 })
    const other = await t.desk.post('/desk/book', { name: 'Ma Khin', phone: phone(), items: gel(), date: day(21), start: 600 })
    await expect(t.desk.post(`/visits/${w.id}/checkout`, { amount: 30000, method: 'Cash', next: { date: day(21), start: 600, items: gel() } })).rejects.toThrow('409 That time was just taken')
    expect((await t.desk.get(`/visits/${w.id}`)).visit).toMatchObject({ status: 'to_pay', payment: null })
    await t.desk.post(`/visits/${w.id}/checkout`, { amount: 30000, method: 'Cash' })
    expect(await query(`select status, weeks, to_char(due_on, 'YYYY-MM-DD') due from follow_ups where client_id = $1`, [w.clientId])).toEqual([{ status: 'open', weeks: 3, due: day(21) }])
    expect(other.status).toBe('confirmed')
  })
  it('asks front desk to message each client once: confirm first, remind the day before', async () => {
    await clear()
    const v = await t.desk.post('/desk/book', { name: 'Ma Once', phone: phone(), items: gel(), date: day(1), start: 600 })
    const lists = async () => { const d = await t.desk.get('/desk/todo'); return [d.toConfirm, d.toRemind].map((l) => l.some((x: any) => x.id === v.id)) }
    expect(await lists()).toEqual([true, false])
    await t.desk.post(`/visits/${v.id}/messaged`, { kind: 'confirm', body: 'Hello' })
    expect(await lists()).toEqual([false, false])
    await query(`update visits set confirmed_msg_at = now() - interval '2 days' where id = $1`, [v.id])
    expect(await lists()).toEqual([false, true])
    await t.desk.post(`/visits/${v.id}/messaged`, { kind: 'remind', body: 'Hello' })
    expect(await lists()).toEqual([false, false])
  })
  it('won’t run into the next client, and tells front desk', async () => {
    await clear()
    const w = await walkIn()
    await t.desk.post('/desk/book', { name: 'Ma Next', phone: phone(), items: gel(), date: w.date, start: w.end })
    await t.ei.post(`/visits/${w.id}/items/${w.items[0].id}/start`)
    await expect(t.ei.post(`/visits/${w.id}/items/${w.items[0].id}/extend`, { minutes: 15 })).rejects.toThrow(/409 Ma Next starts at/)
    expect((await t.desk.get('/alerts'))[0].title).toBe('Ma Ei Ei needs more time')
  })
  it('records no-shows and can undo them only if the time is still free', async () => {
    await clear()
    const w = await walkIn({ start: Math.max(0, Math.floor(nowMin() / 5) * 5) })
    expect((await t.desk.post(`/visits/${w.id}/no-show`)).status).toBe('no_show')
    await walkIn({ start: w.start })
    await expect(t.desk.post(`/visits/${w.id}/undo`)).rejects.toThrow('409 That time was just taken')
  })
  it('fits a quick service into a colour’s waiting time only when front desk says so', async () => {
    await clear()
    const base = { name: 'Ma Colour', phone: phone(), items: [{ serviceId: 'color', staffId: S.zaw }], date: day(2), start: 600 }
    await t.desk.post('/desk/book', base)
    const quick = { name: 'Ko Cut', phone: phone(), items: [{ serviceId: 'cut', staffId: S.zaw }], date: day(2), start: 645 }
    await expect(t.desk.post('/desk/book', quick)).rejects.toThrow('409')
    const v = await t.desk.post('/desk/book', { ...quick, fitIn: true })
    expect(v.items[0].overlap).toBe(true)
    await expect(t.desk.post('/desk/book', { ...quick, phone: phone(), fitIn: true })).rejects.toThrow('409')
  })
  it('moves a visit to another stylist', async () => {
    await clear()
    const v = await t.desk.post('/desk/book', { name: 'Ma Cut', phone: phone(), items: [{ serviceId: 'cut', staffId: S.thandar }], date: day(2), start: 600 })
    expect((await t.desk.post(`/visits/${v.id}/move`, { date: day(2), start: 630, staffId: S.zaw })).items[0]).toMatchObject({ staffId: S.zaw, start: 630 })
    await expect(t.desk.post(`/visits/${v.id}/move`, { date: day(2), start: 630, staffId: S.ei })).rejects.toThrow('409')
  })
})

describe('days off and closed days', () => {
  it('lists affected clients when someone is off sick', async () => {
    await clear()
    const v = await t.desk.post('/desk/book', { name: 'Ma Lash', phone: phone(), items: [{ serviceId: 'lashlift', staffId: S.hnin }], date: day(6), start: 600 })
    const off = await t.desk.post('/desk/block', { staffId: S.hnin, date: day(6), start: 0, end: 1440, dayOff: true })
    expect(off.affected).toBe(1)
    expect((await t.desk.get('/desk/todo')).toMove.map((x: any) => x.id)).toEqual([v.id])
    expect((await new Person().post('/slots', { items: [{ serviceId: 'lashlift', staffId: null }], from: day(6), days: 1 }))[0].starts).toEqual([])
    await t.desk.do('DELETE', `/team/block/${off.block.id}`)
    expect((await t.desk.get('/desk/todo')).toMove).toEqual([])
  })
  it('sends a stylist’s day off to the owner first', async () => {
    const b = await t.ei.post('/team/day-off', { date: day(9), reason: 'Family' })
    expect(b.status).toBe('pending')
    expect((await new Person().post('/slots', { items: gel(), from: day(9), days: 1 }))[0].starts.length).toBeGreaterThan(0)
    await t.owner.post(`/owner/day-off/${b.id}`, { approve: true })
    expect((await new Person().post('/slots', { items: gel(), from: day(9), days: 1 }))[0].starts).toEqual([])
    await expect(t.ei.do('DELETE', `/team/block/${b.id}`)).rejects.toThrow('403')
  })
  it('won’t block time that has a client in it', async () => {
    await clear()
    await t.desk.post('/desk/book', { name: 'Ma Gel', phone: phone(), items: gel(), date: day(2), start: 600 })
    await expect(t.ei.post('/team/block', { date: day(2), start: 630, end: 690 })).rejects.toThrow('409 There is a client at 10:00')
    await t.ei.post('/team/block', { date: day(2), start: 660, end: 690 })
    await expect(t.desk.post('/desk/book', { name: 'Ma Late', phone: phone(), items: gel(), date: day(2), start: 645 })).rejects.toThrow('409')
  })
  it('closes the whole salon for a holiday', async () => {
    await t.owner.post('/owner/closures', { day: day(12), reason: 'Thingyan' })
    expect((await new Person().post('/slots', { items: gel(), from: day(12), days: 1 }))[0]).toEqual({ date: day(12), closed: true, starts: [] })
    await t.owner.post('/owner/closures', { day: day(12), open: true })
  })
})
