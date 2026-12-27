import { Camera, Plus } from 'lucide-react'
import { useState } from 'react'
import { showPhone } from '../../../shared/phone.ts'
import { ASK_LABEL, ASKS, MODE_LABEL, MODES, type Ask, type Mode, type Settings } from '../../../shared/rules.ts'
import { addDays, dateOf, hm, longDate, parseHm } from '../../../shared/time.ts'
import type { Service } from '../../../shared/types.ts'
import type { Numbers } from '../../../worker/reports.ts'
import { api, get, post, shrink, useCatalog, useGet, useSend } from '../lib/api.ts'
import { SendAccess } from '../desk/send.tsx'
import { Area, Avatar, Button, Card, Check, cx, Empty, Input, kyat, NumberInput, Oops, Pills, Select, Sheet, Spinner, useToast } from '../lib/ui.tsx'

interface Person { id: string; name: string; nameMy: string; title: string; gender: 'female' | 'male' | null; active: boolean; userId: string | null; photo: string | null; services: string[]; hours: { weekday: number; start: number; end: number }[] }
interface Login { id: string; name: string; phone: string | null; role: 'stylist' | 'desk' | 'owner'; active: boolean; ready: boolean }
interface Room { id: string; name: string; kind: 'private' | 'bed'; active: boolean }
interface Setup { settings: Settings; rooms: Room[]; closures: { day: string; reason: string }[]; staff: Person[]; logins: Login[]; daysOff: { id: string; name: string; date: string; status: 'approved' | 'pending'; reason: string }[] }
const useSetup = () => useGet<Setup>('/owner/setup')
const H1 = ({ children }: { children: string }) => <h1 className="text-[28px] text-dark">{children}</h1>
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/* ---- reports ---- */
const pct = (a: number | null, b: number) => (a === null || !b ? '–' : `${Math.round((a / b) * 100)}%`)
const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, 'A year']] as const
export function Reports() {
  const [days, setDays] = useState<number>(30); const [by, setBy] = useState<'staff' | 'services'>('staff')
  const to = dateOf(Date.now()); const from = addDays(to, 1 - days)
  const r = useGet<{ all: Numbers | null; staff: Numbers[]; services: Numbers[] }>(`/owner/reports?from=${from}&to=${to}`, { keep: true })
  const a = r.data?.all
  const tile = (big: string, name: string, sub: string) => <Card><p className="tnum font-display text-4xl text-cocoa">{big}</p><p className="mt-1 font-medium">{name}</p><p className="tnum text-sm text-soft">{sub}</p></Card>
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><H1>Reports</H1><Pills value={days} onChange={setDays} options={RANGES.map(([v, l]) => ({ v, l }))} /></div>
      <Oops error={r.error} retry={() => void r.refetch()} />{r.isPending && <Spinner />}
      {r.data && !a && <Empty>No bookings in this period yet.</Empty>}
      {a && <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tile(pct(a.rebooked, a.visits), 'Booked again before leaving', `${a.rebooked} of ${a.visits} finished visits`)}
          {tile(pct(a.back90, a.back90Of), 'Came back within 90 days', a.back90Of ? `${a.back90} of ${a.back90Of} visits old enough to tell` : 'Needs visits at least 90 days old')}
          {tile(a.chair === null ? '–' : `${Math.round(a.chair * 100)}%`, 'Chair time used', 'Booked time out of working hours')}
          {tile(pct(a.noShows, a.noShowOf), 'Did not come', `${a.noShows} of ${a.noShowOf} clients expected`)}
          {tile(pct(a.online, a.booked), 'Booked online', `${a.online} of ${a.booked} bookings, without walk-ins`)}
          {tile(kyat(a.amount), 'Received', `${a.visits} finished visit${a.visits === 1 ? '' : 's'}`)}
        </div>
        <div className="flex gap-2">{(['staff', 'services'] as const).map((x) => <button key={x} aria-pressed={by === x} onClick={() => setBy(x)} className={cx('min-h-11 rounded-full border px-4', by === x ? 'border-dark bg-dark text-gold' : 'border-line bg-white')}>{x === 'staff' ? 'By stylist' : 'By service'}</button>)}</div>
        <div className="overflow-x-auto rounded-2xl border border-line bg-white"><table className="tnum w-full min-w-[44rem] text-right"><thead className="text-sm text-soft"><tr>{['', 'Visits', 'Booked again', 'Back in 90 days', ...(by === 'staff' ? ['Chair time'] : []), 'Did not come', 'Received'].map((h) => <th key={h} scope="col" className="px-3 py-3 font-medium first:text-left">{h}</th>)}</tr></thead><tbody>{r.data![by].map((x) => <tr key={x.id} className="border-t border-line"><th scope="row" className="px-3 py-2.5 text-left font-medium">{x.name}</th><td className="px-3">{x.visits}</td><td className="px-3">{pct(x.rebooked, x.visits)}</td><td className="px-3">{pct(x.back90, x.back90Of)}</td>{by === 'staff' && <td className="px-3">{x.chair === null ? '–' : `${Math.round(x.chair * 100)}%`}</td>}<td className="px-3">{pct(x.noShows, x.noShowOf)}</td><td className="px-3 whitespace-nowrap">{kyat(x.amount)}</td></tr>)}</tbody></table></div>
        <p className="text-sm text-soft">When a visit has more than one service, its payment is shared between them by list price.</p>
      </>}
    </div>
  )
}

/* ---- services ---- */
const BLANK: Omit<Service, 'id' | 'sort'> = { categoryId: 'hair', name: '', nameMy: '', minutes: 60, price: 0, priceFrom: false, mode: 'instant', ask: 'none', askMinutes: 0, consultMinutes: 30, roomKind: null, femaleOnly: false, discreet: false, hasWait: false, returnWeeks: 4, addon: false, active: true }
export function Services() {
  const c = useCatalog(); const [edit, setEdit] = useState<(Partial<Service> & typeof BLANK) | null>(null); const toast = useToast()
  if (!c.data) return c.isPending ? <Spinner /> : <Oops error={c.error} />
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6"><div className="flex items-center justify-between"><H1>Services</H1><Button small onClick={() => setEdit({ ...BLANK })}><Plus size={18} />Add service</Button></div>
      {c.data.categories.map((k) => <section key={k.id}><h2 className="mb-2 text-xl text-dark">{k.name}</h2><ul className="grid overflow-hidden rounded-2xl border border-line bg-white">{c.data.services.filter((s) => s.categoryId === k.id).map((s) => <li key={s.id} className="border-t border-line first:border-0"><button onClick={() => setEdit(s)} className={cx('flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sand/50', !s.active && 'opacity-50')}><span className="min-w-0 flex-1"><span className="block font-medium">{s.name}{!s.active && ' (hidden)'}</span><span className="tnum block text-sm text-soft">{s.minutes} min, {MODE_LABEL[s.mode].toLowerCase()}{s.returnWeeks > 0 && `, back in ${s.returnWeeks} weeks`}</span></span><span className="tnum whitespace-nowrap">{s.priceFrom && 'from '}{kyat(s.price)}</span></button></li>)}</ul></section>)}
      {edit && <EditService s={edit} cats={c.data.categories} close={(m) => { setEdit(null); if (m) toast(m) }} />}
    </div>
  )
}
const WHY: Record<Mode, string> = { instant: 'Clients book a free time and it’s confirmed.', request: 'The time is held and the salon confirms, for work that needs a look first.', private: 'Booked instantly in a private room or bed.', consult: 'Clients book a free consultation first; you book the session.', event: 'Clients choose when to be ready; the salon confirms.' }
function EditService({ s, cats, close }: { s: Partial<Service> & typeof BLANK; cats: { id: string; name: string }[]; close: (m?: string) => void }) {
  const [f, setF] = useState(s); const set = (p: Partial<typeof f>) => setF({ ...f, ...p })
  const save = useSend(() => { const { sort: _, ...b } = f; return post('/owner/services', b) }, () => close('Saved'))
  return (
    <Sheet side title={s.id ? s.name : 'New service'} onClose={() => close()} foot={<div className="grid gap-2"><Oops error={save.error} /><Button className="w-full" busy={save.isPending} disabled={f.name.trim().length < 2} onClick={() => save.mutate(undefined)}>Save</Button></div>}>
      <Input label="Name" value={f.name} onChange={(e) => set({ name: e.target.value })} /><Input label="Name in Burmese" lang="my" value={f.nameMy} onChange={(e) => set({ nameMy: e.target.value })} />
      <Select label="Group" value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>{cats.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</Select>
      <div className="grid grid-cols-2 gap-3"><NumberInput label="Minutes" value={f.minutes} min={5} max={720} onValue={(minutes) => set({ minutes })} /><NumberInput label="Price (Ks)" value={f.price} onValue={(price) => set({ price })} /></div>
      <Check label="Show as “from” this price" checked={f.priceFrom} onChange={(priceFrom) => set({ priceFrom })} />
      <Select label="How it’s booked" hint={WHY[f.mode]} value={f.mode} onChange={(e) => set({ mode: e.target.value as Mode })}>{MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</Select>
      {f.mode === 'consult' && <NumberInput label="Consultation minutes" value={f.consultMinutes} min={10} max={180} onValue={(consultMinutes) => set({ consultMinutes })} />}
      <Select label="Ask the client about" value={f.ask} onChange={(e) => set({ ask: e.target.value as Ask })}>{ASKS.map((a) => <option key={a} value={a}>{ASK_LABEL[a]}</option>)}</Select>
      {['hair', 'gel', 'lash'].includes(f.ask) && <NumberInput label={{ hair: 'Extra minutes for long hair', gel: 'Extra minutes to take off old gel', lash: 'Minutes saved on a refill' }[f.ask as 'hair']} value={f.askMinutes} max={240} onValue={(askMinutes) => set({ askMinutes })} />}
      <Select label="Needs a room" value={f.roomKind ?? ''} onChange={(e) => set({ roomKind: e.target.value || null })}><option value="">No</option><option value="private">Private room</option><option value="bed">Spa bed</option></Select>
      <NumberInput label="Come back after (weeks)" hint="0 means no reminder. The stylist can change it for each client." value={f.returnWeeks} max={52} onValue={(returnWeeks) => set({ returnWeeks })} />
      <Check label="Female staff only" checked={f.femaleOnly} onChange={(femaleOnly) => set({ femaleOnly })} />
      <Check label="Keep it private" hint="Messages and the shared board say “Private service”." checked={f.discreet} onChange={(discreet) => set({ discreet })} />
      <Check label="Has waiting time" hint="Front desk may fit a quick service in while the colour sets." checked={f.hasWait} onChange={(hasWait) => set({ hasWait })} />
      <Check label="Clients can book it" checked={f.active} onChange={(active) => set({ active })} />
    </Sheet>
  )
}

/* ---- team ---- */
export function Team() {
  const r = useSetup(); const c = useCatalog().data; const toast = useToast()
  const [edit, setEdit] = useState<Person | null>(null); const [login, setLogin] = useState<{ staff?: Person } | null>(null); const [sent, setSent] = useState<{ name: string; phone: string; token: string } | null>(null)
  const off = useSend((p: { id: string; approve: boolean }) => post(`/owner/day-off/${p.id}`, { approve: p.approve }))
  const active = useSend((p: Login) => post(`/owner/logins/${p.id}/active`, { active: !p.active }))
  const link = useSend(async (p: Login) => ({ ...(await post<{ token: string; phone: string }>(`/owner/logins/${p.id}/link`)), name: p.name }), setSent)
  if (!r.data || !c) return r.error ? <Oops error={r.error} /> : <Spinner />
  const blank: Person = { id: '', name: '', nameMy: '', title: '', gender: null, active: true, userId: null, photo: null, services: [], hours: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: r.data!.settings.openMin, end: r.data!.settings.closeMin })) }
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-7">
      <section className="grid gap-3"><div className="flex items-center justify-between"><H1>Team</H1><Button small onClick={() => setEdit(blank)}><Plus size={18} />Add person</Button></div>
        <ul className="grid gap-2 md:grid-cols-2">{r.data.staff.map((p) => { const l = r.data!.logins.find((x) => x.id === p.userId); return <li key={p.id} className={cx('grid gap-2 rounded-2xl border border-line bg-white p-4', !p.active && 'opacity-60')}><button className="flex items-center gap-3 text-left" onClick={() => setEdit(p)}><Avatar name={p.name} photo={p.photo} size={48} /><span className="min-w-0 flex-1"><span className="block font-medium underline decoration-line underline-offset-4">{p.name}{!p.active && ' (not working)'}</span><span className="block truncate text-sm text-soft">{p.title}</span><span className="block text-sm text-soft">{p.services.length} services, {p.hours.length} days a week</span></span></button>{l ? <p className="text-sm text-soft">{l.ready ? 'Uses the app' : 'Invited, hasn’t opened the link yet'}</p> : p.active && <Button small look="plain" className="justify-self-start" onClick={() => setLogin({ staff: p })}>Give app access</Button>}</li> })}</ul></section>
      {sent && <SendAccess kind="invite" name={sent.name} phone={sent.phone} token={sent.token} locale="my" />}
      <section className="grid gap-3"><h2 className="text-xl text-dark">Days off</h2>{r.data.daysOff.length ? <ul className="grid gap-2">{r.data.daysOff.map((d) => <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white px-4 py-2.5"><span className="flex-1"><span className="font-medium">{d.name}</span>, {longDate(d.date, 'en')}{d.reason && <span className="text-soft"> ({d.reason})</span>}</span>{d.status === 'pending' ? <><Button small disabled={off.isPending} onClick={() => off.mutate({ id: d.id, approve: true })}>Approve</Button><Button small look="plain" disabled={off.isPending} onClick={() => off.mutate({ id: d.id, approve: false })}>Not possible</Button></> : <span className="text-sm text-good">Approved</span>}</li>)}</ul> : <p className="text-soft">No days off coming up.</p>}<Oops error={off.error} /></section>
      <section className="grid gap-3"><div className="flex items-center justify-between"><h2 className="text-xl text-dark">Logins</h2><Button small look="plain" onClick={() => setLogin({})}><Plus size={18} />Front desk login</Button></div>
        <ul className="grid gap-2">{r.data.logins.map((l) => <li key={l.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-4 py-2.5"><span className="min-w-40 flex-1"><span className="font-medium">{l.name}</span><span className="tnum block text-sm text-soft">{{ owner: 'Owner', desk: 'Front desk', stylist: 'Stylist' }[l.role]}, {showPhone(l.phone) || 'no phone yet'}{!l.active && ', switched off'}</span></span>{l.phone && l.active && <Button small look="quiet" busy={link.isPending && link.variables.id === l.id} onClick={() => link.mutate(l)}>New link</Button>}<Button small look="quiet" disabled={active.isPending} onClick={() => active.mutate(l)}>{l.active ? 'Switch off' : 'Switch on'}</Button></li>)}</ul><Oops error={active.error ?? link.error} /></section>
      {edit && <EditPerson p={edit} close={(m) => { setEdit(null); if (m) toast(m) }} />}
      {login && <NewLogin staff={login.staff} close={(x) => { setLogin(null); if (x) { setSent(x); scrollTo({ top: 0 }) } }} />}
    </div>
  )
}
function NewLogin({ staff, close }: { staff?: Person; close: (x?: { name: string; phone: string; token: string }) => void }) {
  const [name, setName] = useState(staff?.name ?? ''); const [phone, setPhone] = useState(''); const [role, setRole] = useState<'stylist' | 'desk' | 'owner'>(staff ? 'stylist' : 'desk')
  const send = useSend(() => post<{ token: string; phone: string }>('/owner/logins', { name, phone, role, staffId: staff?.id ?? null }), (r) => close({ ...r, name }))
  return <Sheet title={staff ? `App access for ${staff.name}` : 'New login'} onClose={() => close()} foot={<Button className="w-full" busy={send.isPending} onClick={() => send.mutate(undefined)}>Make invite link</Button>}><Input label="Name" value={name} onChange={(e) => setName(e.target.value)} /><Input label="Phone number" type="tel" placeholder="09 420 118 220" value={phone} onChange={(e) => setPhone(e.target.value)} hint="They sign in with this number." /><Pills label="They work as" value={role} onChange={setRole} options={[...(staff ? [{ v: 'stylist' as const, l: 'Stylist' }] : []), { v: 'desk', l: 'Front desk' }, { v: 'owner', l: 'Owner' }]} /><p className="text-sm text-soft">{role === 'stylist' ? 'Sees only their own clients and day.' : role === 'desk' ? 'Runs the calendar, clients and payments.' : 'Sees and changes everything.'}</p><Oops error={send.error} /></Sheet>
}
function EditPerson({ p, close }: { p: Person; close: (m?: string) => void }) {
  const c = useCatalog().data!
  const [f, setF] = useState(p); const set = (x: Partial<Person>) => setF({ ...f, ...x })
  const save = useSend(async () => { const { userId: _u, photo: _p, id, ...b } = f; return post<{ id: string }>('/owner/staff', { ...b, ...(id && { id }) }) }, () => close('Saved'))
  const photo = useSend(async (file: File) => { await api('POST', `/owner/staff/${p.id}/photo`, await shrink(file, 500)); return get<Setup>('/owner/setup') }, (s) => set({ photo: s.staff.find((x) => x.id === p.id)?.photo ?? null }))
  const hour = (d: number, k: 'start' | 'end', v: string) => { const m = parseHm(v); if (m !== null) set({ hours: f.hours.map((h) => (h.weekday === d ? { ...h, [k]: m } : h)) }) }
  const pad = (m: number) => hm(m).padStart(5, '0')
  return (
    <Sheet side title={p.id ? p.name : 'New person'} onClose={() => close()} foot={<div className="grid gap-2"><Oops error={save.error} /><Button className="w-full" busy={save.isPending} disabled={f.name.trim().length < 2} onClick={() => save.mutate(undefined)}>Save</Button></div>}>
      {p.id && <label className="flex items-center gap-3 focus-within:outline-2"><Avatar name={f.name} photo={f.photo} size={64} /><span className="inline-flex min-h-11 items-center gap-2 text-cocoa underline"><Camera size={18} />{photo.isPending ? 'Sending…' : 'Change photo'}</span><input type="file" accept="image/*" className="sr-only" onChange={(e) => { const x = e.target.files?.[0]; if (x) photo.mutate(x); e.target.value = '' }} /></label>}
      <Oops error={photo.error} />
      <Input label="Name" value={f.name} onChange={(e) => set({ name: e.target.value })} /><Input label="Name in Burmese" lang="my" value={f.nameMy} onChange={(e) => set({ nameMy: e.target.value })} /><Input label="What they do" placeholder="Hair and make up" value={f.title} onChange={(e) => set({ title: e.target.value })} />
      <Pills label="For services with female staff only" value={f.gender ?? undefined} onChange={(gender) => set({ gender })} options={[{ v: 'female', l: 'Woman' }, { v: 'male', l: 'Man' }]} />
      <fieldset className="grid gap-1"><legend className="mb-1 font-medium text-dark">Working days</legend>{[1, 2, 3, 4, 5, 6, 0].map((d) => { const h = f.hours.find((x) => x.weekday === d); return <div key={d} className="flex min-h-12 flex-wrap items-center gap-2"><label className="flex w-34 items-center gap-2"><input type="checkbox" className="size-5 accent-cocoa" checked={!!h} onChange={() => set({ hours: h ? f.hours.filter((x) => x.weekday !== d) : [...f.hours, { weekday: d, start: f.hours[0]?.start ?? 570, end: f.hours[0]?.end ?? 1140 }] })} />{DAYS[d]}</label>{h ? <><input aria-label={`${DAYS[d]} from`} type="time" step={300} className="rounded-lg border border-line bg-white px-2 py-1.5" value={pad(h.start)} onChange={(e) => hour(d, 'start', e.target.value)} />–<input aria-label={`${DAYS[d]} to`} type="time" step={300} className="rounded-lg border border-line bg-white px-2 py-1.5" value={pad(h.end)} onChange={(e) => hour(d, 'end', e.target.value)} /></> : <span className="text-soft">Off</span>}</div> })}</fieldset>
      <fieldset className="grid gap-3"><legend className="mb-1 font-medium text-dark">Services they do</legend>{c.categories.map((k) => { const ss = c.services.filter((s) => s.categoryId === k.id); return <div key={k.id}><p className="text-sm text-soft">{k.name}</p>{ss.map((s) => <Check key={s.id} label={s.name} checked={f.services.includes(s.id)} onChange={(on) => set({ services: on ? [...f.services, s.id] : f.services.filter((x) => x !== s.id) })} />)}</div> })}</fieldset>
      <Check label="Working at the salon" hint="Switch off when someone leaves. Their history stays, and their clients appear under “Find a new time”." checked={f.active} onChange={(active) => set({ active })} />
    </Sheet>
  )
}

/* ---- house rules ---- */
export function Rules() {
  const r = useSetup()
  if (!r.data) return r.error ? <Oops error={r.error} /> : <Spinner />
  return <div className="mx-auto grid w-full max-w-3xl gap-7"><H1>House rules</H1><Main s={r.data.settings} /><Rooms list={r.data.rooms} /><Closed list={r.data.closures} /><Import /></div>
}
function Main({ s }: { s: Settings }) {
  const [f, setF] = useState(s); const set = (p: Partial<Settings>) => setF({ ...f, ...p }); const toast = useToast()
  const save = useSend(() => api('PUT', '/owner/settings', f), () => toast('Saved'))
  const time = (k: 'openMin' | 'closeMin', label: string) => <Input label={label} type="time" step={300} value={hm(f[k]).padStart(5, '0')} onChange={(e) => { const m = parseHm(e.target.value); if (m !== null) set({ [k]: m }) }} />
  return (
    <Card className="grid gap-5">
      <h2 className="text-xl text-dark">Salon</h2>
      <Input label="Salon name" value={f.salonName} onChange={(e) => set({ salonName: e.target.value })} /><Input label="Address" value={f.address} onChange={(e) => set({ address: e.target.value })} />
      <div className="grid gap-3 sm:grid-cols-2"><Input label="Phone clients can call" type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} /><Input label="Viber number" type="tel" value={f.viber} onChange={(e) => set({ viber: e.target.value })} />{time('openMin', 'Opens')}{time('closeMin', 'Closes')}</div>
      <h2 className="border-t border-line pt-5 text-xl text-dark">Booking</h2>
      <Pills label="Offer times every" value={f.slotStep} onChange={(slotStep) => set({ slotStep: slotStep as 15 })} options={[15, 30, 60].map((v) => ({ v, l: `${v} min` }))} />
      <div className="grid gap-3 sm:grid-cols-2">
        <NumberInput label="Notice before a visit (minutes)" value={f.noticeMinutes} max={2880} onValue={(noticeMinutes) => set({ noticeMinutes })} />
        <NumberInput label="Book ahead up to (days)" value={f.maxDaysAhead} min={7} max={180} onValue={(maxDaysAhead) => set({ maxDaysAhead })} />
        <NumberInput label="Clients can change until (hours before)" value={f.changeWindowHours} max={168} onValue={(changeWindowHours) => set({ changeWindowHours })} />
        <NumberInput label="Late after (minutes)" value={f.lateMinutes} min={5} max={120} onValue={(lateMinutes) => set({ lateMinutes })} />
        <NumberInput label="Answer requests within (minutes)" value={f.replyMinutes} min={10} max={1440} onValue={(replyMinutes) => set({ replyMinutes })} />
        <NumberInput label="Ask for approval after no-shows" value={f.noShowLimit} min={1} max={10} onValue={(noShowLimit) => set({ noShowLimit })} />
      </div>
      <div><Check label="Clients can book online" checked={f.onlineBooking} onChange={(onlineBooking) => set({ onlineBooking })} /><Check label="Front desk confirms first-time clients" checked={f.confirmFirstTime} onChange={(confirmFirstTime) => set({ confirmFirstTime })} /><Check label="Show prices to clients" checked={f.showPrices} onChange={(showPrices) => set({ showPrices })} /><Check label="Stylists can see phone numbers" checked={f.stylistsSeePhones} onChange={(stylistsSeePhones) => set({ stylistsSeePhones })} /></div>
      <Oops error={save.error} /><Button className="justify-self-start" busy={save.isPending} disabled={JSON.stringify(f) === JSON.stringify(s)} onClick={() => save.mutate(undefined)}>Save house rules</Button>
    </Card>
  )
}
function Rooms({ list }: { list: Room[] }) {
  const [name, setName] = useState(''); const [kind, setKind] = useState<Room['kind']>('bed')
  const save = useSend((r: Partial<Room>) => post('/owner/rooms', r), (_, r) => { if (!r.id) setName('') })
  return <Card className="grid gap-3"><h2 className="text-xl text-dark">Rooms and beds</h2><p className="text-soft">Two clients can’t be booked into the same one.</p><ul>{list.map((r) => <li key={r.id} className="flex items-center justify-between gap-3 border-t border-line py-2 first:border-0"><span className={r.active ? '' : 'text-soft line-through'}>{r.name}<span className="block text-sm text-soft">{r.kind === 'private' ? 'Private room' : 'Spa bed'}</span></span><Button small look="quiet" disabled={save.isPending} onClick={() => save.mutate({ ...r, active: !r.active })}>{r.active ? 'Stop using' : 'Use again'}</Button></li>)}</ul><div className="flex flex-wrap items-end gap-2"><div className="min-w-44 flex-1"><Input label="Add another" placeholder="Spa bed 3" value={name} onChange={(e) => setName(e.target.value)} /></div><Pills value={kind} onChange={setKind} options={[{ v: 'bed', l: 'Bed' }, { v: 'private', l: 'Private room' }]} /><Button disabled={!name.trim()} busy={save.isPending} onClick={() => save.mutate({ name, kind, active: true })}>Add</Button></div><Oops error={save.error} /></Card>
}
function Closed({ list }: { list: Setup['closures'] }) {
  const [day, setDay] = useState(addDays(dateOf(Date.now()), 1)); const [reason, setReason] = useState('')
  const save = useSend((b: { day: string; reason?: string; open?: boolean }) => post('/owner/closures', b), () => setReason(''))
  return <Card className="grid gap-3"><h2 className="text-xl text-dark">Closed days</h2>{!list.length && <p className="text-soft">None planned.</p>}<ul>{list.map((d) => <li key={d.day} className="flex items-center justify-between gap-3 border-t border-line py-2 first:border-0"><span>{longDate(d.day, 'en')}{d.reason && `, ${d.reason}`}</span><Button small look="quiet" disabled={save.isPending} onClick={() => save.mutate({ day: d.day, open: true })}>Open again</Button></li>)}</ul><div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"><Input label="Day" type="date" value={day} onChange={(e) => setDay(e.target.value)} /><Input label="Reason" placeholder="Thingyan" value={reason} onChange={(e) => setReason(e.target.value)} /><Button busy={save.isPending} onClick={() => save.mutate({ day, reason })}>Close this day</Button></div><Oops error={save.error} /></Card>
}
function Import() {
  const [text, setText] = useState('')
  const rows = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = /^(.*?)[\s,;:\t]*((?:\+|0|9|[၀၉])[\d၀-၉\s\-+()]{6,})$/.exec(l); return m ? { name: m[1]!.trim(), phone: m[2]!.trim() } : { name: l, phone: '' } })
  const send = useSend(async () => { let added = 0; let known = 0; const bad: string[] = []; for (let i = 0; i < rows.length; i += 500) { const r = await post<{ added: number; known: number; bad: string[] }>('/owner/import', { rows: rows.slice(i, i + 500) }); added += r.added; known += r.known; bad.push(...r.bad) } return { added, known, bad } }, (r) => setText(r.bad.join('\n')))
  return <Card className="grid gap-3"><h2 className="text-xl text-dark">Add your regular clients</h2><Area label="One client on each line: name, then phone" rows={6} placeholder={'Daw Khin Khin, 09 420 118 220\nMa Su, 09 777 123 456'} value={text} onChange={(e) => setText(e.target.value)} />{send.data && <p role="status" className="text-good">{send.data.added} added, {send.data.known} already there.{send.data.bad.length > 0 && <span className="text-bad"> {send.data.bad.length} couldn’t be read. They’re still in the box above, so you can fix them.</span>}</p>}<Oops error={send.error} /><Button className="justify-self-start" disabled={!rows.length} busy={send.isPending} onClick={() => send.mutate(undefined)}>{rows.length ? `Add ${rows.length} client${rows.length > 1 ? 's' : ''}` : 'Add clients'}</Button></Card>
}

/* ---- history ---- */
interface Entry { id: string | number; actor: string; action: string; target: string; at: string }
export function Log() {
  const [more, setMore] = useState<Entry[]>([]); const r = useGet<Entry[]>('/owner/log')
  const list = [...(r.data ?? []), ...more.filter((m) => !r.data?.some((x) => x.id === m.id))]
  const load = useSend(() => get<Entry[]>(`/owner/log?before=${encodeURIComponent(list.at(-1)!.at)}`), (x) => setMore([...more, ...x]))
  return <div className="mx-auto grid w-full max-w-3xl gap-4"><H1>History</H1><p className="text-soft">Who changed what, newest first.</p><Oops error={r.error} />{r.isPending && <Spinner />}{r.data && !list.length && <Empty>Nothing yet.</Empty>}<ul className="rounded-2xl border border-line bg-white empty:hidden">{list.map((x) => <li key={x.id} className="flex flex-wrap gap-x-3 border-t border-line px-4 py-2.5 first:border-0"><span className="tnum w-32 shrink-0 text-sm text-soft">{new Date(x.at).toLocaleString('en-GB', { timeZone: 'Asia/Yangon', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span><span className="min-w-0 flex-1"><span className="font-medium">{x.actor}</span> {x.action}{x.target && <span className="block text-soft">{x.target}</span>}</span></li>)}</ul>{list.length >= 60 && load.data?.length !== 0 && <Button look="plain" className="justify-self-center" busy={load.isPending} onClick={() => load.mutate(undefined)}>Show older</Button>}</div>
}
