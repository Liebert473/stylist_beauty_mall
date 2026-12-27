import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addDays, dateOf, dayLabel } from '../../../shared/time.ts'
import { useLocale, useT } from './i18n.tsx'
import { DatePopover } from './date.tsx'
import { Button } from './ui.tsx'

export function DayNav({ date, set }: { date: string; set: (d: string) => void }) {
  const t = useT(); const { l } = useLocale(); const today = dateOf(Date.now())
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="icon" aria-label={t('Day before')} onClick={() => set(addDays(date, -1))}><ChevronLeft /></Button>
      <DatePopover value={date} onValue={set}><Button variant="outline" aria-label={`${t('Choose a day')}: ${dayLabel(date, l)}`} className="min-h-11 min-w-36">{dayLabel(date, l)}</Button></DatePopover>
      <Button variant="outline" size="icon" aria-label={t('Next day')} onClick={() => set(addDays(date, 1))}><ChevronRight /></Button>
      {date !== today && <Button variant="link" className="min-h-11 px-2" onClick={() => set(today)}>{t('Today')}</Button>}
    </div>
  )
}
