import { dayLabel, hm, longDate, type Locale } from './time.ts'
import type { FollowUp, Visit } from './types.ts'

/** Ready-made Viber texts. Private services are never named. */
const list = (xs: string[], l: Locale) => (l === 'my' ? xs.join('၊ ') : xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1))
const mid = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const isPrivate = (v: Visit) => v.items.some((i) => i.discreet)
const what = (v: Visit, l: Locale) => {
  if (isPrivate(v)) return l === 'my' ? 'ချိန်းဆိုမှု' : 'appointment'
  const names = v.items.map((i) => (l === 'my' ? (i.serviceMy || i.service) + (i.consult ? ' တိုင်ပင်ဆွေးနွေးမှု' : '') : mid(i.service) + (i.consult ? ' consultation' : '')))
  const staff = [...new Set(v.items.map((i) => (l === 'my' ? i.staffMy || i.staff : i.staff)))]
  return l === 'my' ? `${list(names, l)} (${list(staff, l)})` : `${list(names, l)} with ${list(staff, l)}`
}
const when = (v: Visit, l: Locale) => (l === 'my' ? `${longDate(v.date, l)} ${hm(v.start)} နာရီ` : `${longDate(v.date, l)} at ${hm(v.start)}`)

export type MessageKind = 'confirm' | 'remind' | 'moved' | 'declined' | 'cancelled' | 'return' | 'reset' | 'invite'

export const visitMessage = (kind: MessageKind, v: Visit, link: string, salon: string): string => {
  const l = v.clientLocale
  const w = what(v, l)
  const t = when(v, l)
  if (l === 'my')
    return {
      confirm: `မင်္ဂလာပါ ${v.name}။ ${t} ${w} ကို အတည်ပြုပြီးပါပြီ။ ပြောင်းလဲလိုပါက ဤလင့်ခ်ကို နှိပ်ပါ။ ${link}`,
      remind: `မင်္ဂလာပါ ${v.name}။ ${dayLabel(v.date, l)} ${hm(v.start)} နာရီတွင် ${salon} ၌ သင့်ချိန်းဆိုမှု ရှိပါသည်။ မလာနိုင်ပါက ယနေ့ အကြောင်းကြားပေးပါ။ ${link}`,
      moved: `မင်္ဂလာပါ ${v.name}။ သင့်ချိန်းဆိုမှုကို ${t} သို့ ပြောင်းထားပါသည်။ အဆင်မပြေပါက ဤလင့်ခ်မှ ပြောင်းနိုင်ပါသည်။ ${link}`,
      declined: `မင်္ဂလာပါ ${v.name}။ တောင်းပန်ပါသည်။ ${t} တွင် မအားပါ။ အခြားအချိန်ကို ရွေးပေးပါ။ ${link}`,
      cancelled: `မင်္ဂလာပါ ${v.name}။ ${t} ချိန်းဆိုမှုကို ပယ်ဖျက်ပြီးပါပြီ။ ပြန်လည်ချိန်းဆိုလိုပါက ဤလင့်ခ်ကို နှိပ်ပါ။ ${link}`,
      return: '', reset: '', invite: '',
    }[kind]
  return {
    confirm: `Mingalaba ${v.name}. Your ${w} is confirmed for ${t}. Need to change it? ${link}`,
    remind: `Mingalaba ${v.name}. See you ${mid(dayLabel(v.date, l))} at ${hm(v.start)} at ${salon}. If you can’t come, please tell us today: ${link}`,
    moved: `Mingalaba ${v.name}. We moved your ${isPrivate(v) ? 'appointment' : 'visit'} to ${t}. If that doesn’t suit you, change it here: ${link}`,
    declined: `Mingalaba ${v.name}. Sorry, we can’t do ${t}. Please choose another time: ${link}`,
    cancelled: `Mingalaba ${v.name}. Your visit on ${t} is cancelled. Book again any time: ${link}`,
    return: '', reset: '', invite: '',
  }[kind]
}
export const returnMessage = (f: FollowUp, link: string, salon: string) => {
  const weeks = f.weeks
  if (f.locale === 'my')
    return f.discreet
      ? `မင်္ဂလာပါ ${f.name}။ ${salon} သို့ ပြန်လည်လာရောက်ရန် အချိန်တန်ပါပြီ။ ဤလင့်ခ်မှ ချိန်းဆိုနိုင်ပါသည်။ ${link}`
      : `မင်္ဂလာပါ ${f.name}။ ${f.serviceMy || f.service} ပြုလုပ်ပြီး ${weeks} ပတ် ရှိပါပြီ။ ${f.staffMy || f.staff} နှင့် ပြန်လည်ချိန်းဆိုရန် ${link}`
  return f.discreet
    ? `Mingalaba ${f.name}. It’s time for your next visit to ${salon}. Choose a time: ${link}`
    : `Mingalaba ${f.name}. It has been ${weeks} week${weeks === 1 ? '' : 's'} since your ${mid(f.service)}. ${f.staff} would love to see you again: ${link}`
}
export const accessMessage = (kind: 'invite' | 'reset', name: string, link: string, salon: string, l: Locale) =>
  l === 'my'
    ? `မင်္ဂလာပါ ${name}။ ${salon} အကောင့်အတွက် စကားဝှက် သတ်မှတ်ရန် ဤလင့်ခ်ကို နှိပ်ပါ။ တစ်ကြိမ်သာ အသုံးပြုနိုင်ပါသည်။ ${link}`
    : `Mingalaba ${name}. ${kind === 'invite' ? `Here is your ${salon} account.` : `Here is your new ${salon} password link.`} Choose your password (the link works once): ${link}`

/** Opens Viber on the right chat. Newer Viber versions also fill in the text, so we copy it as well. */
export const viberLink = (phone: string, text: string) => `viber://chat?number=${encodeURIComponent(phone)}&draft=${encodeURIComponent(text)}`
