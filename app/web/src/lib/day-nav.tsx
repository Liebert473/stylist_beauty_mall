import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addDays, dateOf, dayLabel, isDate } from '../../../shared/time.ts'
import { useLocale, useT } from './i18n.tsx'

export function DayNav({ date, set }: { date: string; set: (d: string) => void }) {
  const t = useT(); const { l } = useLocale(); const today = dateOf(Date.now())
  const b = 'grid size-11 shrink-0 place-items-center rounded-full border border-line bg-white hover:bg-sand'
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button className={b} aria-label={t('Day before')} onClick={() => set(addDays(date, -1))}><ChevronLeft /></button>
      <label className="relative grid min-h-11 min-w-36 place-items-center rounded-full border border-line bg-white px-4 font-medium focus-within:outline-2"><span>{dayLabel(date, l)}</span><input type="date" aria-label={t('Choose a day')} value={date} onClick={(e) => { try { e.currentTarget.showPicker() } catch { /* not supported */ } }} onChange={(e) => isDate(e.target.value) && set(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" /></label>
      <button className={b} aria-label={t('Next day')} onClick={() => set(addDays(date, 1))}><ChevronRight /></button>
      {date !== today && <button className="min-h-11 px-2 text-cocoa underline" onClick={() => set(today)}>{t('Today')}</button>}
    </div>
  )
}
