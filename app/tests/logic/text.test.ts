import { describe, expect, it } from 'vitest'
import { MY } from '../../web/src/lib/my.ts'
import { phrases } from './phrases.ts'

// Shown through a variable, so the scan can't see them.
const INDIRECT = ['Home', 'Visits', 'My day', 'My results', 'consultation', 'What would you like?', 'Who would you like?', 'A few quick questions', 'When suits you?', 'Check and book', 'Morning', 'Afternoon', 'Evening', 'Waiting for answer', 'Confirmed', 'Arrived', 'In service', 'Ready to pay', 'Finished', 'Cancelled', 'Did not come', 'Time added', 'Accepted', 'Front desk has been told', 'That time was just taken. Please choose another.']
describe('Burmese', () => {
  it('covers every phrase on client and stylist screens', () => {
    expect([...phrases(), ...INDIRECT].filter((p) => !MY[p])).toEqual([])
  })
  it('keeps the same blanks to fill in', () => {
    const blanks = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join()
    expect(Object.entries(MY).filter(([en, my]) => blanks(en) !== blanks(my))).toEqual([])
  })
})
