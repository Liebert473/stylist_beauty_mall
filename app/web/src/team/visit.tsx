import { ArrowLeft, Camera } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { dateOf, dayLabel, hm, minOf } from '../../../shared/time.ts'
import type { ClientCard, Visit, VisitItem } from '../../../shared/types.ts'
import { api, post, shrink, useGet, useMe, useSend } from '../lib/api.ts'
import { useAnswers } from '../lib/answers.tsx'
import { Memory } from '../lib/card.tsx'
import { useLocale, useT } from '../lib/i18n.tsx'
import { Area, Button, Card, cx, Oops, Pills, Sheet, Spinner, Status, useToast } from '../lib/ui.tsx'

export function PhotoButton({ visitId, kind }: { visitId: string; kind: 'before' | 'after' }) {
  const t = useT(); const toast = useToast()
  const send = useSend(async (f: File) => api('POST', `/visits/${visitId}/photo/${kind}`, await shrink(f)), () => toast(t('Photo saved')))
  return <div><label className="flex min-h-12 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 focus-within:outline-2"><Camera size={19} />{send.isPending ? t('Sending…') : t(kind === 'before' ? 'Before photo' : 'After photo')}<input type="file" accept="image/*" capture="environment" className="sr-only" disabled={send.isPending} onChange={(e) => { const f = e.target.files?.[0]; if (f) send.mutate(f); e.target.value = '' }} /></label><Oops error={send.error} /></div>
}
function Clock({ i }: { i: VisitItem }) {
  const [now, set] = useState(minOf(Date.now())); const t = useT()
  useEffect(() => { const x = setInterval(() => set(minOf(Date.now())), 10_000); return () => clearInterval(x) }, [])
  const left = i.end - now
  return <p className={cx('tnum text-lg font-medium', left < 0 ? 'text-bad' : 'text-good')}>{left >= 0 ? t('{m} min left, until {t}', { m: left, t: hm(i.end) }) : t('{m} min over', { m: -left })}</p>
}
export function Finish({ v, i, close }: { v: Visit; i: VisitItem; close: () => void }) {
  const t = useT(); const [note, setNote] = useState(''); const [weeks, setWeeks] = useState<number>(i.returnWeeks)
  const send = useSend(() => post(`/visits/${v.id}/items/${i.id}/finish`, { note, nextWeeks: weeks }), close)
  const opts = [...new Set([0, 2, 3, 4, 6, 8, 12, i.returnWeeks])].sort((a, b) => a - b)
  return (
    <Sheet title={t('Finish')} onClose={close} foot={<Button className="w-full" busy={send.isPending} onClick={() => send.mutate(undefined)}>{t('Finish, send to front desk')}</Button>}>
      <Pills label={t('When should they come back?')} value={weeks} onChange={setWeeks} options={opts.map((w) => ({ v: w, l: w ? t(w === 1 ? '1 week' : '{n} weeks', { n: w }) : t('No need') }))} />
      <Area label={t('What did you do? (optional)')} hint={t('The client can read this in their app.')} placeholder={t('Colour number, length, products')} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      <PhotoButton visitId={v.id} kind="after" />
      <Oops error={send.error} />
    </Sheet>
  )
}
export function TeamVisit() {
  const { id } = useParams(); const t = useT(); const { l } = useLocale(); const me = useMe().data!; const toast = useToast(); const says = useAnswers()
  const r = useGet<{ visit: Visit; card: ClientCard }>(`/visits/${id}`)
  const [fin, setFin] = useState<VisitItem | null>(null)
  const act = useSend((p: { path: string; body?: unknown; ok?: string }) => post(`/visits/${id}/${p.path}`, p.body), (_, p) => { if (p.ok) toast(t(p.ok)) })
  const back = <Link to="/team" className="-ml-2 inline-flex min-h-11 items-center gap-1 px-2 text-cocoa"><ArrowLeft size={20} />{t('My day')}</Link>
  if (r.isPending) return <Spinner />
  if (!r.data) return <>{back}<Oops error={r.error} retry={() => void r.refetch()} /></>
  const { visit: v, card } = r.data
  const today = v.date === dateOf(Date.now())
  const mine = v.items.filter((i) => i.staffId === me.staffId)
  const other = v.items.filter((i) => i.staffId !== me.staffId)
  return (
    <div className="grid gap-4">
      <div>{back}</div>
      <header className="flex items-start justify-between gap-3"><div><h1 className="text-[28px] text-dark">{v.name}</h1><p className="tnum text-soft">{dayLabel(v.date, l)}, {hm(v.start)}{v.firstVisit && `, ${t('First visit').toLowerCase()}`}</p></div><Status s={v.status} /></header>
      {says(v.answers).length > 0 && <Card><h3 className="text-lg text-dark">{t('They told us')}</h3><ul className="mt-1 grid gap-0.5">{says(v.answers).map((a) => <li key={a.s} className={a.warn ? 'font-medium text-bad' : ''}>{a.s}</li>)}</ul></Card>}
      {v.deskNote && <p className="rounded-xl bg-warnbg px-4 py-3 text-warn">{v.deskNote}</p>}
      {v.wantsOtherTime && <p className="rounded-xl bg-warnbg px-4 py-3 text-warn">{t('You asked for another time. Front desk is working on it.')}</p>}
      {mine.map((i) => (
        <Card key={i.id} className="grid gap-3">
          <div><p className="text-lg font-medium">{(l === 'my' && i.serviceMy) || i.service}{i.consult && ` (${t('consultation')})`}</p><p className="tnum text-soft">{hm(i.start)} – {hm(i.end)}{i.room && `, ${i.room}`}</p></div>
          {i.state === 'started' && <Clock i={i} />}
          {i.state === 'finished' && <p className="text-good">{t('Finished')}{i.note && `. ${i.note}`}</p>}
          {['confirmed', 'arrived', 'in_service'].includes(v.status) && i.state === 'waiting' && (today ? <Button busy={act.isPending} onClick={() => act.mutate({ path: `items/${i.id}/start` })}>{t('Start')}</Button> : <p className="text-sm text-soft">{t('You can start this on the day of the visit.')}</p>)}
          {i.state === 'started' && <><Button onClick={() => setFin(i)}>{t('Finish')}</Button><div className="grid grid-cols-3 gap-2">{[10, 15, 30].map((m) => <Button key={m} look="plain" small disabled={act.isPending} onClick={() => act.mutate({ path: `items/${i.id}/extend`, body: { minutes: m }, ok: 'Time added' })}>{t('+{m} min', { m })}</Button>)}</div></>}
        </Card>
      ))}
      {['arrived', 'in_service', 'to_pay'].includes(v.status) && <div className="grid grid-cols-2 gap-2"><PhotoButton visitId={v.id} kind="before" /><PhotoButton visitId={v.id} kind="after" /></div>}
      {v.status === 'requested' && <Button busy={act.isPending} onClick={() => act.mutate({ path: 'accept', ok: 'Accepted' })}>{t('Accept this request')}</Button>}
      {['requested', 'confirmed'].includes(v.status) && !v.wantsOtherTime && <Button look="plain" busy={act.isPending} onClick={() => act.mutate({ path: 'other-time', ok: 'Front desk has been told' })}>{t('I need another time')}</Button>}
      {v.status === 'confirmed' && today && <Button look="plain" busy={act.isPending} onClick={() => act.mutate({ path: 'arrived' })}>{t('Client is here')}</Button>}
      <Oops error={act.error} />
      {other.length > 0 && <Card><h3 className="text-lg text-dark">{t('Also in this visit')}</h3>{other.map((i) => <p key={i.id} className="tnum text-soft">{hm(i.start)} {(l === 'my' && i.serviceMy) || i.service}, {(l === 'my' && i.staffMy) || i.staff}</p>)}</Card>}
      <Memory key={card.allergies + card.preferences} card={card} visitId={v.id} except={v.id} />
      {fin && <Finish v={v} i={fin} close={() => setFin(null)} />}
    </div>
  )
}
