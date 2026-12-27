import { AlertTriangle } from 'lucide-react'
import { useState } from 'react'
import { longDate } from '../../../shared/time.ts'
import type { ClientCard } from '../../../shared/types.ts'
import { Photos } from '../client/visit.tsx'
import { post, useSend } from './api.ts'
import { useLocale, useT } from './i18n.tsx'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Area, Button, Card, Note, Oops } from './ui.tsx'

/** What the salon remembers about a client. */
export function Memory({ card, visitId, except }: { card: ClientCard; visitId?: string; except?: string }) {
  const t = useT(); const { l } = useLocale()
  const [edit, setEdit] = useState(false)
  const [allergies, setA] = useState(card.allergies); const [preferences, setP] = useState(card.preferences)
  const save = useSend(() => post(`/visits/${visitId}/card`, { allergies, preferences }), () => setEdit(false))
  const past = card.visits.filter((v) => v.status === 'done' && v.id !== except).flatMap((v) => v.items.map((i) => ({ v, i })))
  return (
    <div className="grid gap-4">
      {card.allergies && !edit && <Note tone="destructive" icon={<AlertTriangle />} className="font-medium">{card.allergies}</Note>}
      {edit ? <Card className="grid gap-3"><Area label={t('Allergies and health')} value={allergies} maxLength={500} onChange={(e) => setA(e.target.value)} /><Area label={t('What they like')} hint={t('Pressure, colour, coffee or tea, quiet or chatty')} value={preferences} maxLength={500} onChange={(e) => setP(e.target.value)} /><Oops error={save.error} /><div className="flex gap-2"><Button size="sm" busy={save.isPending} onClick={() => save.mutate(undefined)}>{t('Save')}</Button><Button size="sm" variant="ghost" onClick={() => setEdit(false)}>{t('Cancel')}</Button></div></Card>
        : <Card><div className="flex items-start justify-between gap-3"><h3 className="text-lg text-dark">{t('What they like')}</h3>{visitId && <Button variant="link" size="inline" onClick={() => setEdit(true)}>{t('Edit')}</Button>}</div><p className={card.preferences ? '' : 'text-muted-foreground'}>{card.preferences || t('Nothing noted yet.')}</p></Card>}
      {card.photos.length > 0 && <section><h3 className="mb-2 text-lg text-dark">{t('Photos')}</h3><Photos list={card.photos.slice(0, 9)} /></section>}
      {past.length > 0 && <section><h3 className="mb-2 text-lg text-dark">{t('Past visits')}</h3><ItemGroup className="gap-2">{past.slice(0, 8).map(({ v, i }) => <Item key={i.id} variant="outline" size="sm"><ItemContent><ItemDescription>{longDate(v.date, l)}, {i.staff}</ItemDescription><ItemTitle>{(l === 'my' && i.serviceMy) || i.service}</ItemTitle>{i.note && <ItemDescription className="line-clamp-none text-base">{i.note}</ItemDescription>}</ItemContent></Item>)}</ItemGroup></section>}
    </div>
  )
}
