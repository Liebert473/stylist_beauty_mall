import { Plus } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { dateOf, dayLabel, hm, isDate, longDate, minOf } from '../../../shared/time.ts'
import type { BoardStaff, Block, FollowUp, Visit, VisitItem } from '../../../shared/types.ts'
import { api, post, useCatalog, useGet, useSend } from '../lib/api.ts'
import { DayNav } from '../lib/day-nav.tsx'
import { Avatar, Button, cx, Input, kyat, Oops, Select, Sheet, Spinner, Status, useToast } from '../lib/ui.tsx'
import { NewBooking, type Start } from './new.tsx'
import { SendReturn, SendVisit } from './send.tsx'
import { VisitSheet } from './visit-sheet.tsx'
import { Link } from 'react-router'
import { parseHm } from '../../../shared/time.ts'

interface Day { date: string; closed: string | null; visits: Visit[]; blocks: Block[]; paid: { count: number; amount: number }; staff: BoardStaff[] }
interface Todo { requests: Visit[]; toMove: Visit[]; toPay: Visit[]; toConfirm: Visit[]; toRemind: Visit[]; due: FollowUp[]; duplicates: { id: string; name: string; phone: string | null; mainId: string }[]; daysOff: (Block & { name: string })[] }
const PX = 1.35
const TINT: Record<string, string> = { requested: 'border-warn bg-warnbg border-dashed', confirmed: 'border-info bg-infobg', arrived: 'border-bronze bg-gold', in_service: 'border-dark bg-cocoa text-white', to_pay: 'border-good bg-goodbg', done: 'border-line bg-sand text-soft', no_show: 'border-bad bg-badbg text-bad' }

export function DeskToday() {
  const [q, setQ] = useSearchParams()
  const today = dateOf(Date.now())
  const date = isDate(q.get('date')) ? q.get('date')! : today
  const open = q.get('visit')
  const set = (p: Record<string, string | null>) => setQ((old) => { const n = new URLSearchParams(old); for (const [k, v] of Object.entries(p)) { if (v) n.set(k, v); else n.delete(k) } return n }, { replace: true })
  const day = useGet<Day>(`/desk/day?date=${date}`, { every: 120_000 }); const todo = useGet<Todo>('/desk/todo', { every: 120_000 })
  const [make, setMake] = useState<Start | null>(null); const [tab, setTab] = useState<'board' | 'todo'>('board'); const [block, setBlock] = useState<Partial<Block> | null>(null)
  const toast = useToast()
  const T = todo.data
  const n = T ? T.requests.length + T.toMove.length + T.toPay.length + T.toConfirm.length + T.toRemind.length + T.due.length + T.duplicates.length + T.daysOff.length : 0
  const show = (id: string) => set({ visit: id })
  const left = day.data?.visits.filter((v) => ['requested', 'confirmed', 'arrived', 'in_service', 'to_pay'].includes(v.status)).length ?? 0
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <DayNav date={date} set={(d) => set({ date: d === today ? null : d })} />
        {day.data && <p className="tnum text-soft">{day.data.visits.length} booked, {left} to go{day.data.paid.count > 0 && `, ${kyat(day.data.paid.amount)} received`}</p>}
        <div className="ml-auto flex flex-wrap gap-2"><Button small look="plain" onClick={() => setBlock({ date })}>Block time</Button><Button small look="plain" onClick={() => setMake({ walkin: true })}>Walk-in</Button><Button small onClick={() => setMake({ date })}><Plus size={18} />New booking</Button></div>
      </div>
      <div className="flex gap-2 xl:hidden">{(['board', 'todo'] as const).map((x) => <button key={x} aria-pressed={tab === x} onClick={() => setTab(x)} className={cx('min-h-11 flex-1 rounded-full border', tab === x ? 'border-dark bg-dark text-gold' : 'border-line bg-white')}>{x === 'board' ? 'Board' : `To do${n ? ` (${n})` : ''}`}</button>)}</div>
      <div className="grid items-start gap-5 xl:grid-cols-[21rem_minmax(0,1fr)]">
        <div className={cx(tab !== 'todo' && 'hidden xl:block')}><Oops error={todo.error} retry={() => void todo.refetch()} />{todo.isPending ? <Spinner /> : T && <TodoList T={T} show={show} none={n === 0} />}</div>
        <div className={cx('min-w-0', tab !== 'board' && 'hidden xl:block')}><Oops error={day.error} retry={() => void day.refetch()} />{day.isPending ? <Spinner /> : day.data && <Board d={day.data} show={show} make={(s) => setMake({ ...s, date })} edit={setBlock} />}</div>
      </div>
      {open && <VisitSheet key={open} id={open} close={() => set({ visit: null })} />}
      {make && <NewBooking init={make} close={(v) => { setMake(null); if (v) { toast(`Booked ${v.name}`); set({ date: v.date === today ? null : v.date, visit: v.source === 'walkin' ? null : v.id }) } }} />}
      {block && <BlockSheet b={block} staff={day.data?.staff ?? []} close={(m) => { setBlock(null); if (m) toast(m) }} />}
    </div>
  )
}

function TodoList({ T, show, none }: { T: Todo; show: (id: string) => void; none: boolean }) {
  const off = useSend((p: { id: string; approve: boolean }) => post(`/owner/day-off/${p.id}`, { approve: p.approve }))
  const accept = useSend((id: string) => post(`/visits/${id}/accept`))
  if (none) return <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-soft">All done. Nothing is waiting.</p>
  const line = (v: Visit) => <button className="block w-full text-left" onClick={() => show(v.id)}><span className="flex items-start justify-between gap-2"><span className="font-medium underline decoration-line underline-offset-4">{v.name}</span>{v.firstVisit && <span className="rounded-full bg-gold px-2 text-sm">New</span>}</span><span className="tnum block text-sm text-soft">{dayLabel(v.date, 'en')} {hm(v.start)}, {v.items.map((i) => (i.discreet ? 'Private service' : i.service)).join(', ')} with {[...new Set(v.items.map((i) => i.staff))].join(', ')}</span></button>
  const group = <X,>(title: string, hint: string, xs: X[], row: (x: X) => ReactNode, key: (x: X) => string) => xs.length > 0 && <section><h2 className="text-lg text-dark">{title} <span className="tnum font-sans text-soft">{xs.length}</span></h2><p className="mb-2 text-sm text-soft">{hint}</p><ul className="grid gap-2">{xs.slice(0, 20).map((x) => <li key={key(x)} className="grid gap-2 rounded-2xl border border-line bg-white p-3">{row(x)}</li>)}</ul></section>
  const id = (v: Visit) => v.id
  return (
    <div className="grid gap-6">
      {group('Ready to pay', 'Finished with their stylist.', T.toPay, (v) => <>{line(v)}<Button small onClick={() => show(v.id)}>Take payment</Button></>, id)}
      {group('Requests to answer', 'Their time is held until you answer.', T.requests, (v) => <>{line(v)}<div className="flex gap-2"><Button small busy={accept.isPending && accept.variables === v.id} onClick={() => accept.mutate(v.id)}>Accept</Button><Button small look="plain" onClick={() => show(v.id)}>Look first</Button></div></>, id)}
      <Oops error={accept.error} />
      {group('Find a new time', 'Their stylist is off, or asked for another time.', T.toMove, (v) => <>{line(v)}<Button small look="plain" onClick={() => show(v.id)}>Move or call</Button></>, id)}
      {group('Send confirmations', 'Confirmed, but not told on Viber yet.', T.toConfirm, (v) => <>{line(v)}<SendVisit v={v} kind="confirm" /></>, id)}
      {group('Remind for tomorrow', 'A short message cuts no-shows.', T.toRemind, (v) => <>{line(v)}<SendVisit v={v} kind="remind" /></>, id)}
      {group('Invite back', 'It’s time for their next visit.', T.due, (f) => <><div><Link className="font-medium underline decoration-line underline-offset-4" to={`/desk/clients/${f.clientId}`}>{f.name}</Link><p className="text-sm text-soft">{f.discreet ? 'Private service' : f.service} with {f.staff}, due {longDate(f.dueOn, 'en')}</p></div><SendReturn f={f} /></>, (f) => f.id)}
      {group('Days off to approve', 'Bookings on that day will show under “Find a new time”.', T.daysOff, (b) => <><p><span className="font-medium">{b.name}</span>, {longDate(b.date, 'en')}{b.reason && <span className="block text-sm text-soft">{b.reason}</span>}</p><div className="flex gap-2"><Button small disabled={off.isPending} onClick={() => off.mutate({ id: b.id, approve: true })}>Approve</Button><Button small look="plain" disabled={off.isPending} onClick={() => off.mutate({ id: b.id, approve: false })}>Not possible</Button></div></>, (b) => b.id)}
      {group('Same phone number', 'A new account uses a known client’s number. Check in person, then join the two.', T.duplicates, (d) => <Link className="font-medium underline decoration-line underline-offset-4" to={`/desk/clients/${d.mainId}`}>{d.name}</Link>, (d) => d.id)}
    </div>
  )
}

function Board({ d, show, make, edit }: { d: Day; show: (id: string) => void; make: (s: Start) => void; edit: (b: Partial<Block>) => void }) {
  const cat = useCatalog().data
  const box = useRef<HTMLDivElement>(null)
  const today = d.date === dateOf(Date.now())
  const [now, setNow] = useState(minOf(Date.now()))
  useEffect(() => { const x = setInterval(() => setNow(minOf(Date.now())), 60_000); return () => clearInterval(x) }, [])
  const items = d.visits.flatMap((v) => v.items.map((i) => ({ v, i })))
  const lo = Math.floor(Math.min(cat?.settings.openMin ?? 570, ...d.staff.flatMap((s) => (s.hours ? [s.hours[0]] : [])), ...items.map((x) => x.i.start)) / 60) * 60
  const hi = Math.ceil(Math.max(cat?.settings.closeMin ?? 1140, ...d.staff.flatMap((s) => (s.hours ? [s.hours[1]] : [])), ...items.map((x) => x.i.end)) / 60) * 60
  const y = (m: number) => (m - lo) * PX
  useEffect(() => { if (today) box.current?.scrollTo({ top: Math.max(0, y(now) - 160) }) }, [d.date]) // eslint-disable-line
  const people = d.staff.filter((s) => s.hours || items.some((x) => x.i.staffId === s.id))
  if (!people.length) return <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-soft">Nobody is working on this day.{d.closed && ` ${d.closed}.`} Set working hours under Team.</p>
  const tile = ({ v, i }: { v: Visit; i: VisitItem }) => {
    const h = Math.max(26, (i.end - i.start) * PX - 2)
    return (
      <button key={i.id} onClick={() => show(v.id)} style={{ top: y(i.start), height: h }} className={cx('absolute z-10 overflow-hidden rounded-lg border-l-4 px-2 py-1 text-left text-sm leading-tight shadow-sm hover:brightness-97', TINT[v.status], i.overlap ? 'left-1/3 right-1 z-20 ring-2 ring-white' : 'inset-x-1')}>
        <span className="block truncate font-medium">{v.name}{v.wantsOtherTime && ' (move)'}</span>
        {h > 38 && <span className="block truncate opacity-85">{i.discreet ? 'Private service' : i.service}</span>}
        {h > 56 && <span className="tnum block truncate opacity-85">{hm(i.start)} – {hm(i.end)}{i.room && `, ${i.room}`}</span>}
      </button>
    )
  }
  return (
    <div className="grid gap-2">
      {d.closed && <p className="rounded-xl bg-warnbg px-4 py-3 text-warn">The salon is closed on this day: {d.closed}. Clients can’t book online.</p>}
      <div ref={box} className="isolate max-h-[calc(100dvh-13rem)] min-h-96 overflow-auto rounded-2xl border border-line bg-white">
        <div className="grid min-w-fit" style={{ gridTemplateColumns: `3.25rem repeat(${people.length}, minmax(9rem, 1fr))` }}>
          <div className="sticky left-0 top-0 z-40 border-b border-line bg-white" />
          {people.map((s) => <div key={s.id} className="sticky top-0 z-30 flex items-center gap-2 border-b border-l border-line bg-white px-2 py-2"><Avatar name={s.name} photo={s.photo} size={34} /><span className="min-w-0 leading-tight"><span className="block truncate font-medium">{s.name}</span><span className="block truncate text-xs text-soft">{s.title}</span></span></div>)}
          <div className="sticky left-0 z-30 border-r border-line bg-white" style={{ height: y(hi) }}>{Array.from({ length: (hi - lo) / 60 }, (_, k) => <span key={k} className="tnum absolute right-2 -translate-y-1/2 bg-white text-xs text-soft" style={{ top: k ? k * 60 * PX : 8 }}>{hm(lo + k * 60)}</span>)}</div>
          {people.map((s) => (
            <div key={s.id} className="relative border-l border-line" style={{ height: y(hi), backgroundImage: `repeating-linear-gradient(to bottom, var(--color-line) 0 1px, transparent 1px ${60 * PX}px)` }}>
              {s.hours && <button tabIndex={-1} aria-label={`New booking with ${s.name}`} className="absolute inset-x-0 hover:bg-gold/10" style={{ top: y(s.hours[0]), height: (s.hours[1] - s.hours[0]) * PX }} onClick={(e) => { const m = s.hours![0] + (e.clientY - e.currentTarget.getBoundingClientRect().top) / PX; make({ staffId: s.id, start: Math.floor(m / 15) * 15 }) }} />}
              {(s.hours ? [[lo, s.hours[0]], [s.hours[1], hi]] : [[lo, hi]]).filter(([a, b]) => b! > a!).map(([a, b]) => <div key={a} className="absolute inset-x-0 bg-sand/80" style={{ top: y(a!), height: (b! - a!) * PX }} />)}
              {d.blocks.filter((b) => b.staffId === s.id).map((b) => { const a = Math.max(lo, b.start); const z = Math.min(hi, b.end); return z > a && <button key={b.id} onClick={() => edit(b)} className="absolute inset-x-1 z-5 overflow-hidden rounded-lg border border-line px-2 py-1 text-left text-sm text-soft" style={{ top: y(a), height: (z - a) * PX - 2, background: 'repeating-linear-gradient(135deg, var(--color-sand) 0 8px, var(--color-cream) 8px 16px)' }}>{b.kind === 'day_off' ? 'Day off' : 'Blocked'}{b.reason && `: ${b.reason}`}</button> })}
              {items.filter((x) => x.i.staffId === s.id && x.v.status !== 'no_show').map(tile)}
              {today && now > lo && now < hi && <div className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-bad" style={{ top: y(now) }} />}
            </div>
          ))}
        </div>
      </div>
      {d.visits.some((v) => v.status === 'no_show') && <p className="flex flex-wrap items-center gap-2 text-sm text-soft">Did not come: {d.visits.filter((v) => v.status === 'no_show').map((v) => <button key={v.id} className="min-h-9 text-cocoa underline" onClick={() => show(v.id)}>{v.name}, {hm(v.start)}</button>)}</p>}
      <div className="flex flex-wrap gap-1.5">{(['requested', 'confirmed', 'arrived', 'in_service', 'to_pay', 'done'] as const).map((s) => <Status key={s} s={s} />)}</div>
    </div>
  )
}
function BlockSheet({ b, staff, close }: { b: Partial<Block>; staff: BoardStaff[]; close: (m?: string) => void }) {
  const [staffId, setStaff] = useState(b.staffId ?? staff.find((s) => s.hours)?.id ?? staff[0]?.id ?? ''); const [date, setDate] = useState(b.date!); const [from, setFrom] = useState('13:00'); const [to, setTo] = useState('14:00'); const [off, setOff] = useState(false); const [reason, setReason] = useState('')
  const add = useSend(() => post<{ affected: number }>('/desk/block', { staffId, date, start: parseHm(from) ?? 0, end: parseHm(to) ?? 0, reason, dayOff: off }), (r) => close(r.affected ? `Saved. ${r.affected} client${r.affected > 1 ? 's need' : ' needs'} a new time.` : 'Saved'))
  const drop = useSend(() => api('DELETE', `/team/block/${b.id}`), () => close('Time is open again'))
  if (b.id) return <Sheet title={b.kind === 'day_off' ? 'Day off' : 'Blocked time'} onClose={() => close()} foot={<Button className="w-full" look="plain" busy={drop.isPending} onClick={() => drop.mutate(undefined)}>Open this time again</Button>}><p>{staff.find((s) => s.id === b.staffId)?.name}, {longDate(b.date!, 'en')}{b.kind === 'block' && `, ${hm(b.start!)} – ${hm(b.end!)}`}{b.reason && `. ${b.reason}`}</p><Oops error={drop.error} /></Sheet>
  return (
    <Sheet title="Block time" onClose={() => close()} foot={<Button className="w-full" busy={add.isPending} disabled={!staffId} onClick={() => add.mutate(undefined)}>{off ? 'Mark as day off' : 'Block this time'}</Button>}>
      <Select label="Who" value={staffId} onChange={(e) => setStaff(e.target.value)}>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
      <Input label="Day" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-cocoa" checked={off} onChange={(e) => setOff(e.target.checked)} />The whole day (sick or day off)</label>
      {!off && <div className="grid grid-cols-2 gap-3"><Input label="From" type="time" step={300} value={from} onChange={(e) => setFrom(e.target.value)} /><Input label="To" type="time" step={300} value={to} onChange={(e) => setTo(e.target.value)} /></div>}
      <Input label="Reason (optional)" value={reason} maxLength={100} onChange={(e) => setReason(e.target.value)} />
      <Oops error={add.error} />
    </Sheet>
  )
}
