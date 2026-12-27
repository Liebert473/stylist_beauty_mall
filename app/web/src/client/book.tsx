import { ArrowLeft, Camera, Check as Tick, Clock, Lock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { serviceMinutes, type Answers } from '../../../shared/rules.ts'
import { addDays, dateOf, hm, isDate, longDate } from '../../../shared/time.ts'
import type { Catalog, Service, Visit } from '../../../shared/types.ts'
import { api, post, shrink, useCatalog, useMe, useSend } from '../lib/api.ts'
import { useLocale, useName, useT } from '../lib/i18n.tsx'
import { TimePick, type Pick } from '../lib/time-pick.tsx'
import { Area, Avatar, Button, Card, Check, cx, Input, kyat, Oops, Pills, Spinner } from '../lib/ui.tsx'
import { Page } from './shell.tsx'

export interface Chosen { serviceId: string; staffId: string | null }
export const useMinutes = () => { const t = useT(); return (m: number) => (m < 60 ? t('{m} min', { m }) : m % 60 ? t('{h} hr {m} min', { h: Math.floor(m / 60), m: m % 60 }) : t('{h} hr', { h: m / 60 })) }
export const priceOf = (s: Service, t: ReturnType<typeof useT>) => (s.priceFrom ? t('from {p}', { p: kyat(s.price) }) : kyat(s.price))
const canDo = (c: Catalog, s: Service) => c.staff.filter((p) => p.services.includes(s.id) && (!s.femaleOnly || p.gender === 'female'))

/** The questions a set of services needs. Shared with front desk. */
export function Questions({ services, value, onChange, photo }: { services: Service[]; value: Answers; onChange: (a: Answers) => void; photo?: { file: File | null; set: (f: File | null) => void } }) {
  const t = useT()
  const asks = new Set(services.map((s) => s.ask))
  const set = (p: Partial<Answers>) => onChange({ ...value, ...p })
  const extra = services.find((s) => s.ask === 'hair')?.askMinutes
  return (
    <div className="grid gap-5">
      {asks.has('hair') && <Pills label={t('How long is your hair?')} value={value.hair} onChange={(hair) => set({ hair })} options={[{ v: 'short', l: t('Short') }, { v: 'shoulder', l: t('To the shoulder') }, { v: 'long', l: extra ? t('Long (+{m} min)', { m: extra }) : t('Long') }]} />}
      {asks.has('hair') && photo && (
        <div className="grid gap-2"><p className="font-medium text-dark">{t('A photo helps us plan (optional)')}</p>
          <label className="flex min-h-14 items-center gap-3 rounded-xl border border-dashed border-line bg-white px-4 focus-within:border-bronze"><Camera className="text-bronze" /><span className="min-w-0 flex-1 truncate">{photo.file ? photo.file.name : t('Your hair now, or the look you want')}</span>{photo.file && <Tick className="text-good" />}<input type="file" accept="image/*" className="sr-only" onChange={(e) => photo.set(e.target.files?.[0] ?? null)} /></label>
        </div>
      )}
      {asks.has('gel') && <Pills label={t('Is there old gel to take off?')} value={value.gel === undefined ? undefined : value.gel ? 1 : 0} onChange={(v) => set({ gel: v === 1 })} options={[{ v: 0, l: t('No') }, { v: 1, l: t('Yes (+{m} min)', { m: services.find((s) => s.ask === 'gel')!.askMinutes }) }]} />}
      {asks.has('lash') && services.some((s) => s.ask === 'lash' && s.askMinutes) && <Pills label={t('New set or refill?')} value={value.lash} onChange={(lash) => set({ lash })} options={[{ v: 'new', l: t('New set') }, { v: 'refill', l: t('Refill') }]} />}
      {asks.has('lash') && <Pills label={t('Any eye allergy, or sore eyes?')} value={value.allergy === undefined ? undefined : value.allergy ? 1 : 0} onChange={(v) => set({ allergy: v === 1 })} options={[{ v: 0, l: t('No') }, { v: 1, l: t('Yes') }]} />}
      {asks.has('therapist') && <Pills label={t('Who would you like for the massage?')} value={value.therapist} onChange={(therapist) => set({ therapist })} options={[{ v: 'any', l: t('Anyone') }, { v: 'female', l: t('A woman') }, { v: 'male', l: t('A man') }]} />}
      {asks.has('event') && <Pills label={t('What is the occasion?')} value={value.event} onChange={(event) => set({ event })} options={[{ v: 'wedding', l: t('Wedding') }, { v: 'party', l: t('Party') }, { v: 'photos', l: t('Photos') }, { v: 'other', l: t('Something else') }]} />}
      {asks.has('consult') && (
        <div><p className="mb-1 font-medium text-dark">{t('Please tick anything that is true for you')}</p>
          {([['pregnant', 'Pregnant or breastfeeding'], ['allergy', 'Allergies or sensitive skin'], ['medicine', 'Taking medicine every day']] as const).map(([k, label]) => <Check key={k} label={t(label)} checked={value.health?.includes(k) ?? false} onChange={(on) => set({ health: on ? [...(value.health ?? []), k] : value.health?.filter((x) => x !== k) })} />)}
          <p className="mt-1 text-sm text-soft">{t('Only your stylist and front desk see this.')}</p>
        </div>
      )}
    </div>
  )
}
export const missing = (services: Service[], a: Answers) => services.some((s) => (s.ask === 'hair' && !a.hair) || (s.ask === 'gel' && a.gel === undefined) || (s.ask === 'lash' && ((s.askMinutes > 0 && !a.lash) || a.allergy === undefined)) || (s.ask === 'therapist' && !a.therapist) || (s.ask === 'event' && !a.event))

export function ServiceList({ c, chosen, toggle, open, setOpen }: { c: Catalog; chosen: string[]; toggle: (id: string) => void; open: string; setOpen: (id: string) => void }) {
  const t = useT(); const n = useName(); const mins = useMinutes()
  const cats = c.categories.filter((x) => c.services.some((s) => s.active && s.categoryId === x.id))
  const cur = cats.some((x) => x.id === open) ? open : cats[0]?.id
  return (
    <div className="grid gap-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">{cats.map((x) => { const k = c.services.filter((s) => s.categoryId === x.id && chosen.includes(s.id)).length; return <button key={x.id} aria-pressed={x.id === cur} onClick={() => setOpen(x.id)} className={cx('min-h-11 shrink-0 rounded-full border px-4', x.id === cur ? 'border-dark bg-dark text-gold' : 'border-line bg-white')}>{n(x)}{k > 0 && <span className="tnum ml-1.5 rounded-full bg-gold px-1.5 text-sm text-deep">{k}</span>}</button> })}</div>
      <ul className="grid gap-2">
        {c.services.filter((s) => s.active && s.categoryId === cur).map((s) => {
          const on = chosen.includes(s.id)
          return (
            <li key={s.id}><button aria-pressed={on} onClick={() => toggle(s.id)} className={cx('flex w-full items-center gap-3 rounded-2xl border bg-white px-4 py-3 text-left', on ? 'border-cocoa ring-1 ring-cocoa' : 'border-line')}>
              <span className="min-w-0 flex-1"><span className="block font-medium">{n(s)}</span>
                <span className="tnum flex flex-wrap items-center gap-x-2 text-sm text-soft">{s.mode === 'consult' ? t('Starts with a free {m} min consultation', { m: s.consultMinutes }) : mins(s.minutes)}{c.settings.showPrices && s.price > 0 && <span>{priceOf(s, t)}</span>}{s.mode === 'private' && <span className="inline-flex items-center gap-1"><Lock size={13} />{t('Private room')}</span>}</span></span>
              <span className={cx('grid size-7 shrink-0 place-items-center rounded-full border', on ? 'border-cocoa bg-cocoa text-white' : 'border-line')}>{on && <Tick size={17} />}</span>
            </button></li>
          )
        })}
      </ul>
    </div>
  )
}

type Step = 'service' | 'who' | 'ask' | 'time' | 'confirm'
const TITLE: Record<Step, string> = { service: 'What would you like?', who: 'Who would you like?', ask: 'A few quick questions', time: 'When suits you?', confirm: 'Check and book' }
export function Book() {
  const cat = useCatalog(); const me = useMe()
  if (cat.isPending || me.isPending) return <Page tabs={false}><Spinner /></Page>
  if (!cat.data) return <Page><Oops error={cat.error} retry={() => void cat.refetch()} /></Page>
  if (!cat.data.settings.onlineBooking) return <PausedPage c={cat.data} />
  return <Flow c={cat.data} />
}
function PausedPage({ c }: { c: Catalog }) { const t = useT(); return <Page title={t('Online booking is paused')}><p>{t('Please call us and we’ll find you a time.')} {c.settings.phone && <a className="underline" href={`tel:${c.settings.phone}`}>{c.settings.phone}</a>}</p></Page> }

function Flow({ c }: { c: Catalog }) {
  const t = useT(); const n = useName(); const { l } = useLocale(); const mins = useMinutes(); const go = useNavigate()
  const me = useMe().data
  const [q] = useSearchParams()
  const [items, setItems] = useState<Chosen[]>(() => (q.get('items') ?? '').split(',').filter(Boolean).slice(0, 5).flatMap((x) => {
    const [sid, pid] = x.split(':'); const s = c.services.find((y) => y.id === sid && y.active)
    return s ? [{ serviceId: s.id, staffId: canDo(c, s).some((p) => p.id === pid) ? pid! : null }] : []
  }))
  const [step, setStep] = useState<Step>(() => (items.length ? 'who' : 'service'))
  const [open, setOpen] = useState(q.get('category') ?? '')
  const [answers, setAnswers] = useState<Answers>({})
  const [photo, setPhoto] = useState<File | null>(null)
  const today = dateOf(Date.now())
  const on = q.get('on')
  const [date, setDate] = useState(on && isDate(on) && on > today && on <= addDays(today, c.settings.maxDaysAhead) ? on : today)
  const [when, setWhen] = useState<Pick | null>(null)
  const [name, setName] = useState(() => me?.name ?? localStorage.getItem('guest-name') ?? '')
  const [phone, setPhone] = useState(() => localStorage.getItem('guest-phone') ?? '')

  const chosen = useMemo(() => items.map((i) => c.services.find((s) => s.id === i.serviceId)!), [items, c])
  const total = chosen.reduce((a, s) => a + serviceMinutes(s, answers, s.mode === 'consult'), 0)
  const sum = chosen.reduce((a, s) => a + (s.mode === 'consult' ? 0 : s.price), 0)
  const from = chosen.some((s) => s.priceFrom && s.mode !== 'consult')
  const event = chosen.some((s) => s.mode === 'event')
  const steps: Step[] = ['service', 'who', ...(chosen.some((s) => s.ask !== 'none') ? ['ask' as const] : []), 'time', 'confirm']
  const at = steps.indexOf(step)
  const move = (d: number) => { setStep(steps[at + d]!); window.scrollTo(0, 0) }
  const client = me?.role === 'client' ? me : null
  const asks = chosen.some((s) => s.mode === 'request' || s.mode === 'event') || !client?.verified

  const book = useSend(async () => {
    const v = await post<Visit>('/book', { items, answers, ...when!, locale: l, ...(client ? {} : { name, phone }) })
    if (!client) { localStorage.setItem('guest-name', name); localStorage.setItem('guest-phone', phone); localStorage.setItem('last-visit', v.token) }
    let photoLost = false
    if (photo) await shrink(photo).then((b) => api('POST', `/v/${v.token}/photo`, b)).catch(() => { photoLost = true })
    return { v, photoLost }
  }, ({ v, photoLost }) => void go(`/v/${v.token}?new=1${photoLost ? '&photo=lost' : ''}`, { replace: true }))
  const pick = (id: string) => { setWhen(null); setItems((x) => (x.some((i) => i.serviceId === id) ? x.filter((i) => i.serviceId !== id) : x.length < 5 ? [...x, { serviceId: id, staffId: null }] : x)) }

  const okay = step === 'service' ? items.length > 0 : step === 'ask' ? !missing(chosen, answers) : step === 'time' ? !!when : step === 'confirm' ? !!client || (name.trim().length > 1 && phone.replace(/\D/g, '').length > 6) : true
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-cream sm:border-x sm:border-line">
      <header className="sticky top-0 z-10 flex items-center gap-2 bg-deep px-2 py-2 text-gold">
        <button aria-label={t('Back')} className="grid size-11 place-items-center rounded-full hover:bg-dark" onClick={() => (at > 0 ? move(-1) : void go('/'))}><ArrowLeft /></button>
        <div className="flex-1"><p className="tnum text-sm text-gold/80">{t('Step {a} of {b}', { a: at + 1, b: steps.length })}</p><div className="mt-1 mr-3 h-1 rounded-full bg-white/20"><div className="h-1 rounded-full bg-gold transition-[width]" style={{ width: `${((at + 1) / steps.length) * 100}%` }} /></div></div>
      </header>
      <main className="flex-1 px-4 pt-5 pb-6">
        <h1 className="mb-4 text-[28px] text-dark">{t(TITLE[step])}</h1>
        {step === 'service' && <ServiceList c={c} chosen={items.map((i) => i.serviceId)} toggle={pick} open={open || chosen[0]?.categoryId || ''} setOpen={setOpen} />}
        {step === 'who' && (
          <div className="grid gap-6">
            {chosen.map((s, k) => {
              const set = (staffId: string | null) => { setWhen(null); setItems((x) => x.map((i, j) => (j === k ? { ...i, staffId } : i))) }
              const row = (id: string | null, title: string, sub: string, photo?: string | null) => <button key={id ?? 'any'} aria-pressed={items[k]!.staffId === id} onClick={() => set(id)} className={cx('flex items-center gap-3 rounded-2xl border bg-white px-3 py-2.5 text-left', items[k]!.staffId === id ? 'border-cocoa ring-1 ring-cocoa' : 'border-line')}>{id ? <Avatar name={title} photo={photo} /> : <span className="grid size-11 place-items-center rounded-full bg-sand"><Clock size={20} className="text-cocoa" /></span>}<span className="min-w-0"><span className="block font-medium">{title}</span><span className="block truncate text-sm text-soft">{sub}</span></span></button>
              const people = canDo(c, s)
              return <section key={s.id} className="grid gap-2">{chosen.length > 1 && <h2 className="text-lg text-dark">{n(s)}</h2>}{people.length ? <>{row(null, t('Anyone free'), t('Most choice of times'))}{people.map((p) => row(p.id, n(p), p.title, p.photo))}</> : <p className="rounded-xl bg-warnbg px-4 py-3 text-warn">{t('Nobody does this online right now. Please contact the salon.')}</p>}</section>
            })}
          </div>
        )}
        {step === 'ask' && <Questions services={chosen} value={answers} onChange={(a) => { setAnswers(a); setWhen(null) }} photo={{ file: photo, set: setPhoto }} />}
        {step === 'time' && (
          <>{event && <p className="mb-3 rounded-xl bg-sand px-4 py-3">{t('Choose when you need to be ready. We’ll tell you when to come.')}</p>}
            <TimePick ask={{ items, answers }} date={date} setDate={setDate} value={when} onPick={setWhen} ready={event ? total : 0} /></>
        )}
        {step === 'confirm' && when && (
          <div className="grid gap-4">
            <Card className="grid gap-3">
              <p className="tnum text-xl font-medium">{longDate(when.date, l)}, {hm(when.start)}</p>
              {event && <p className="tnum -mt-2 text-soft">{t('Ready by {t}', { t: hm(when.start + total) })}</p>}
              <ul className="grid gap-1.5 border-t border-line pt-3">{chosen.map((s, k) => <li key={s.id} className="flex justify-between gap-4"><span>{n(s)}{s.mode === 'consult' && ` (${t('consultation')})`}<span className="block text-sm text-soft">{items[k]!.staffId ? n(c.staff.find((p) => p.id === items[k]!.staffId)) : t('Anyone free')}</span></span>{c.settings.showPrices && <span className="tnum whitespace-nowrap">{s.mode === 'consult' ? t('Free') : s.price > 0 ? priceOf(s, t) : ''}</span>}</li>)}</ul>
              <p className="tnum flex justify-between border-t border-line pt-3 text-soft"><span>{t('About {t}', { t: mins(total) })}</span>{c.settings.showPrices && sum > 0 && <span className="font-medium text-ink">{from ? t('from {p}', { p: kyat(sum) }) : kyat(sum)}</span>}</p>
            </Card>
            {!client && <><Input label={t('Your name')} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /><Input label={t('Phone number')} hint={t('We send your confirmation here, on Viber or by phone.')} type="tel" autoComplete="tel" placeholder="09 420 118 220" value={phone} onChange={(e) => setPhone(e.target.value)} /></>}
            <Area label={t('Anything we should know? (optional)')} value={answers.note ?? ''} maxLength={500} onChange={(e) => setAnswers({ ...answers, note: e.target.value })} />
            <p className="text-sm text-soft">{asks ? t('We hold this time for you and confirm soon, usually within {m}.', { m: mins(c.settings.replyMinutes) }) : t('Your time is confirmed straight away.')} {t('You can change or cancel until {h} hours before. You pay at the salon.', { h: c.settings.changeWindowHours })}</p>
            <Oops error={book.error} />
            {book.error?.code === 'taken' && <Button look="plain" onClick={() => { book.reset(); setWhen(null); setStep('time') }}>{t('Choose another time')}</Button>}
          </div>
        )}
      </main>
      <footer className="safe-b sticky bottom-0 flex items-center gap-4 border-t border-line bg-white px-4 pt-3">
        <p className="tnum min-w-0 flex-1 text-sm text-soft">{step === 'time' && when ? <span className="font-medium text-ink">{longDate(when.date, l)}<br />{event ? t('Ready by {t}', { t: hm(when.start + total) }) : hm(when.start)}</span> : items.length > 0 && <>{mins(total)}{c.settings.showPrices && sum > 0 && <><br /><span className="font-medium text-ink">{from ? t('from {p}', { p: kyat(sum) }) : kyat(sum)}</span></>}</>}</p>
        {step === 'confirm' ? <Button disabled={!okay} busy={book.isPending} onClick={() => book.mutate(undefined)}>{t(asks ? 'Send request' : 'Book now')}</Button> : <Button disabled={!okay} onClick={() => move(1)}>{t('Continue')}</Button>}
      </footer>
    </div>
  )
}
