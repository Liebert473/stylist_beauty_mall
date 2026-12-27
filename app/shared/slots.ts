/**
 * Finds the times a client can really book. Pure functions: the API loads the day,
 * the same code offers times and re-checks the chosen one inside the booking transaction.
 */
export type Range = [start: number, end: number] // minutes after midnight

export interface DayStaff {
  id: string
  /** Working hours; empty on a day off. */
  hours: Range[]
  /** Visits and blocked time. */
  busy: Range[]
  services: string[]
  gender: 'female' | 'male' | null
}
export interface DayRoom { id: string; kind: string; busy: Range[] }
export interface Need {
  serviceId: string
  minutes: number
  /** null = whoever is free */
  staffId: string | null
  gender?: 'female' | 'male' | null
  roomKind?: string | null
}
export interface Day { staff: DayStaff[]; rooms: DayRoom[]; open: Range; earliest: number; step: number }
export interface Placed { serviceId: string; staffId: string; roomId: string | null; start: number; end: number }

export const overlaps = (a: Range, b: Range) => a[0] < b[1] && b[0] < a[1]
const load = (s: DayStaff) => s.busy.reduce((n, [a, b]) => n + b - a, 0)

export const canDo = (s: DayStaff, n: Need) =>
  s.services.includes(n.serviceId) && (!n.staffId || n.staffId === s.id) && (!n.gender || s.gender === n.gender)

/** Places services back to back from `start`. Items never overlap each other, so choosing each one separately is exact. */
export function place(day: Day, needs: Need[], start: number): Placed[] | null {
  if (start < day.earliest || start < day.open[0]) return null
  const out: Placed[] = []
  let t = start
  for (const n of needs) {
    const span: Range = [t, t + n.minutes]
    if (span[1] > day.open[1]) return null
    const free = day.staff.filter(
      (s) => canDo(s, n) && s.hours.some(([a, b]) => a <= span[0] && span[1] <= b) && !s.busy.some((b) => overlaps(b, span)),
    )
    if (!free.length) return null
    // Keep the same person when possible, then share work with whoever has the lightest day.
    const prev = out.at(-1)?.staffId
    const who = free.find((s) => s.id === prev) ?? free.reduce((a, b) => (load(b) < load(a) ? b : a))
    let roomId: string | null = null
    if (n.roomKind) {
      const room = day.rooms.find((r) => r.kind === n.roomKind && !r.busy.some((b) => overlaps(b, span)))
      if (!room) return null
      roomId = room.id
    }
    out.push({ serviceId: n.serviceId, staffId: who.id, roomId, start: span[0], end: span[1] })
    t = span[1]
  }
  return out
}

export const total = (needs: Need[]) => needs.reduce((n, x) => n + x.minutes, 0)

export function findSlots(day: Day, needs: Need[]): number[] {
  if (!needs.length) return []
  const out: number[] = []
  const first = Math.ceil(Math.max(day.open[0], day.earliest) / day.step) * day.step
  for (let t = first; t + total(needs) <= day.open[1]; t += day.step) if (place(day, needs, t)) out.push(t)
  return out
}
