import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { addDays, dateOf, hm, weekdayName } from '../../../shared/time.ts'
import type { SlotDay } from '../../../shared/types.ts'
import { post, useCatalog, type ApiError } from './api.ts'
import { useLocale, useT } from './i18n.tsx'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Button, cx, Note, Oops, Spinner } from './ui.tsx'

export interface Pick { date: string; start: number }
/** Shows a week of days and the free times on the chosen one. `ready` shows when each visit ends, for events. */
export function TimePick({ ask, date, setDate, value, onPick, ready = 0, past }: { ask: Record<string, unknown>; date: string; setDate: (d: string) => void; value: Pick | null; onPick: (p: Pick) => void; ready?: number; past?: boolean }) {
  const t = useT()
  const { l } = useLocale()
  const cat = useCatalog().data
  const today = dateOf(Date.now())
  const last = addDays(today, cat?.settings.maxDaysAhead ?? 60)
  // Weeks run from today, so the first one is never half gone.
  const from = addDays(today, Math.floor((Date.parse(date) - Date.parse(today)) / 604_800_000) * 7)
  const q = useQuery<SlotDay[], ApiError>({ queryKey: ['slots', from, ask], queryFn: () => post<SlotDay[]>('/slots', { ...ask, from, days: 7 }), staleTime: 10_000 })
  const day = q.data?.find((d) => d.date === date)
  const next = q.data?.find((d) => d.date > date && d.starts.length)
  // Open on the first day that has space.
  useEffect(() => { if (q.data && !value && day && !day.starts.length && !past) { const f = q.data.find((d) => d.starts.length); if (f && date === from) setDate(f.date) } }, [q.data]) // eslint-disable-line
  const parts: [string, number[]][] = [['Morning', []], ['Afternoon', []], ['Evening', []]]
  for (const s of day?.starts ?? []) parts[s < 720 ? 0 : s < 1020 ? 1 : 2]![1].push(s)
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" aria-label={t('Earlier days')} disabled={from <= today} onClick={() => setDate(addDays(from, -7))}><ChevronLeft /></Button>
        <ToggleGroup type="single" variant="outline" spacing={1} aria-label={t('Choose a day')} value={date} onValueChange={(d) => { if (d) setDate(d) }} className="!grid min-w-0 flex-1 grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => {
            const s = q.data?.find((x) => x.date === d)
            return (
              <ToggleGroupItem key={d} value={d} disabled={d > last} className={cx('grid min-h-16 min-w-0 justify-items-center gap-0 rounded-lg px-0.5 py-1.5 leading-tight', s && !s.starts.length && d !== date && 'border-transparent bg-transparent text-muted-foreground/70')}>
                <span className={cx('max-w-full truncate font-normal', l === 'my' ? 'text-[10px]' : 'text-xs')}>{weekdayName(d, l)}</span>
                <span className="tnum text-lg">{+d.slice(8)}</span>
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
        <Button variant="ghost" size="icon" aria-label={t('Later days')} disabled={addDays(from, 7) > last} onClick={() => setDate(addDays(from, 7))}><ChevronRight /></Button>
      </div>
      <Oops error={q.error} retry={() => void q.refetch()} />
      {q.isPending && <Spinner />}
      {day && !day.starts.length && (
        <Note tone="muted" className="py-6 text-center">
          <p>{t(day.closed ? 'The salon is closed on this day.' : 'No free time on this day.')}</p>
          {next && <Button variant="link" className="underline" onClick={() => setDate(next.date)}>{t('Next free day: {d}', { d: `${weekdayName(next.date, l)} ${+next.date.slice(8)}` })}</Button>}
        </Note>
      )}
      {parts.map(([name, xs]) => xs.length > 0 && (
        <div key={name}>
          <h3 className="mb-2 font-sans text-sm font-medium text-muted-foreground">{t(name)}</h3>
          <ToggleGroup type="single" variant="outline" spacing={2} aria-label={t(name)} value={value?.date === date ? String(value.start) : ''} onValueChange={(v) => { if (v) onPick({ date, start: +v }) }} className="!grid w-full grid-cols-4 sm:grid-cols-5">
            {xs.map((s) => <ToggleGroupItem key={s} value={String(s)} className="tnum rounded-lg px-0 font-normal">{hm(s + ready)}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
      ))}
    </div>
  )
}
