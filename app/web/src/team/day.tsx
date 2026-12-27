import { DoorClosed, Lock, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Link, useSearchParams } from 'react-router'
import { addDays, dateOf, hm, isDate, longDate, minOf, parseHm } from '../../../shared/time.ts'
import type { Block, Visit, VisitItem } from '../../../shared/types.ts'
import type { Numbers } from '../../../worker/reports.ts'
import { api, post, useGet, useSend } from '../lib/api.ts'
import { DayNav } from '../lib/day-nav.tsx'
import { useLocale, useT } from '../lib/i18n.tsx'
import { Badge } from '@/components/ui/badge'
import { Item } from '@/components/ui/item'
import { DateInput } from '../lib/date.tsx'
import { Button, Card, cx, Empty, Input, Oops, Sheet, Spinner, Status } from '../lib/ui.tsx'

interface Day { staffId: string; date: string; visits: Visit[]; hours: [number, number] | null; blocks: Block[] }
export function TeamDay() {
  const [q, setQ] = useSearchParams()
  const today = dateOf(Date.now())
  const date = isDate(q.get('date')) ? q.get('date')! : today
  const r = useGet<Day>(`/team/day?date=${date}`)
  const t = useT(); const { l } = useLocale();
  const [sheet, setSheet] = useState<'block' | 'off' | null>(null)
  const drop = useSend((id: string) => api('DELETE', `/team/block/${id}`))
  type Row = { at: number; v?: Visit; i?: VisitItem; b?: Block }
  const rows: Row[] = r.data ? [...r.data.visits.flatMap((v) => v.items.filter((i) => i.staffId === r.data!.staffId).map((i) => ({ at: i.start, v, i }))), ...r.data.blocks.map((b) => ({ at: b.start, b }))].sort((a, b) => a.at - b.at) : []
  const now = minOf(Date.now())
  const live = rows.filter((x) => x.i && !['done', 'no_show'].includes(x.v!.status) && x.i.state !== 'finished')
  const first = date === today ? live[0]?.i?.id : undefined
  return (
    <div className="grid gap-4">
      <DayNav date={date} set={(d) => setQ(d === today ? {} : { date: d }, { replace: true })} />
      <Oops error={r.error} retry={() => void r.refetch()} />
      {r.isPending && <Spinner />}
      {r.data && <p className="tnum text-muted-foreground">{r.data.hours ? t('You work {a} to {b}', { a: hm(r.data.hours[0]), b: hm(r.data.hours[1]) }) : t('You don’t work on this day')}{live.length > 0 && `, ${t('{n} to go', { n: live.length })}`}</p>}
      {r.data && !rows.length && <Empty>{t('No clients yet on this day.')}</Empty>}
      <ul className="grid gap-3">{rows.map(({ v, i, b }) => b ? (
        <li key={b.id}><Item variant="outline" size="sm" className="border-dashed bg-transparent text-muted-foreground"><Lock size={18} /><span className="tnum flex-1">{b.kind === 'day_off' ? t(b.status === 'pending' ? 'Day off, waiting for the owner' : 'Day off') : `${hm(b.start)} – ${hm(b.end)}`}{b.reason && ` · ${b.reason}`}</span>{(b.kind === 'block' || b.status === 'pending') && <Button variant="ghost" size="icon" aria-label={t('Open this time again')} disabled={drop.isPending} onClick={() => drop.mutate(b.id)}><Trash2 /></Button>}</Item></li>
      ) : v && i && (
        <li key={i.id}><Link to={`/team/visit/${v.id}`}><Card className={cx(i.id === first && 'border-primary ring-1 ring-primary', (v.status === 'done' || i.state === 'finished') && 'opacity-65')}>
          <div className="flex items-start justify-between gap-2"><p className="tnum text-lg font-medium">{hm(i.start)} – {hm(i.end)}</p><Status s={v.status} /></div>
          <p className="mt-0.5 text-lg">{v.name}{v.firstVisit && <Badge variant="gold" className="ml-2">{t('First visit')}</Badge>}</p>
          <p className="text-muted-foreground">{(l === 'my' && i.serviceMy) || i.service}{i.consult && ` (${t('consultation')})`}</p>
          {i.room && <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"><DoorClosed size={15} />{i.room}</p>}
          {i.id === first && v.status === 'confirmed' && i.start < now - 5 && <p className="mt-2 text-sm text-warn">{t('Should be here by now.')}</p>}
        </Card></Link></li>
      ))}</ul>
      <div className="grid grid-cols-2 gap-2"><Button variant="outline" onClick={() => setSheet('block')}>{t('Block time')}</Button><Button variant="outline" onClick={() => setSheet('off')}>{t('Ask for a day off')}</Button></div>
      <Oops error={drop.error} />
      {sheet && <Off kind={sheet} date={date} close={(m) => { setSheet(null); if (m) toast(m) }} />}
    </div>
  )
}
function Off({ kind, date: d0, close }: { kind: 'block' | 'off'; date: string; close: (m?: string) => void }) {
  const t = useT()
  const [date, setDate] = useState(kind === 'off' ? addDays(dateOf(Date.now()), 1) : d0)
  const [a, setA] = useState('13:00'); const [b, setB] = useState('14:00'); const [reason, setReason] = useState('')
  const send = useSend(() => (kind === 'off' ? post('/team/day-off', { date, reason }) : post('/team/block', { date, start: parseHm(a) ?? -1, end: parseHm(b) ?? -1, reason })), () => close(t(kind === 'off' ? 'Sent to the owner' : 'Time blocked')))
  return (
    <Sheet title={t(kind === 'off' ? 'Ask for a day off' : 'Block time')} onClose={() => close()} foot={<Button className="w-full" busy={send.isPending} onClick={() => send.mutate(undefined)}>{t(kind === 'off' ? 'Send to the owner' : 'Block this time')}</Button>}>
      <DateInput label={t('Day')} value={date} onValue={setDate} />
      {kind === 'block' && <div className="grid grid-cols-2 gap-3"><Input label={t('From')} type="time" step={300} value={a} onChange={(e) => setA(e.target.value)} /><Input label={t('To')} type="time" step={300} value={b} onChange={(e) => setB(e.target.value)} /></div>}
      <Input label={t('Reason (optional)')} value={reason} maxLength={100} onChange={(e) => setReason(e.target.value)} />
      <Oops error={send.error} />
    </Sheet>
  )
}
const pct = (a: number | null, b: number) => (a === null || !b ? '–' : `${Math.round((a / b) * 100)}%`)
export function TeamResults() {
  const r = useGet<Numbers[]>('/team/results'); const t = useT(); const { l } = useLocale()
  const n = r.data?.[0]
  const today = dateOf(Date.now())
  const box = (big: string, name: string, help: string) => <Card><p className="tnum font-display text-4xl text-primary">{big}</p><p className="mt-1 font-medium">{name}</p><p className="text-sm text-muted-foreground">{help}</p></Card>
  return (
    <div className="grid gap-4"><h1 className="text-[28px] text-dark">{t('My results')}</h1><p className="text-muted-foreground">{t('{a} to {b}', { a: longDate(addDays(today, -30), l), b: longDate(today, l) })}</p>
      {r.isPending && <Spinner />}<Oops error={r.error} />
      {r.data && !n && <Empty>{t('Your numbers appear after your first finished visits.')}</Empty>}
      {n && <div className="grid gap-3 sm:grid-cols-2">{box(String(n.visits), t('Finished visits'), t('Clients you looked after'))}{box(pct(n.rebooked, n.visits), t('Booked again before leaving'), t('{a} of {b} clients', { a: n.rebooked, b: n.visits }))}{box(n.chair === null ? '–' : `${Math.round(n.chair * 100)}%`, t('Chair time used'), t('Booked time out of your working hours'))}{box(pct(n.noShows, n.noShowOf), t('Did not come'), t('{a} of {b} clients', { a: n.noShows, b: n.noShowOf }))}</div>}
    </div>
  )
}
