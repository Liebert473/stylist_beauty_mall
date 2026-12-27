import type { Answers, Settings } from './schemas.ts'

export type { Answers, Settings }

export const MODES = ['instant', 'request', 'private', 'consult', 'event'] as const
export type Mode = (typeof MODES)[number]
export const MODE_LABEL: Record<Mode, string> = {
  instant: 'Instant', request: 'Salon confirms', private: 'Private room', consult: 'Consultation first', event: 'By event',
}
export const ASKS = ['none', 'hair', 'gel', 'lash', 'therapist', 'consult', 'event'] as const
export type Ask = (typeof ASKS)[number]
export const ASK_LABEL: Record<Ask, string> = {
  none: 'Nothing', hair: 'Hair length and photo', gel: 'Old gel to remove', lash: 'New set or refill, eye allergy',
  therapist: 'Female or male therapist', consult: 'Health questions', event: 'Occasion',
}
export const ROOM_KINDS = ['private', 'bed'] as const

export interface ServiceRule { minutes: number; mode: Mode; ask: Ask; askMinutes: number; consultMinutes: number }

/** How long this visit really takes, given the answers. */
export const serviceMinutes = (s: ServiceRule, a: Answers, consult = false) => {
  if (consult) return s.consultMinutes
  const extra =
    (s.ask === 'gel' && a.gel) || (s.ask === 'hair' && a.hair === 'long') ? s.askMinutes : s.ask === 'lash' && a.lash === 'refill' ? -s.askMinutes : 0
  return Math.max(10, s.minutes + extra)
}

export type Role = 'client' | 'stylist' | 'desk' | 'owner'
export type VisitStatus = 'requested' | 'confirmed' | 'arrived' | 'in_service' | 'to_pay' | 'done' | 'cancelled' | 'no_show'
/** Statuses that hold a time in the calendar. */
export const HOLDING: VisitStatus[] = ['requested', 'confirmed', 'arrived', 'in_service', 'to_pay', 'done']
export const PAY_METHODS = ['Cash', 'KBZPay', 'AYA Pay', 'WavePay', 'Card', 'Bank transfer'] as const
export const SOURCES = ['online', 'desk', 'phone', 'viber', 'tiktok', 'walkin'] as const
export type Source = (typeof SOURCES)[number]
