/** The salon runs on Yangon time (UTC+6:30, no daylight saving). Every date and minute in the app means salon time. */
export const OFFSET_MIN = 390
const DAY = 86_400_000

/** Instant for a salon date ('2026-01-31') plus minutes after midnight. */
export const at = (date: string, min: number) => new Date(Date.parse(date + 'T00:00:00Z') + (min - OFFSET_MIN) * 60_000)

const local = (d: Date | string | number) => new Date(new Date(d).getTime() + OFFSET_MIN * 60_000)
export const dateOf = (d: Date | string | number) => local(d).toISOString().slice(0, 10)
export const minOf = (d: Date | string | number) => local(d).getUTCHours() * 60 + local(d).getUTCMinutes()
export const addDays = (date: string, n: number) => new Date(Date.parse(date + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)
export const weekday = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay()
export const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s)

/** 870 → '14:30' */
export const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`
export const parseHm = (s: string) => {
  const m = /^(\d{1,2}):(\d\d)$/.exec(s)
  return m && +m[1]! < 25 && +m[2]! < 60 ? +m[1]! * 60 + +m[2]! : null
}

export type Locale = 'en' | 'my'
const WD = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], my: ['တနင်္ဂနွေ', 'တနင်္လာ', 'အင်္ဂါ', 'ဗုဒ္ဓဟူး', 'ကြာသပတေး', 'သောကြာ', 'စနေ'] }
const MO = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  my: ['ဇန်နဝါရီ', 'ဖေဖော်ဝါရီ', 'မတ်', 'ဧပြီ', 'မေ', 'ဇွန်', 'ဇူလိုင်', 'ဩဂုတ်', 'စက်တင်ဘာ', 'အောက်တိုဘာ', 'နိုဝင်ဘာ', 'ဒီဇင်ဘာ'],
}
export const weekdayName = (date: string, l: Locale) => WD[l][weekday(date)]!
export const dayLabel = (date: string, l: Locale, today = dateOf(Date.now())) => {
  const n = daysBetween(today, date)
  if (n === 0) return l === 'my' ? 'ယနေ့' : 'Today'
  if (n === 1) return l === 'my' ? 'မနက်ဖြန်' : 'Tomorrow'
  return longDate(date, l)
}
export const longDate = (date: string, l: Locale) => {
  const m = MO[l][+date.slice(5, 7) - 1]!
  const d = +date.slice(8)
  return l === 'my' ? `${m} ${d} (${WD.my[weekday(date)]})` : `${WD.en[weekday(date)]} ${d} ${m}`
}
