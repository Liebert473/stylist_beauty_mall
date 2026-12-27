// Date picker for staff screens. Kept out of ui.tsx so clients don't download the calendar.
import { CalendarDays } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { longDate, weekdayName, type Locale } from '../../../shared/time.ts'
import { useLocale } from './i18n.tsx'
import { Button, Labeled } from './ui.tsx'

const toDate = (s: string) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8))
const fromDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const month = (d: Date, l: Locale) => { const w = longDate(fromDate(d), l).split(' '); return `${l === 'my' ? w[0] : w[2]} ${d.getFullYear()}` }
export function DatePopover({ value, onValue, children }: { value: string; onValue: (s: string) => void; children: ReactNode }) {
  const [open, setOpen] = useState(false); const { l } = useLocale()
  return (
    <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" required selected={toDate(value)} defaultMonth={toDate(value)} onSelect={(d: Date) => { onValue(fromDate(d)); setOpen(false) }} formatters={{ formatCaption: (d) => month(d, l), formatWeekdayName: (d) => (l === 'my' ? weekdayName(fromDate(d), l).slice(0, 4) : weekdayName(fromDate(d), l).slice(0, 2)) }} /></PopoverContent>
    </Popover>
  )
}
export function DateInput({ label, hint, value, onValue }: { label: string; hint?: string; value: string; onValue: (s: string) => void }) {
  const { l } = useLocale()
  return <Labeled label={label} hint={hint}>{(id) => <DatePopover value={value} onValue={onValue}><Button id={id} variant="outline" className="justify-between rounded-md px-3.5 font-normal">{longDate(value, l)}<CalendarDays className="text-muted-foreground" /></Button></DatePopover>}</Labeled>
}
