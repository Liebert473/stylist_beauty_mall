import type { Answers, Ask, Mode, Role, Settings, Source, VisitStatus } from './rules.ts'

export interface Category { id: string; name: string; nameMy: string; photo: string | null; sort: number }
export interface Service {
  id: string; categoryId: string; name: string; nameMy: string; minutes: number; price: number; priceFrom: boolean
  mode: Mode; ask: Ask; askMinutes: number; consultMinutes: number; roomKind: string | null; femaleOnly: boolean
  discreet: boolean; hasWait: boolean; returnWeeks: number; addon: boolean; active: boolean; sort: number
}
export interface StaffCard { id: string; name: string; nameMy: string; title: string; gender: 'female' | 'male' | null; photo: string | null; services: string[] }
export interface Catalog {
  settings: Pick<Settings, 'salonName' | 'phone' | 'viber' | 'address' | 'openMin' | 'closeMin' | 'slotStep' | 'maxDaysAhead' | 'changeWindowHours' | 'lateMinutes' | 'replyMinutes' | 'showPrices' | 'onlineBooking'>
  categories: Category[]
  services: Service[]
  staff: StaffCard[]
  pushKey: string
}
export interface Me { id: string; name: string; phone: string | null; role: Role; locale: 'en' | 'my'; staffId: string | null; verified: boolean }

export interface VisitItem {
  id: string; serviceId: string; service: string; serviceMy: string; staffId: string; staff: string; staffMy: string; room: string | null
  date: string; start: number; end: number; price: number; priceFrom: boolean; consult: boolean; discreet: boolean; hasWait: boolean; overlap: boolean; anyStaff: boolean
  state: 'waiting' | 'started' | 'finished'; note: string; nextWeeks: number | null; returnWeeks: number
}
export interface Visit {
  id: string; status: VisitStatus; source: Source; date: string; start: number; end: number; name: string; bookedName: string
  clientId: string; phone: string | null; phoneVerified: boolean; clientLocale: 'en' | 'my'
  firstVisit: boolean; wantsOtherTime: boolean; answers: Answers; deskNote: string; arrivedAt: string | null
  confirmedMsgAt: string | null; remindedAt: string | null; cancelledBy: string | null; token: string; createdAt: string
  items: VisitItem[]; payment: { id: string; amount: number; discount: number; method: string; note: string } | null
}
export interface PhotoRef { id: string; kind: 'request' | 'before' | 'after'; url: string; date: string }
export interface FollowUp { id: string; clientId: string; name: string; phone: string | null; serviceId: string; service: string; serviceMy: string; discreet: boolean; staffId: string; staff: string; staffMy: string; dueOn: string; weeks: number; sentAt: string | null; locale: 'en' | 'my' }
export interface ClientCard {
  id: string; name: string; phone: string | null; verified: boolean; hasAccount: boolean; allergies: string; preferences: string; deskNote: string
  noShows: number; visits: Visit[]; photos: PhotoRef[]; duplicate: { id: string; name: string } | null; duplicates: { id: string; name: string }[]
}
export interface SlotDay { date: string; starts: number[]; closed: boolean }
export interface Block { id: string; staffId: string; date: string; start: number; end: number; kind: 'block' | 'day_off'; status: 'approved' | 'pending' | 'declined'; reason: string }
export interface BoardStaff { id: string; name: string; title: string; photo: string | null; hours: [number, number] | null; services: string[] }
export interface Alert { id: string; title: string; body: string; link: string; read: boolean; at: string }
