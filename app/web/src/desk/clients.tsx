import { ArrowLeft, Search } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { showPhone } from '../../../shared/phone.ts'
import { hm, longDate } from '../../../shared/time.ts'
import type { ClientCard } from '../../../shared/types.ts'
import { api, post, useGet, useSend } from '../lib/api.ts'
import { Memory } from '../lib/card.tsx'
import { Area, Avatar, Button, Card, Empty, Input, Oops, Sheet, Spinner, Status, useToast } from '../lib/ui.tsx'
import { NewBooking, type ClientRow } from './new.tsx'
import { SendAccess } from './send.tsx'
import { VisitSheet } from './visit-sheet.tsx'

export function Clients() {
  const [q, setQ] = useState(''); const dq = useDeferredValue(q.trim())
  const r = useGet<ClientRow[]>(`/desk/clients?q=${encodeURIComponent(dq)}`, { keep: true })
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4"><h1 className="text-[28px] text-dark">Clients</h1>
      <label className="flex min-h-12 items-center gap-2 rounded-full border border-line bg-white px-4 focus-within:outline-2"><Search size={20} className="text-soft" /><input aria-label="Search by name or phone" placeholder="Name or phone number" value={q} onChange={(e) => setQ(e.target.value)} className="w-full bg-transparent outline-none" /></label>
      <Oops error={r.error} />{r.isPending && <Spinner />}
      {r.data && !r.data.length && <Empty>{dq ? `Nobody matches “${dq}”.` : 'No clients yet. They appear after their first booking, or the owner can import a list under House rules.'}</Empty>}
      <ul className="grid gap-2">{r.data?.map((c) => <li key={c.id}><Link to={`/desk/clients/${c.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 hover:bg-sand/50"><Avatar name={c.name} size={40} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}{c.duplicateOf && <span className="ml-2 rounded-full bg-warnbg px-2 text-sm text-warn">Same number</span>}</span><span className="tnum block text-sm text-soft">{showPhone(c.phone) || 'No phone'}</span></span><span className="tnum text-right text-sm text-soft">{c.visits} visit{c.visits !== 1 && 's'}<br />{c.last && longDate(c.last, 'en')}</span></Link></li>)}</ul>
    </div>
  )
}
export function ClientPage() {
  const { id = '' } = useParams(); const go = useNavigate(); const toast = useToast()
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
      <Link to="/desk/clients" className="-ml-2 inline-flex min-h-11 items-center gap-1 justify-self-start px-2 text-cocoa"><ArrowLeft size={20} />Clients</Link>
      <header className="flex flex-wrap items-start gap-4"><Avatar name={c.name} size={56} /><div className="min-w-0 flex-1"><h1 className="text-[28px] text-dark">{c.name}</h1><p className="tnum text-soft">{c.phone ? <a className="underline" href={`tel:${c.phone}`}>{showPhone(c.phone)}</a> : 'No phone'}{c.phone && (c.verified ? ', checked' : ', not checked yet')}{c.noShows > 0 && `, ${c.noShows} no-show${c.noShows > 1 ? 's' : ''}`}</p></div>
        <div className="flex flex-wrap gap-2"><Button small onClick={() => setBook(true)}>New booking</Button><Button small look="plain" onClick={() => setEdit(true)}>Edit</Button></div></header>
      {c.duplicate && <p className="rounded-xl bg-warnbg px-4 py-3 text-warn">This account uses the same number as <Link className="underline" to={`/desk/clients/${c.duplicate.id}`}>{c.duplicate.name}</Link>. Open that record to join them.</p>}
      {c.duplicates.map((d) => <Card key={d.id} className="grid gap-2 border-warn/40 bg-warnbg"><p><span className="font-medium">{d.name}</span> made an account with this number. Is it the same person? Check in person before you join them, because they’ll see these visits and photos.</p><Button small className="justify-self-start" busy={merge.isPending} onClick={() => merge.mutate(d.id)}>Same person, join them</Button></Card>)}
      <Oops error={merge.error ?? verify.error ?? reset.error} />
      <div className="flex flex-wrap gap-2">{c.phone && !c.verified && <Button small look="plain" busy={verify.isPending} onClick={() => verify.mutate(undefined)}>I checked this number</Button>}{c.hasAccount && c.phone && <Button small look="plain" busy={reset.isPending} onClick={() => reset.mutate(undefined)}>New password link</Button>}</div>
      {link && c.phone && <SendAccess kind="reset" name={c.name} phone={c.phone} token={link} locale={c.visits[0]?.clientLocale ?? 'my'} />}
      {c.deskNote && <p className="rounded-xl bg-sand px-4 py-3">{c.deskNote}</p>}
      <Memory key={c.allergies + c.preferences} card={{ ...c, visits: [] }} />
      <section><h2 className="mb-2 text-lg text-dark">Visits</h2>{c.visits.length ? <ul className="grid gap-2">{c.visits.map((v) => <li key={v.id}><button onClick={() => setVisit(v.id)} className="flex w-full items-center gap-3 rounded-xl border border-line bg-white px-4 py-2.5 text-left hover:bg-sand/50"><span className="min-w-0 flex-1"><span className="tnum block font-medium">{longDate(v.date, 'en')}, {hm(v.start)}</span><span className="block truncate text-sm text-soft">{v.items.map((i) => `${i.service} with ${i.staff}`).join(', ')}</span></span><Status s={v.status} /></button></li>)}</ul> : <Empty>No visits yet.</Empty>}</section>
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
