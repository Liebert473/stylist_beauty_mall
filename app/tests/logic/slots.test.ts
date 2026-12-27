import { describe, expect, it } from 'vitest'
import { normalPhone, showPhone } from '../../shared/phone.ts'
import { serviceMinutes } from '../../shared/rules.ts'
import { findSlots, place, type Day, type DayStaff } from '../../shared/slots.ts'
import { addDays, at, dateOf, daysBetween, minOf, weekday } from '../../shared/time.ts'

const person = (id: string, o: Partial<DayStaff> = {}): DayStaff => ({ id, gender: 'female', hours: [[570, 1140]], busy: [], services: ['cut', 'gel', 'spa'], ...o })
const day = (staff: DayStaff[], o: Partial<Day> = {}): Day => ({ staff, rooms: [], open: [570, 1140], earliest: 0, step: 30, ...o })
const need = (serviceId: string, minutes: number, o = {}) => ({ serviceId, minutes, staffId: null, ...o })

describe('free times', () => {
  it('offers only times where the whole service fits before closing', () => {
    const s = findSlots(day([person('a')]), [need('cut', 45)])
    expect(s[0]).toBe(570)
    expect(s.at(-1)).toBe(1080)
  })
  it('skips busy time but allows back-to-back visits', () => {
    const s = findSlots(day([person('a', { busy: [[600, 660]] })]), [need('cut', 30)])
    expect(s).toContain(570)
    expect(s).not.toContain(600)
    expect(s).not.toContain(630)
    expect(s).toContain(660)
  })
  it('gives nothing on a day off, or for a service nobody does', () => {
    expect(findSlots(day([person('a', { hours: [] })]), [need('cut', 30)])).toEqual([])
    expect(findSlots(day([person('a')]), [need('tattoo', 30)])).toEqual([])
  })
  it('respects a chosen person and a gender requirement', () => {
    const d = day([person('a', { busy: [[570, 1140]] }), person('b', { gender: 'male' })])
    expect(findSlots(d, [need('spa', 60, { staffId: 'a' })])).toEqual([])
    expect(findSlots(d, [need('spa', 60, { gender: 'female' })])).toEqual([])
    expect(findSlots(d, [need('spa', 60)]).length).toBeGreaterThan(0)
  })
  it('needs a free room as well as a free person', () => {
    const d = day([person('a'), person('b')], { rooms: [{ id: 'r', kind: 'private', busy: [[600, 660]] }] })
    const s = findSlots(d, [need('spa', 60, { roomKind: 'private' })])
    expect(s).not.toContain(600)
    expect(s).toContain(660)
    expect(findSlots({ ...d, rooms: [] }, [need('spa', 60, { roomKind: 'private' })])).toEqual([])
  })
  it('places several services back to back, across people when needed', () => {
    const d = day([person('nails', { services: ['gel'] }), person('hair', { services: ['cut'] })])
    expect(place(d, [need('gel', 60), need('cut', 45)], 600)).toEqual([
      { serviceId: 'gel', staffId: 'nails', roomId: null, start: 600, end: 660 },
      { serviceId: 'cut', staffId: 'hair', roomId: null, start: 660, end: 705 },
    ])
  })
  it('keeps one person for the whole visit, and otherwise picks the lightest day', () => {
    const d = day([person('busy', { busy: [[900, 1100]] }), person('free')])
    expect(place(d, [need('gel', 60), need('cut', 45)], 600)!.map((p) => p.staffId)).toEqual(['free', 'free'])
  })
  it('does not offer times inside the notice period', () => {
    expect(findSlots(day([person('a')], { earliest: 725 }), [need('cut', 30)])[0]).toBe(750)
    expect(place(day([person('a')], { earliest: 725 }), [need('cut', 30)], 600)).toBeNull()
  })
})

describe('service length', () => {
  const s = { minutes: 60, mode: 'instant', askMinutes: 20, consultMinutes: 30 } as const
  it('changes with the answers', () => {
    expect(serviceMinutes({ ...s, ask: 'gel' }, { gel: true })).toBe(80)
    expect(serviceMinutes({ ...s, ask: 'gel' }, {})).toBe(60)
    expect(serviceMinutes({ ...s, ask: 'hair' }, { hair: 'long' })).toBe(80)
    expect(serviceMinutes({ ...s, ask: 'lash' }, { lash: 'refill' })).toBe(40)
    expect(serviceMinutes({ ...s, ask: 'none' }, { gel: true })).toBe(60)
    expect(serviceMinutes({ ...s, ask: 'consult' }, {}, true)).toBe(30)
  })
})

describe('Yangon time', () => {
  it('turns salon time into the right instant and back', () => {
    expect(at('2026-01-31', 570).toISOString()).toBe('2026-01-31T03:00:00.000Z')
    expect(dateOf('2026-01-31T18:00:00Z')).toBe('2026-02-01')
    expect(minOf('2026-01-31T18:00:00Z')).toBe(30)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3)
    expect(weekday('2026-12-27')).toBe(0)
  })
})

describe('phone numbers', () => {
  it('reads the ways people write them', () => {
    for (const p of ['09420118220', '09 420 118 220', '+95 9 420 118 220', '959420118220', '+9509420118220', '၀၉၄၂၀၁၁၈၂၂၀', '0095 9420118220']) expect(normalPhone(p), p).toBe('+959420118220')
    expect(normalPhone('+66 81 234 5678')).toBe('+66812345678')
    for (const p of ['', 'hello', '12345', '01 234 567', '09 12']) expect(normalPhone(p), p).toBeNull()
    expect(showPhone('+959420118220')).toBe('09 420 118 220')
  })
})
