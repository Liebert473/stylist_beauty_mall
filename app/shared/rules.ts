import { z } from 'zod'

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

export const Answers = z.object({
  hair: z.enum(['short', 'shoulder', 'long']).optional(),
  gel: z.boolean().optional(),
  lash: z.enum(['new', 'refill']).optional(),
  allergy: z.boolean().optional(),
  therapist: z.enum(['any', 'female', 'male']).optional(),
  health: z.array(z.enum(['pregnant', 'allergy', 'medicine'])).optional(),
  event: z.enum(['wedding', 'party', 'photos', 'other']).optional(),
  note: z.string().trim().max(500).optional(),
})
export type Answers = z.infer<typeof Answers>

export interface ServiceRule { minutes: number; mode: Mode; ask: Ask; askMinutes: number; consultMinutes: number }

/** How long this visit really takes, given the answers. */
export const serviceMinutes = (s: ServiceRule, a: Answers, consult = false) => {
  if (consult) return s.consultMinutes
  const extra =
    (s.ask === 'gel' && a.gel) || (s.ask === 'hair' && a.hair === 'long') ? s.askMinutes : s.ask === 'lash' && a.lash === 'refill' ? -s.askMinutes : 0
  return Math.max(10, s.minutes + extra)
}

export const Settings = z.object({
  salonName: z.string().trim().min(1).max(80).default('Stylist Beauty Mall'),
  phone: z.string().trim().max(40).default(''),
  viber: z.string().trim().max(40).default(''),
  address: z.string().trim().max(200).default('Yangon, Myanmar'),
  openMin: z.number().int().min(0).max(1440).default(570),
  closeMin: z.number().int().min(0).max(1440).default(1140),
  slotStep: z.union([z.literal(15), z.literal(30), z.literal(60)]).default(30),
  noticeMinutes: z.number().int().min(0).max(2880).default(60),
  maxDaysAhead: z.number().int().min(7).max(180).default(60),
  changeWindowHours: z.number().int().min(0).max(168).default(24),
  lateMinutes: z.number().int().min(5).max(120).default(15),
  noShowLimit: z.number().int().min(1).max(10).default(2),
  replyMinutes: z.number().int().min(10).max(1440).default(60),
  showPrices: z.boolean().default(true),
  confirmFirstTime: z.boolean().default(true),
  stylistsSeePhones: z.boolean().default(false),
  onlineBooking: z.boolean().default(true),
}).refine((s) => s.closeMin > s.openMin, { message: 'Closing time must be after opening time.' })
export type Settings = z.infer<typeof Settings>

export type Role = 'client' | 'stylist' | 'desk' | 'owner'
export type VisitStatus = 'requested' | 'confirmed' | 'arrived' | 'in_service' | 'to_pay' | 'done' | 'cancelled' | 'no_show'
/** Statuses that hold a time in the calendar. */
export const HOLDING: VisitStatus[] = ['requested', 'confirmed', 'arrived', 'in_service', 'to_pay', 'done']
export const PAY_METHODS = ['Cash', 'KBZPay', 'AYA Pay', 'WavePay', 'Card', 'Bank transfer'] as const
export const SOURCES = ['online', 'desk', 'phone', 'viber', 'tiktok', 'walkin'] as const
export type Source = (typeof SOURCES)[number]
