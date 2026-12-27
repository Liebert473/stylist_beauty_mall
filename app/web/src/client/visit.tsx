import { CalendarPlus, CheckCircle2, Copy, Hourglass, MapPin } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { at, dateOf, hm, longDate } from '../../../shared/time.ts'
import type { PhotoRef, Visit } from '../../../shared/types.ts'
import { api, post, shrink, useCatalog, useGet, useMe, useSend } from '../lib/api.ts'
import { useLocale, useT } from '../lib/i18n.tsx'
import { TimePick, type Pick } from '../lib/time-pick.tsx'
import { Button, Card, Empty, kyat, LinkButton, Oops, Sheet, Spinner, Status, useToast } from '../lib/ui.tsx'
import { againLink, useHome, VisitCard } from './home.tsx'
import { Page } from './shell.tsx'

const calendarFile = (v: Visit, title: string, place: string) => {
  const z = (m: number) => at(v.date, m).toISOString().replace(/[-:]|\.\d+/g, '')
  const esc = (s: string) => s.replace(/([,;\\])/g, '\\$1')
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Stylist Beauty Mall//EN', 'BEGIN:VEVENT', `UID:${v.id}@stylist`, `DTSTAMP:${z(v.start)}`, `DTSTART:${z(v.start)}`, `DTEND:${z(v.end)}`, `SUMMARY:${esc(title)}`, `LOCATION:${esc(place)}`, 'BEGIN:VALARM', 'TRIGGER:-PT3H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'stylist-visit.ics'; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

export function VisitPage() {
  const { token = '' } = useParams()
  const [q] = useSearchParams()
  const t = useT(); const { l } = useLocale(); const toast = useToast()
  const me = useMe().data; const cat = useCatalog().data
  const r = useGet<{ visit: Visit; canChange: boolean; hasAccount: boolean }>(`/v/${token}`, { every: 30_000 })
  const [sheet, setSheet] = useState<'move' | 'cancel' | null>(null)
  const [date, setDate] = useState(dateOf(Date.now()))
  const [when, setWhen] = useState<Pick | null>(null)
  const move = useSend(() => post(`/v/${token}/move`, when), () => { setSheet(null); setWhen(null); toast(t('Your visit was moved.')) })
  const cancel = useSend(() => post(`/v/${token}/cancel`), () => setSheet(null))
  const photo = useSend(async (f: File) => api<PhotoRef>('POST', `/v/${token}/photo`, await shrink(f)), () => toast(t('Photo sent. Thank you!')))
  if (r.isPending) return <Page><Spinner /></Page>
  if (!r.data) return <Page title={t('We can’t find that booking')}><Oops error={r.error} /><LinkButton to="/book" className="mt-4">{t('Book a visit')}</LinkButton></Page>
  const { visit: v, canChange, hasAccount } = r.data
  const s = cat?.settings
  const open = ['requested', 'confirmed'].includes(v.status)
  const isNew = q.has('new')
  const head = v.status === 'requested' ? t('We have your request') : v.status === 'confirmed' ? (isNew ? t('You’re booked') : t('See you soon')) : v.status === 'cancelled' ? t('This visit is cancelled') : v.status === 'done' ? t('Thank you for coming') : t('Your visit')
  return (
    <Page>
      <div className="grid gap-4">
        <header className="grid justify-items-center gap-2 pt-2 text-center">
          {v.status === 'requested' ? <Hourglass size={40} className="text-bronze" /> : v.status === 'confirmed' ? <CheckCircle2 size={44} className="text-good" /> : null}
          <h1 className="text-[30px] text-dark">{head}</h1>
          {v.status === 'requested' && <p className="max-w-[40ch] text-soft">{t('This time is held for you. We’ll confirm soon on your phone. This page updates by itself.')}</p>}
          {v.status === 'cancelled' && v.cancelledBy !== 'client' && <p className="max-w-[40ch] text-soft">{t('Sorry, we couldn’t do this time. Please choose another.')}</p>}
        </header>
        {q.has('photo') && <p className="rounded-xl bg-warnbg px-4 py-3 text-warn">{t('Your booking is saved, but the photo didn’t arrive. You can add it below.')}</p>}
        <Card className="grid gap-3">
          <div className="flex items-start justify-between gap-3"><p className="tnum text-xl font-medium">{longDate(v.date, l)}<br />{hm(v.start)} – {hm(v.end)}</p><Status s={v.status} /></div>
          <ul className="grid gap-2 border-t border-line pt-3">{v.items.map((i) => <li key={i.id} className="flex justify-between gap-3"><span>{(l === 'my' && i.serviceMy) || i.service}{i.consult && ` (${t('consultation')})`}<span className="block text-sm text-soft">{t('with {n}', { n: (l === 'my' && i.staffMy) || i.staff })}</span>{i.note && <span className="mt-1 block rounded-lg bg-sand px-3 py-2 text-sm">{i.note}</span>}</span>{s?.showPrices && !v.payment && <span className="tnum whitespace-nowrap text-soft">{i.consult ? t('Free') : i.price ? (i.priceFrom ? t('from {p}', { p: kyat(i.price) }) : kyat(i.price)) : ''}</span>}</li>)}</ul>
          {v.payment && <p className="tnum flex justify-between border-t border-line pt-3 font-medium"><span>{t('Paid')}</span>{kyat(v.payment.amount)}</p>}
          {open && s && <p className="flex items-start gap-2 border-t border-line pt-3 text-soft"><MapPin size={18} className="mt-1 shrink-0" />{s.address}</p>}
        </Card>
        {open && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Button look="plain" onClick={() => calendarFile(v, v.items.some((i) => i.discreet) ? s?.salonName ?? 'Stylist' : `${s?.salonName}: ${v.items.map((i) => i.service).join(', ')}`, s?.address ?? '')}><CalendarPlus size={18} />{t('Calendar')}</Button>
              <Button look="plain" onClick={() => void navigator.clipboard.writeText(`${location.origin}/v/${token}`).then(() => toast(t('Link copied. Keep it to change your visit later.')), () => toast(location.href))}><Copy size={18} />{t('Copy link')}</Button>
              {canChange && <><Button look="plain" onClick={() => setSheet('move')}>{t('Change time')}</Button><Button look="bad" onClick={() => setSheet('cancel')}>{t('Cancel visit')}</Button></>}
            </div>
            <label className="grid min-h-12 place-items-center rounded-full border border-dashed border-line text-cocoa focus-within:outline-2">{photo.isPending ? t('Sending…') : t('Add a photo for your stylist')}<input type="file" accept="image/*" className="sr-only" disabled={photo.isPending} onChange={(e) => { const f = e.target.files?.[0]; if (f) photo.mutate(f); e.target.value = '' }} /></label>
            <Oops error={photo.error} />
            {!canChange && s && <p className="text-center text-soft">{t('It’s less than {h} hours before your visit. To change it, please call us.', { h: s.changeWindowHours })} {s.phone && <a className="underline" href={`tel:${s.phone}`}>{s.phone}</a>}</p>}
            <p className="text-center text-sm text-soft">{t('If you’re more than {m} minutes late, we may need to shorten or move your visit.', { m: s?.lateMinutes ?? 15 })}</p>
          </>
        )}
        {!open && ['done', 'cancelled', 'no_show'].includes(v.status) && <LinkButton to={againLink(v.items)}>{t('Book again')}</LinkButton>}
        {!me && !hasAccount && (
          <Card className="grid gap-2 bg-sand"><h2 className="text-xl text-dark">{t('Keep your visits in one place')}</h2><p>{t('With an account you see your looks and notes, and book again in two taps.')}</p><LinkButton look="plain" to={`/signup?visit=${token}`}>{t('Create an account')}</LinkButton></Card>
        )}
      </div>
      {sheet === 'move' && (
        <Sheet title={t('Choose a new time')} onClose={() => setSheet(null)} foot={<Button className="w-full" disabled={!when} busy={move.isPending} onClick={() => move.mutate(undefined)}>{when ? t('Move to {d}, {t}', { d: longDate(when.date, l), t: hm(when.start) }) : t('Choose a time')}</Button>}>
          <TimePick ask={{ items: v.items.map((i) => ({ serviceId: i.serviceId, staffId: i.staffId })), moving: token }} date={date} setDate={setDate} value={when} onPick={setWhen} />
          <Oops error={move.error} />
        </Sheet>
      )}
      {sheet === 'cancel' && (
        <Sheet title={t('Cancel this visit?')} onClose={() => setSheet(null)} foot={<div className="grid grid-cols-2 gap-2"><Button look="plain" onClick={() => setSheet('move')}>{t('Change time')}</Button><Button look="bad" busy={cancel.isPending} onClick={() => cancel.mutate(undefined)}>{t('Yes, cancel')}</Button></div>}>
          <p>{t('Your time will be given to someone else. If only the time is wrong, you can move the visit instead.')}</p><Oops error={cancel.error} />
        </Sheet>
      )}
    </Page>
  )
}

export function Visits() {
  const me = useMe(); const home = useHome(); const t = useT()
  const last = localStorage.getItem('last-visit')
  if (me.isPending) return <Page><Spinner /></Page>
  if (!me.data) return <Page title={t('Your visits')}><div className="grid gap-3">{last && <LinkButton look="plain" to={`/v/${last}`}>{t('Open my last booking')}</LinkButton>}<Empty>{t('Sign in to see all your visits.')}</Empty><LinkButton to="/login">{t('Sign in')}</LinkButton><LinkButton to="/signup" look="quiet">{t('Create an account')}</LinkButton></div></Page>
  return (
    <Page title={t('Your visits')}>
      <Oops error={home.error} retry={() => void home.refetch()} />
      {home.isLoading && <Spinner />}
      {home.data && <div className="grid gap-3">{home.data.next.map((v) => <VisitCard key={v.id} v={v} />)}{!home.data.next.length && <Empty>{t('Nothing booked yet.')} <Link className="text-cocoa underline" to="/book">{t('Book a visit')}</Link></Empty>}{home.data.past.length > 0 && <h2 className="mt-4 text-xl text-dark">{t('Past visits')}</h2>}{home.data.past.map((v) => <VisitCard key={v.id} v={v} />)}</div>}
    </Page>
  )
}
export function Photos({ list }: { list: PhotoRef[] }) {
  const [big, setBig] = useState<PhotoRef | null>(null)
  const t = useT(); const { l } = useLocale()
  const word = { before: t('Before'), after: t('After'), request: t('Your idea') }
  useEffect(() => { if (!big) return; const f = (e: KeyboardEvent) => e.key === 'Escape' && setBig(null); addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [big])
  return <><div className="grid grid-cols-3 gap-2">{list.map((p) => <button key={p.id} onClick={() => setBig(p)} className="relative overflow-hidden rounded-xl bg-sand"><img src={p.url} alt={`${word[p.kind]}, ${longDate(p.date, l)}`} loading="lazy" className="aspect-square w-full object-cover" /><span className="absolute inset-x-0 bottom-0 bg-deep/70 px-2 py-0.5 text-left text-xs text-white">{word[p.kind]}</span></button>)}</div>
    {big && <Sheet title={`${word[big.kind]}, ${longDate(big.date, l)}`} onClose={() => setBig(null)}><img src={big.url} alt="" className="max-h-[70dvh] w-full rounded-xl object-contain" /></Sheet>}</>
}
export function Looks() {
  const home = useHome(); const t = useT(); const { l } = useLocale()
  const notes = home.data?.past.flatMap((v) => v.items.filter((i) => i.note).map((i) => ({ v, i }))) ?? []
  return (
    <Page title={t('My looks')}>
      {home.isLoading && <Spinner />}
      <Oops error={home.error} />
      {home.data && <div className="grid gap-6">{home.data.photos.length ? <Photos list={home.data.photos} /> : <Empty>{t('After your visits, photos of your looks appear here. Only you and the salon can see them.')}</Empty>}
        {notes.length > 0 && <section className="grid gap-3"><h2 className="text-xl text-dark">{t('Notes from your stylist')}</h2>{notes.map(({ v, i }) => <Card key={i.id}><p className="text-sm text-soft">{longDate(v.date, l)}, {(l === 'my' && i.serviceMy) || i.service}</p><p className="mt-1">{i.note}</p></Card>)}</section>}</div>}
    </Page>
  )
}
