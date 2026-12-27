import { ArrowLeft, Search } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { toast } from 'sonner'
import { Link, useNavigate, useParams } from 'react-router'
import { showPhone } from '../../../shared/phone.ts'
import { hm, longDate } from '../../../shared/time.ts'
import type { ClientCard } from '../../../shared/types.ts'
import { api, post, useGet, useSend } from '../lib/api.ts'
import { Memory } from '../lib/card.tsx'
import { Badge } from '@/components/ui/badge'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Area, Avatar, Button, Card, Empty, Input, LinkButton, Note, Oops, Sheet, Spinner, Status } from '../lib/ui.tsx'
import { NewBooking, type ClientRow } from './new.tsx'
import { SendAccess } from './send.tsx'
import { VisitSheet } from './visit-sheet.tsx'

export function Clients() {
  const [q, setQ] = useState(''); const dq = useDeferredValue(q.trim())
  const r = useGet<ClientRow[]>(`/desk/clients?q=${encodeURIComponent(dq)}`, { keep: true })
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4"><h1 className="text-[28px] text-dark">Clients</h1>
      <InputGroup><InputGroupInput aria-label="Search by name or phone" placeholder="Name or phone number" value={q} onChange={(e) => setQ(e.target.value)} /><InputGroupAddon><Search /></InputGroupAddon></InputGroup>
      <Oops error={r.error} />{r.isPending && <Spinner />}
      {r.data && !r.data.length && <Empty>{dq ? `Nobody matches “${dq}”.` : 'No clients yet. They appear after their first booking, or the owner can import a list under House rules.'}</Empty>}
      <ItemGroup className="gap-2">{r.data?.map((c) => <Item key={c.id} asChild variant="outline" size="sm"><Link to={`/desk/clients/${c.id}`}><ItemMedia><Avatar name={c.name} size={40} /></ItemMedia><ItemContent><ItemTitle>{c.name}{c.duplicateOf && <Badge variant="warning">Same number</Badge>}</ItemTitle><ItemDescription className="tnum">{showPhone(c.phone) || 'No phone'}</ItemDescription></ItemContent><span className="tnum text-right text-sm text-muted-foreground">{c.visits} visit{c.visits !== 1 && 's'}<br />{c.last && longDate(c.last, 'en')}</span></Link></Item>)}</ItemGroup>
    </div>
  )
}
export function ClientPage() {
  const { id = '' } = useParams(); const go = useNavigate();
  const r = useGet<ClientCard>(`/desk/clients/${id}`)
  const [edit, setEdit] = useState(false); const [book, setBook] = useState(false); const [visit, setVisit] = useState(''); const [link, setLink] = useState('')
  const verify = useSend(() => post(`/desk/clients/${id}/verify`), () => toast('Number checked'))
  const merge = useSend((duplicateId: string) => post(`/desk/clients/${id}/merge`, { duplicateId }), () => toast('Joined into one record'))
  const reset = useSend(() => post<{ token: string }>(`/desk/clients/${id}/reset`), (x) => setLink(x.token))
  if (r.isPending) return <Spinner />
  if (!r.data) return <Oops error={r.error} />
  const c = r.data
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <LinkButton to="/desk/clients" variant="ghost" size="sm" className="-ml-2 justify-self-start"><ArrowLeft />Clients</LinkButton>
      <header className="flex flex-wrap items-start gap-4"><Avatar name={c.name} size={56} /><div className="min-w-0 flex-1"><h1 className="text-[28px] text-dark">{c.name}</h1><p className="tnum text-muted-foreground">{c.phone ? <a className="underline" href={`tel:${c.phone}`}>{showPhone(c.phone)}</a> : 'No phone'}{c.phone && (c.verified ? ', checked' : ', not checked yet')}{c.noShows > 0 && `, ${c.noShows} no-show${c.noShows > 1 ? 's' : ''}`}</p></div>
        <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => setBook(true)}>New booking</Button><Button size="sm" variant="outline" onClick={() => setEdit(true)}>Edit</Button></div></header>
      {c.duplicate && <Note>This account uses the same number as <Link className="underline" to={`/desk/clients/${c.duplicate.id}`}>{c.duplicate.name}</Link>. Open that record to join them.</Note>}
      {c.duplicates.map((d) => <Card key={d.id} className="grid gap-2 border-warn/40 bg-warnbg"><p><span className="font-medium">{d.name}</span> made an account with this number. Is it the same person? Check in person before you join them, because they’ll see these visits and photos.</p><Button size="sm" className="justify-self-start" busy={merge.isPending} onClick={() => merge.mutate(d.id)}>Same person, join them</Button></Card>)}
      <Oops error={merge.error ?? verify.error ?? reset.error} />
      <div className="flex flex-wrap gap-2">{c.phone && !c.verified && <Button size="sm" variant="outline" busy={verify.isPending} onClick={() => verify.mutate(undefined)}>I checked this number</Button>}{c.hasAccount && c.phone && <Button size="sm" variant="outline" busy={reset.isPending} onClick={() => reset.mutate(undefined)}>New password link</Button>}</div>
      {link && c.phone && <SendAccess kind="reset" name={c.name} phone={c.phone} token={link} locale={c.visits[0]?.clientLocale ?? 'my'} />}
      {c.deskNote && <Note tone="muted">{c.deskNote}</Note>}
      <Memory key={c.allergies + c.preferences} card={{ ...c, visits: [] }} />
      <section><h2 className="mb-2 text-lg text-dark">Visits</h2>{c.visits.length ? <ItemGroup className="gap-2">{c.visits.map((v) => <Item key={v.id} asChild variant="outline" size="sm"><button type="button" onClick={() => setVisit(v.id)}><ItemContent><ItemTitle className="tnum">{longDate(v.date, 'en')}, {hm(v.start)}</ItemTitle><ItemDescription>{v.items.map((i) => `${i.service} with ${i.staff}`).join(', ')}</ItemDescription></ItemContent><Status s={v.status} /></button></Item>)}</ItemGroup> : <Empty>No visits yet.</Empty>}</section>
      {edit && <EditClient c={c} close={(m) => { setEdit(false); if (m) toast(m) }} />}
      {book && <NewBooking init={{ client: c }} close={(v) => { setBook(false); if (v) void go(`/desk?date=${v.date}&visit=${v.id}`) }} />}
      {visit && <VisitSheet id={visit} close={() => setVisit('')} />}
    </div>
  )
}
function EditClient({ c, close }: { c: ClientCard; close: (m?: string) => void }) {
  const [f, set] = useState({ name: c.name, phone: showPhone(c.phone), allergies: c.allergies, preferences: c.preferences, deskNote: c.deskNote })
  const save = useSend(() => api('PATCH', `/desk/clients/${c.id}`, f), () => close('Saved'))
  const on = (k: keyof typeof f) => (e: { target: { value: string } }) => set({ ...f, [k]: e.target.value })
  return <Sheet title="Edit client" onClose={() => close()} foot={<Button className="w-full" busy={save.isPending} onClick={() => save.mutate(undefined)}>Save</Button>}><Input label="Name" value={f.name} onChange={on('name')} /><Input label="Phone" type="tel" value={f.phone} onChange={on('phone')} hint={c.hasAccount ? 'They sign in with this number.' : undefined} /><Area label="Allergies and health" value={f.allergies} onChange={on('allergies')} /><Area label="What they like" value={f.preferences} onChange={on('preferences')} /><Area label="Private front desk note" hint="Stylists and the client don’t see this." value={f.deskNote} onChange={on('deskNote')} /><Oops error={save.error} /></Sheet>
}
