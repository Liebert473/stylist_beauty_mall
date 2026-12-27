import { CalendarDays, ChevronRight, MapPin, Phone, RotateCcw } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { normalPhone, showPhone } from '../../../shared/phone.ts'
import { dayLabel, daysBetween, dateOf, hm, longDate } from '../../../shared/time.ts'
import type { FollowUp, PhotoRef, Visit } from '../../../shared/types.ts'
import { useCatalog, useGet, useMe } from '../lib/api.ts'
import { useLocale, useName, useT } from '../lib/i18n.tsx'
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Card, LinkButton, Oops, Spinner, Status } from '../lib/ui.tsx'
import { homeOf } from '../lib/home-of.ts'
import { Page } from './shell.tsx'

export interface HomeData { next: Visit[]; past: Visit[]; followUps: FollowUp[]; photos: PhotoRef[] }
export const useHome = () => { const me = useMe().data; return useGet<HomeData>(me?.role === 'client' ? '/me/home' : null) }
export const againLink = (items: { serviceId: string; staffId: string | null }[], on?: string) => `/book?items=${items.map((i) => `${i.serviceId}:${i.staffId ?? ''}`).join(',')}${on ? `&on=${on}` : ''}`

export function VisitCard({ v }: { v: Visit }) {
  const t = useT(); const { l } = useLocale()
  return (
    <Item asChild variant="outline"><Link to={`/v/${v.token}`} className="flex-nowrap">
      <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-muted text-center leading-tight"><span className="tnum text-xl font-medium">{+v.date.slice(8)}</span><span className="max-w-13 truncate text-xs text-muted-foreground">{longDate(v.date, l).split(' ')[l === 'my' ? 0 : 2]}</span></span>
      <span className="min-w-0 flex-1"><span className="tnum block font-medium">{dayLabel(v.date, l)}, {hm(v.start)}</span><span className="block truncate text-muted-foreground">{v.items.map((i) => (l === 'my' && i.serviceMy) || i.service).join(', ')}</span><span className="block truncate text-sm text-muted-foreground">{t('with {n}', { n: [...new Set(v.items.map((i) => (l === 'my' && i.staffMy) || i.staff))].join(', ') })}</span></span>
      <span className="grid justify-items-end gap-1"><Status s={v.status} /><ChevronRight size={18} className="text-muted-foreground" /></span>
    </Link></Item>
  )
}
export function Home() {
  const me = useMe(); const cat = useCatalog(); const home = useHome()
  const t = useT(); const n = useName(); const { l } = useLocale()
  if (me.data && me.data.role !== 'client') return <Navigate to={homeOf(me.data)} replace />
  if (cat.isPending || me.isPending) return <Page><Spinner /></Page>
  const c = cat.data
  const next = home.data?.next[0]
  const last = home.data?.past[0]
  const due = home.data?.followUps ?? []
  const today = dateOf(Date.now())
  return (
    <Page>
      <Oops error={cat.error ?? home.error} retry={() => { void cat.refetch(); void home.refetch() }} />
      <section className="-mx-4 -mt-5 mb-6 bg-deep px-5 pb-7 pt-5 text-white">
        <h1 className="text-[32px] text-gold">{me.data ? t('Mingalaba, {n}', { n: me.data.name }) : t('Your time to feel beautiful')}</h1>
        <p className="mt-2 max-w-[42ch] text-white/85">{next ? t('We’re looking forward to seeing you.') : t('Choose a service, your stylist and a time. It takes about a minute.')}</p>
        <LinkButton to="/book" variant="gold" className="mt-5 w-full sm:w-auto">{t('Book a visit')}</LinkButton>
      </section>
      {next && <section className="mb-7 grid gap-3"><h2 className="text-xl text-dark">{t('Your next visit')}</h2><VisitCard v={next} /></section>}
      {due.length > 0 && (
        <section className="mb-7 grid gap-3">
          <h2 className="text-xl text-dark">{t('Keep it looking fresh')}</h2>
          {due.map((f) => (
            <Item key={f.id} variant="outline">
              <ItemMedia><CalendarDays className="text-ring" /></ItemMedia>
              <ItemContent><ItemTitle>{(l === 'my' && f.serviceMy) || f.service}</ItemTitle><ItemDescription>{daysBetween(today, f.dueOn) <= 0 ? t('Due now, with {s}', { s: (l === 'my' && f.staffMy) || f.staff }) : t('Best around {d}, with {s}', { d: longDate(f.dueOn, l), s: (l === 'my' && f.staffMy) || f.staff })}</ItemDescription></ItemContent>
              <LinkButton size="sm" to={againLink([f], f.dueOn > today ? f.dueOn : undefined)}>{t('Book')}</LinkButton>
            </Item>
          ))}
        </section>
      )}
      {last && !next && !due.length && (
        <Item variant="outline" className="mb-7"><ItemMedia><RotateCcw className="text-ring" /></ItemMedia><ItemContent><ItemTitle>{t('Same as last time?')}</ItemTitle><ItemDescription>{last.items.map((i) => (l === 'my' && i.serviceMy) || i.service).join(', ')}</ItemDescription></ItemContent><LinkButton size="sm" to={againLink(last.items)}>{t('Book')}</LinkButton></Item>
      )}
      <h2 className="mb-3 text-xl text-dark">{t('Our services')}</h2>
      <div className="grid grid-cols-4 gap-x-3 gap-y-4">
        {c?.categories.filter((x) => c.services.some((s) => s.categoryId === x.id)).map((x) => <Link key={x.id} to={`/book?category=${x.id}`} className="grid content-start justify-items-center gap-2 text-center text-[15px] leading-snug">{x.photo && <img src={x.photo} alt="" loading="lazy" className="aspect-square w-full max-w-24 rounded-full border-2 border-gold object-cover" />}{n(x)}</Link>)}
      </div>
      {c && (
        <Card className="mt-8 grid gap-2">
          <h2 className="text-xl text-dark">{t('Find us')}</h2>
          <p className="flex items-start gap-2"><MapPin size={20} className="mt-0.5 shrink-0 text-ring" /><a className="underline decoration-border underline-offset-4" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.settings.salonName} ${c.settings.address}`)}`}>{c.settings.address}</a></p>
          {c.settings.phone && <p className="flex items-center gap-2"><Phone size={20} className="shrink-0 text-ring" /><a className="tnum underline decoration-border underline-offset-4" href={`tel:${c.settings.phone}`}>{showPhone(normalPhone(c.settings.phone) ?? c.settings.phone)}</a></p>}
          <p className="tnum text-muted-foreground">{t('Open {a} to {b}', { a: hm(c.settings.openMin), b: hm(c.settings.closeMin) })}</p>
        </Card>
      )}
    </Page>
  )
}
