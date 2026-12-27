import { useDeferredValue, useState } from 'react'
import { showPhone } from '../../../shared/phone.ts'
import type { Answers, Source } from '../../../shared/rules.ts'
import { dateOf, hm, longDate, minOf } from '../../../shared/time.ts'
import type { Visit } from '../../../shared/types.ts'
import { Questions, ServiceList, type Chosen } from '../client/book.tsx'
import { post, useCatalog, useGet, useSend } from '../lib/api.ts'
import { TimePick, type Pick } from '../lib/time-pick.tsx'
import { Item, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item'
import { Button, Card, Check, Input, Oops, Pills, Select, Sheet } from '../lib/ui.tsx'

export interface ClientRow { id: string; name: string; phone: string | null; verified: boolean; hasAccount: boolean; duplicateOf: string | null; visits: number; last: string | null }
export interface Start { date?: string; start?: number; staffId?: string; client?: { id: string; name: string; phone: string | null }; walkin?: boolean }
const HOW: { v: Source; l: string }[] = [{ v: 'phone', l: 'Phone' }, { v: 'viber', l: 'Viber' }, { v: 'tiktok', l: 'TikTok' }, { v: 'desk', l: 'At the desk' }, { v: 'walkin', l: 'Walk-in, now' }]

export function NewBooking({ init, close }: { init: Start; close: (v?: Visit) => void }) {
  const c = useCatalog().data
  const today = dateOf(Date.now())
  const [source, setSource] = useState<Source>(init.walkin ? 'walkin' : 'phone')
  const [client, setClient] = useState(init.client ?? null)
  const [name, setName] = useState(''); const [phone, setPhone] = useState('')
  const [items, setItems] = useState<Chosen[]>([]); const [open, setOpen] = useState('')
  const [answers, setAnswers] = useState<Answers>({}); const [note, setNote] = useState('')
  const [full, setFull] = useState(false); const [fitIn, setFitIn] = useState(false)
  const [date, setDate] = useState(init.date ?? today)
  const [when, setWhen] = useState<Pick | null>(init.date && init.start !== undefined ? { date: init.date, start: init.start } : null)
  const q = useDeferredValue((phone.replace(/\D/g, '').length > 3 ? phone : name).trim())
  const found = useGet<ClientRow[]>(!client && q.length > 1 ? `/desk/clients?q=${encodeURIComponent(q)}` : null, { keep: true })
  const now = Math.ceil(minOf(Date.now()) / 5) * 5
  const walkin = source === 'walkin'
  const send = useSend(() => post<Visit>('/desk/book', { ...(client ? { clientId: client.id, name: client.name } : { name, phone }), items, ...when!, answers, source, deskNote: note, fullSession: full, fitIn }), (v) => close(v))
  if (!c) return null
  const chosen = items.map((i) => c.services.find((s) => s.id === i.serviceId)!)
  const toggle = (id: string) => setItems((x) => (x.some((i) => i.serviceId === id) ? x.filter((i) => i.serviceId !== id) : x.length < 5 ? [...x, { serviceId: id, staffId: c.staff.some((p) => p.id === init.staffId && p.services.includes(id)) ? init.staffId! : null }] : x))
  const ready = items.length > 0 && !!when && (!!client || walkin || (name.trim().length > 1 && phone.trim().length > 5))
  return (
    <Sheet side title="New booking" onClose={() => close()} foot={<div className="grid gap-2"><Oops error={send.error} /><Button className="w-full" disabled={!ready} busy={send.isPending} onClick={() => send.mutate(undefined)}>{when ? `Book ${longDate(when.date, 'en')} at ${hm(when.start)}` : 'Choose a time'}</Button></div>}>
      <Pills label="How did they ask?" value={source} onChange={(v) => { setSource(v); if (v === 'walkin') { setDate(today); setWhen({ date: today, start: now }) } }} options={HOW} />
      {client ? <Item variant="outline" size="sm"><ItemContent><ItemTitle>{client.name}</ItemTitle><ItemDescription className="tnum">{showPhone(client.phone)}</ItemDescription></ItemContent><Button size="sm" variant="ghost" onClick={() => setClient(null)}>Change</Button></Item> : (
        <div className="grid gap-3">
          <Input label={walkin ? 'Name (optional)' : 'Name'} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          <Input label={walkin ? 'Phone (so we can invite them back)' : 'Phone'} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" />
          {!!found.data?.length && q.length > 1 && <Card className="grid gap-1 p-2"><p className="px-2 text-sm text-muted-foreground">Already a client?</p>{found.data.slice(0, 4).map((x) => <Button key={x.id} variant="ghost" className="min-h-11 justify-between rounded-lg px-2 font-normal" onClick={() => setClient(x)}><span>{x.name}</span><span className="tnum text-sm text-muted-foreground">{showPhone(x.phone)}</span></Button>)}</Card>}
        </div>
      )}
      <div className="grid gap-2"><p className="font-medium text-dark">Services</p><ServiceList c={c} chosen={items.map((i) => i.serviceId)} toggle={toggle} open={open} setOpen={setOpen} /></div>
      {chosen.map((s, k) => <Select key={s.id} label={`Who does ${s.name.toLowerCase()}?`} value={items[k]!.staffId ?? ''} onChange={(e) => setItems(items.map((i, j) => (j === k ? { ...i, staffId: e.target.value || null } : i)))}><option value="">Anyone free</option>{c.staff.filter((p) => p.services.includes(s.id) && (!s.femaleOnly || p.gender === 'female')).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>)}
      {chosen.some((s) => s.ask !== 'none') && <Questions services={chosen} value={answers} onChange={setAnswers} />}
      {chosen.some((s) => s.mode === 'consult') && <Check label="Book the full session" hint="Leave off to book the free consultation first." checked={full} onChange={setFull} />}
      {items.length > 0 && <>
        <Check label="Fit into a colour’s waiting time" hint="For a quick service while another client’s colour sets." checked={fitIn} onChange={setFitIn} />
        <p className="font-medium text-dark">Time</p>
        {walkin && <Button size="sm" variant={when?.date === today && when.start === now ? 'default' : 'outline'} className="justify-self-start" onClick={() => { setDate(today); setWhen({ date: today, start: now }) }}>Now, {hm(now)}</Button>}
        <TimePick ask={{ items, answers, desk: true, fullSession: full, fitIn }} date={date} setDate={setDate} value={when} onPick={setWhen} past={walkin || !!init.date} />
      </>}
      <Input label="Private note for the team (optional)" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
    </Sheet>
  )
}
