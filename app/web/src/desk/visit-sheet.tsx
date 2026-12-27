import { Phone } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { showPhone } from '../../../shared/phone.ts'
import { PAY_METHODS } from '../../../shared/rules.ts'
import { addDays, dateOf, dayLabel, hm, longDate, minOf } from '../../../shared/time.ts'
import type { ClientCard, Visit, VisitItem } from '../../../shared/types.ts'
import { post, useCatalog, useGet, useMe, useSend } from '../lib/api.ts'
import { useAnswers } from '../lib/answers.tsx'
import { Memory } from '../lib/card.tsx'
import { TimePick, type Pick } from '../lib/time-pick.tsx'
import { Area, Button, Card, Check, Input, kyat, NumberInput, Oops, Pills, Select, Sheet, Spinner, Status, useToast } from '../lib/ui.tsx'
import { Finish } from '../team/visit.tsx'
import { SendVisit } from './send.tsx'

export const FROM: Record<string, string> = { online: 'Booked online', desk: 'Booked at the desk', phone: 'Booked by phone', viber: 'Booked on Viber', tiktok: 'Booked on TikTok', walkin: 'Walk-in' }
type Mode = 'move' | 'pay' | 'cancel' | 'arrive' | 'void' | null

export function VisitSheet({ id, close }: { id: string; close: () => void }) {
  const r = useGet<{ visit: Visit; card: ClientCard }>(`/visits/${id}`)
  const me = useMe().data!; const says = useAnswers(); const toast = useToast()
  const [mode, setMode] = useState<Mode>(null); const [fin, setFin] = useState<VisitItem | null>(null); const [note, setNote] = useState<string | null>(null)
  const act = useSend((p: { path: string; body?: unknown; ok?: string }) => post(`/visits/${id}/${p.path}`, p.body), (_, p) => { setMode(null); setNote(null); if (p.ok) toast(p.ok) })
  if (!r.data) return <Sheet side title="Booking" onClose={close}>{r.isPending ? <Spinner /> : <Oops error={r.error} />}</Sheet>
  const { visit: v, card } = r.data
  const today = v.date === dateOf(Date.now())
  const go = (path: string, ok?: string, body?: unknown) => act.mutate({ path, ok, body })
  const movable = ['requested', 'confirmed', 'arrived'].includes(v.status)
  const late = v.status === 'confirmed' && today && v.start < minOf(Date.now())
  return (
    <Sheet side title={v.name} onClose={close}>
      <div className="flex flex-wrap items-center gap-2"><Status s={v.status} />{v.firstVisit && <span className="rounded-full bg-gold px-2.5 py-0.5 text-sm">First visit</span>}{card.noShows > 0 && <span className="rounded-full bg-badbg px-2.5 py-0.5 text-sm text-bad">{card.noShows} no-show{card.noShows > 1 && 's'}</span>}<span className="text-sm text-soft">{FROM[v.source]}</span></div>
      <Card className="grid gap-3">
        <p className="tnum text-xl font-medium">{dayLabel(v.date, 'en')}, {hm(v.start)} – {hm(v.end)}</p>
        {v.items.map((i) => (
          <div key={i.id} className="grid gap-2 border-t border-line pt-3">
            <div className="flex justify-between gap-3"><span>{i.service}{i.consult && ' (consultation)'}<span className="tnum block text-sm text-soft">{hm(i.start)} – {hm(i.end)}, {i.staff}{i.anyStaff && ' (client chose anyone)'}{i.room && `, ${i.room}`}</span>{i.note && <span className="block text-sm">{i.note}</span>}</span><span className="tnum whitespace-nowrap text-soft">{i.price ? (i.priceFrom ? 'from ' : '') + kyat(i.price) : ''}</span></div>
            {today && ['confirmed', 'arrived', 'in_service'].includes(v.status) && i.state !== 'finished' && <div className="flex flex-wrap gap-2">{i.state === 'waiting' ? <Button small look="plain" disabled={act.isPending} onClick={() => go(`items/${i.id}/start`)}>Start</Button> : <><Button small look="plain" onClick={() => setFin(i)}>Finish</Button><Button small look="quiet" disabled={act.isPending} onClick={() => go(`items/${i.id}/extend`, 'Time added', { minutes: 15 })}>+15 min</Button></>}</div>}
          </div>
        ))}
        {v.payment && <p className="tnum flex justify-between border-t border-line pt-3 font-medium"><span>Paid by {v.payment.method}{v.payment.discount > 0 && <span className="block text-sm font-normal text-soft">Discount {kyat(v.payment.discount)}</span>}</span>{kyat(v.payment.amount)}</p>}
      </Card>
      {v.phone && <a href={`tel:${v.phone}`} className="tnum inline-flex min-h-11 items-center gap-2 justify-self-start text-cocoa underline"><Phone size={18} />{showPhone(v.phone)}{!v.phoneVerified && <span className="text-sm text-soft no-underline">(not checked yet)</span>}</a>}
      {v.wantsOtherTime && <p className="rounded-xl bg-warnbg px-4 py-3 text-warn">The stylist asked for another time.</p>}
      {says(v.answers).length > 0 && <ul className="rounded-xl bg-sand px-4 py-3">{says(v.answers).map((a) => <li key={a.s} className={a.warn ? 'font-medium text-bad' : ''}>{a.s}</li>)}</ul>}

      {v.status === 'requested' && <div className="flex flex-wrap gap-2"><Button busy={act.isPending} onClick={() => go('accept', 'Accepted')}>Accept</Button><Button look="plain" onClick={() => setMode('move')}>Offer another time</Button><Button look="bad" onClick={() => setMode('cancel')}>Decline</Button></div>}
      {v.status === 'confirmed' && today && <Button onClick={() => (v.phone && !v.phoneVerified ? setMode('arrive') : go('arrived'))} busy={act.isPending}>Client is here</Button>}
      {v.status === 'to_pay' && <Button onClick={() => setMode('pay')}>Take payment</Button>}
      {movable && v.status !== 'requested' && <div className="flex flex-wrap gap-2"><Button small look="plain" onClick={() => setMode('move')}>Move</Button><Button small look="bad" onClick={() => setMode('cancel')}>Cancel visit</Button>{late && <Button small look="bad" disabled={act.isPending} onClick={() => go('no-show', 'Marked as a no-show')}>Didn’t come</Button>}</div>}
      {(v.status === 'arrived' || v.status === 'no_show') && <Button small look="quiet" className="justify-self-start" disabled={act.isPending} onClick={() => go('undo')}>Undo “{v.status === 'arrived' ? 'arrived' : 'did not come'}”</Button>}
      <Oops error={act.error} />
      {v.status === 'confirmed' && !v.confirmedMsgAt && <SendVisit v={v} kind="confirm" />}
      {v.status === 'confirmed' && v.confirmedMsgAt && <div className="grid gap-1"><p className="text-sm text-soft">Confirmation sent.{v.remindedAt && ' Reminder sent.'}</p>{!v.remindedAt && <SendVisit v={v} kind="remind" />}</div>}
      {v.status === 'cancelled' && v.cancelledBy !== 'client' && <SendVisit v={v} kind="cancelled" />}
      {me.role === 'owner' && v.payment && <Button small look="quiet" className="justify-self-start" onClick={() => setMode('void')}>Correct this payment</Button>}

      {note === null ? <button className="min-h-11 justify-self-start text-left text-cocoa underline" onClick={() => setNote(v.deskNote)}>{v.deskNote ? `Private note: ${v.deskNote}` : 'Add a private note'}</button> : <div className="grid gap-2"><Area label="Private note for the team" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /><Button small className="justify-self-start" busy={act.isPending} onClick={() => go('note', 'Saved', { deskNote: note })}>Save note</Button></div>}
      <Memory key={card.allergies + card.preferences} card={card} visitId={v.id} except={v.id} />
      <Link to={`/desk/clients/${v.clientId}`} className="inline-flex min-h-11 items-center text-cocoa underline">Open client record</Link>

      {fin && <Finish v={v} i={fin} close={() => setFin(null)} />}
      {mode === 'move' && <Move v={v} close={(m) => { setMode(null); if (m) toast(m) }} />}
      {mode === 'pay' && <Pay v={v} close={(m) => { setMode(null); if (m) toast(m) }} />}
      {mode === 'arrive' && <Sheet title="Check the phone number" onClose={() => setMode(null)} foot={<div className="grid grid-cols-2 gap-2"><Button look="plain" busy={act.isPending} onClick={() => go('arrived')}>Not now</Button><Button busy={act.isPending} onClick={() => go('arrived', 'Number checked', { verified: true })}>Yes, it’s right</Button></div>}><p>Ask {v.name}: is this your number?</p><p className="tnum text-2xl font-medium">{showPhone(v.phone)}</p><p className="text-soft">Once it’s checked, their next online bookings are confirmed straight away.</p></Sheet>}
      {mode === 'cancel' && <Why title={v.status === 'requested' ? 'Decline this request?' : 'Cancel this visit?'} button={v.status === 'requested' ? 'Decline' : 'Cancel visit'} busy={act.isPending} close={() => setMode(null)} go={(reason) => go('cancel', undefined, { reason, declined: v.status === 'requested' })} text="The time becomes free again. You can message the client right after." />}
      {mode === 'void' && <Why title="Correct this payment?" button="Remove payment" need busy={act.isPending} close={() => setMode(null)} go={(reason) => go('void-payment', 'Payment removed', { reason })} text="The payment is crossed out and kept in the history. Then take the right payment." />}
    </Sheet>
  )
}
function Why({ title, text, button, need, busy, go, close }: { title: string; text: string; button: string; need?: boolean; busy: boolean; go: (r: string) => void; close: () => void }) {
  const [r, set] = useState('')
  return <Sheet title={title} onClose={close} foot={<Button look="bad" className="w-full" busy={busy} disabled={need && r.trim().length < 3} onClick={() => go(r)}>{button}</Button>}><p>{text}</p><Input label={need ? 'Reason' : 'Reason (optional, only the team sees it)'} value={r} maxLength={200} onChange={(e) => set(e.target.value)} /></Sheet>
}
export function Move({ v, close }: { v: Visit; close: (m?: string) => void }) {
  const c = useCatalog().data
  const [staffId, setStaff] = useState(''); const [date, setDate] = useState(v.date < dateOf(Date.now()) ? dateOf(Date.now()) : v.date); const [when, setWhen] = useState<Pick | null>(null)
  const send = useSend(async () => { const n = await post<Visit>(`/visits/${v.id}/move`, { ...when!, ...(staffId && { staffId }) }); if (v.status === 'requested') await post(`/visits/${v.id}/accept`); return n }, () => close('Moved. Now tell the client.'))
  const people = c?.staff.filter((p) => v.items.every((i) => p.services.includes(i.serviceId))) ?? []
  return (
    <Sheet title={`Move ${v.name}`} onClose={() => close()} foot={<div className="grid gap-2"><Oops error={send.error} /><Button className="w-full" disabled={!when} busy={send.isPending} onClick={() => send.mutate(undefined)}>{when ? `Move to ${longDate(when.date, 'en')} at ${hm(when.start)}` : 'Choose a time'}</Button></div>}>
      <Select label="Stylist" value={staffId} onChange={(e) => { setStaff(e.target.value); setWhen(null) }}><option value="">Keep {[...new Set(v.items.map((i) => i.staff))].join(' and ')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
      <TimePick ask={{ items: v.items.map((i) => ({ serviceId: i.serviceId, staffId: staffId || i.staffId })), desk: true, moving: v.id }} date={date} setDate={setDate} value={when} onPick={setWhen} past />
    </Sheet>
  )
}
function Pay({ v, close }: { v: Visit; close: (m?: string) => void }) {
  const list = v.items.reduce((a, i) => a + i.price, 0)
  const [price, setPrice] = useState(list); const [discount, setDiscount] = useState(0); const [method, setMethod] = useState<(typeof PAY_METHODS)[number] | undefined>()
  const back = v.items.filter((i) => (i.nextWeeks ?? i.returnWeeks) > 0)
  const weeks = back.length ? Math.min(...back.map((i) => i.nextWeeks ?? i.returnWeeks)) : 0
  const last = addDays(dateOf(Date.now()), 170)
  const aim = weeks ? addDays(v.date, weeks * 7) : ''
  const [next, setNext] = useState(false); const [date, setDate] = useState(aim > last ? last : aim); const [when, setWhen] = useState<Pick | null>(null)
  const again = back.filter((i) => (i.nextWeeks ?? i.returnWeeks) === weeks)
  const items = (again.length ? again : back).map((i) => ({ serviceId: i.serviceId, staffId: i.staffId }))
  const total = Math.max(0, price - discount)
  const send = useSend(() => post(`/visits/${v.id}/checkout`, { amount: total, discount: Math.min(discount, price), method, next: next && when ? { ...when, items } : null }), () => close(next && when ? 'Paid, and the next visit is booked.' : 'Paid. Thank you!'))
  return (
    <Sheet title={`${v.name}: payment`} onClose={() => close()} foot={<div className="grid gap-2"><Oops error={send.error} /><Button className="w-full" disabled={!method || (next && !when)} busy={send.isPending} onClick={() => send.mutate(undefined)}>{!method ? 'Choose how they paid' : next && !when ? 'Choose the next time' : `Received ${kyat(total)}`}</Button></div>}>
      <ul className="tnum text-soft">{v.items.map((i) => <li key={i.id} className="flex justify-between gap-3"><span>{i.service}</span><span>{i.priceFrom && 'from '}{kyat(i.price)}</span></li>)}</ul>
      <div className="grid grid-cols-2 gap-3"><NumberInput label="Price (Ks)" value={price} onValue={setPrice} hint={v.items.some((i) => i.priceFrom) ? 'Enter the final price' : undefined} /><NumberInput label="Discount (Ks)" value={discount} onValue={setDiscount} /></div>
      <Pills label="Paid with" value={method} onChange={setMethod} options={PAY_METHODS.map((m) => ({ v: m, l: m }))} />
      {weeks > 0 && (
        <Card className="grid gap-3 border-gold bg-gold/20">
          <div><h3 className="text-lg text-dark">Book the next visit now</h3><p>{v.items[0]?.staff} suggests {weeks === 1 ? '1 week' : `${weeks} weeks`}, around {longDate(aim, 'en')}.</p></div>
          <Check label="Yes, choose a time" checked={next} onChange={setNext} />
          {next ? <TimePick ask={{ items, desk: true }} date={date} setDate={setDate} value={when} onPick={setWhen} past /> : <p className="text-sm text-soft">If not, you’ll be reminded to invite them back when it’s due.</p>}
        </Card>
      )}
    </Sheet>
  )
}
