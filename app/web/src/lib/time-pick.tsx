import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { addDays, dateOf, hm, weekdayName } from '../../../shared/time.ts'
import type { SlotDay } from '../../../shared/types.ts'
import { post, useCatalog, type ApiError } from './api.ts'
import { useLocale, useT } from './i18n.tsx'
import { cx, Oops, Spinner } from './ui.tsx'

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
  const arrow = 'grid size-11 shrink-0 place-items-center rounded-full hover:bg-sand disabled:opacity-30'
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-1">
        <button aria-label={t('Earlier days')} className={arrow} disabled={from <= today} onClick={() => setDate(addDays(from, -7))}><ChevronLeft /></button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => {
            const s = q.data?.find((x) => x.date === d)
            const none = !!s && !s.starts.length
            return (
              <button key={d} disabled={d > last} aria-pressed={d === date} onClick={() => setDate(d)} className={cx('grid min-h-16 min-w-0 place-items-center rounded-xl border px-0.5 py-1.5 leading-tight disabled:opacity-30', d === date ? 'border-cocoa bg-cocoa text-white' : none ? 'border-transparent text-soft/70' : 'border-line bg-white')}>
                <span className={cx('max-w-full truncate', l === 'my' ? 'text-[10px]' : 'text-xs')}>{d === today && l === 'en' ? 'Today' : weekdayName(d, l)}</span>
                <span className="tnum text-lg font-medium">{+d.slice(8)}</span>
              </button>
            )
          })}
        </div>
        <button aria-label={t('Later days')} className={arrow} disabled={addDays(from, 7) > last} onClick={() => setDate(addDays(from, 7))}><ChevronRight /></button>
      </div>
      <Oops error={q.error} retry={() => void q.refetch()} />
      {q.isPending && <Spinner />}
      {day && !day.starts.length && (
        <div className="rounded-2xl bg-sand px-4 py-6 text-center">
          <p>{t(day.closed ? 'The salon is closed on this day.' : 'No free time on this day.')}</p>
          {next && <button className="mt-2 font-medium text-cocoa underline" onClick={() => setDate(next.date)}>{t('Next free day: {d}', { d: `${weekdayName(next.date, l)} ${+next.date.slice(8)}` })}</button>}
        </div>
      )}
      {parts.map(([name, xs]) => xs.length > 0 && (
        <div key={name}>
          <h3 className="mb-2 font-sans text-sm font-medium text-soft">{t(name)}</h3>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {xs.map((s) => <button key={s} aria-pressed={value?.date === date && value.start === s} onClick={() => onPick({ date, start: s })} className={cx('tnum min-h-11 rounded-xl border text-[17px]', value?.date === date && value.start === s ? 'border-cocoa bg-cocoa text-white' : 'border-line bg-white hover:bg-sand')}>{hm(s + ready)}</button>)}
          </div>
        </div>
      ))}
    </div>
  )
}
