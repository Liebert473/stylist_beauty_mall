import { AlertTriangle } from 'lucide-react'
import { useState } from 'react'
import { longDate } from '../../../shared/time.ts'
import type { ClientCard } from '../../../shared/types.ts'
import { Photos } from '../client/visit.tsx'
import { post, useSend } from './api.ts'
import { useLocale, useT } from './i18n.tsx'
import { Area, Button, Card, Oops } from './ui.tsx'

/** What the salon remembers about a client. */
export function Memory({ card, visitId, except }: { card: ClientCard; visitId?: string; except?: string }) {
  const t = useT(); const { l } = useLocale()
  const [edit, setEdit] = useState(false)
  const [allergies, setA] = useState(card.allergies); const [preferences, setP] = useState(card.preferences)
  const save = useSend(() => post(`/visits/${visitId}/card`, { allergies, preferences }), () => setEdit(false))
  const past = card.visits.filter((v) => v.status === 'done' && v.id !== except).flatMap((v) => v.items.map((i) => ({ v, i })))
  return (
    <div className="grid gap-4">
      {card.allergies && !edit && <p className="flex gap-2 rounded-xl bg-badbg px-4 py-3 font-medium text-bad"><AlertTriangle size={20} className="mt-0.5 shrink-0" />{card.allergies}</p>}
      {edit ? <Card className="grid gap-3"><Area label={t('Allergies and health')} value={allergies} maxLength={500} onChange={(e) => setA(e.target.value)} /><Area label={t('What they like')} hint={t('Pressure, colour, coffee or tea, quiet or chatty')} value={preferences} maxLength={500} onChange={(e) => setP(e.target.value)} /><Oops error={save.error} /><div className="flex gap-2"><Button small busy={save.isPending} onClick={() => save.mutate(undefined)}>{t('Save')}</Button><Button small look="quiet" onClick={() => setEdit(false)}>{t('Cancel')}</Button></div></Card>
        : <Card><div className="flex items-start justify-between gap-3"><h3 className="text-lg text-dark">{t('What they like')}</h3>{visitId && <button className="min-h-9 text-cocoa underline" onClick={() => setEdit(true)}>{t('Edit')}</button>}</div><p className={card.preferences ? '' : 'text-soft'}>{card.preferences || t('Nothing noted yet.')}</p></Card>}
      {card.photos.length > 0 && <section><h3 className="mb-2 text-lg text-dark">{t('Photos')}</h3><Photos list={card.photos.slice(0, 9)} /></section>}
      {past.length > 0 && <section><h3 className="mb-2 text-lg text-dark">{t('Past visits')}</h3><ul className="grid gap-2">{past.slice(0, 8).map(({ v, i }) => <li key={i.id} className="rounded-xl border border-line bg-white px-4 py-2.5"><p className="text-sm text-soft">{longDate(v.date, l)}, {i.staff}</p><p>{(l === 'my' && i.serviceMy) || i.service}</p>{i.note && <p className="text-soft">{i.note}</p>}</li>)}</ul></section>}
    </div>
  )
}
