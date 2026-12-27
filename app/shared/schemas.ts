// Checked on the server only. The web app imports just the types, so zod stays out of its download.
import { z } from 'zod'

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
