import { Copy, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { accessMessage, returnMessage, viberLink, visitMessage } from '../../../shared/messages.ts'
import type { FollowUp, Visit } from '../../../shared/types.ts'
import { againLink } from '../client/home.tsx'
import { post, useCatalog, useSend } from '../lib/api.ts'
import { Button, Card, Oops } from '../lib/ui.tsx'

/** Opens Viber with the text ready and copied. Someone still presses send, so nothing goes out by accident. */
export function Send({ phone, text, sent, label = 'Send on Viber', error }: { phone: string; text: string; sent?: () => void; label?: string; error?: Parameters<typeof Oops>[0]['error'] }) {
  const [opened, setOpened] = useState(false);
  const copy = () => navigator.clipboard.writeText(text).then(() => toast('Message copied'), () => toast('Couldn’t copy. Select the text instead.'))
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={opened && sent ? 'outline' : 'default'} onClick={() => { void copy(); location.href = viberLink(phone, text); setOpened(true) }}><MessageCircle size={17} />{opened ? 'Open Viber again' : label}</Button>
        {opened && sent ? <Button size="sm" onClick={sent}>Mark as sent</Button> : <Button size="sm" variant="outline" aria-label="Copy message" onClick={() => { void copy(); setOpened(true) }}><Copy size={16} />Copy</Button>}
      </div>
      {opened && sent && <p className="text-sm text-muted-foreground">If Viber opens without the text, paste it: it’s already copied.</p>}
      <Oops error={error ?? null} />
    </div>
  )
}
export function SendVisit({ v, kind }: { v: Visit; kind: 'confirm' | 'remind' | 'moved' | 'declined' | 'cancelled' }) {
  const salon = useCatalog().data?.settings.salonName ?? 'Stylist Beauty Mall'
  const text = visitMessage(kind, v, `${location.origin}${kind === 'declined' || kind === 'cancelled' ? againLink(v.items) : `/v/${v.token}`}`, salon)
  const mark = useSend(() => post(`/visits/${v.id}/messaged`, { kind, body: text }))
  return v.phone ? <Send phone={v.phone} text={text} sent={() => mark.mutate(undefined)} error={mark.error} label={{ confirm: 'Send confirmation', remind: 'Send reminder', moved: 'Send new time', declined: 'Tell the client', cancelled: 'Tell the client' }[kind]} /> : <p className="text-sm text-muted-foreground">No phone number to message.</p>
}
export function SendReturn({ f }: { f: FollowUp }) {
  const salon = useCatalog().data?.settings.salonName ?? 'Stylist Beauty Mall'
  const text = returnMessage(f, `${location.origin}${againLink([f])}`, salon)
  const mark = useSend((x: 'sent' | 'dismiss') => post(`/desk/follow-ups/${f.id}`, { do: x, body: text }))
  return <div className="flex flex-wrap items-start gap-2"><Send phone={f.phone!} text={text} sent={() => mark.mutate('sent')} error={mark.error} label="Invite back" /><Button size="sm" variant="ghost" busy={mark.isPending} onClick={() => mark.mutate('dismiss')}>Skip</Button></div>
}
export function SendAccess({ kind, name, phone, token, locale }: { kind: 'invite' | 'reset'; name: string; phone: string; token: string; locale: 'en' | 'my' }) {
  const salon = useCatalog().data?.settings.salonName ?? 'Stylist Beauty Mall'
  const text = accessMessage(kind, name, `${location.origin}/access/${token}`, salon, locale)
  return <Card className="grid gap-2 bg-muted"><p className="text-sm break-words">{text}</p><Send phone={phone} text={text} /><p className="text-sm text-muted-foreground">Send it only to this person. The link works once, for {kind === 'invite' ? '7 days' : '1 day'}.</p></Card>
}
