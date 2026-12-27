// The salon's small additions on top of shadcn/ui (components/ui): labels, busy states, Burmese text.
// Add new building blocks with `npx shadcn add <name>`, not by hand.
import { cn } from 'cn'
import { X } from 'lucide-react'
import { useEffect, useId, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Avatar as Face, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button as BaseButton } from '@/components/ui/button'
import { Card as BaseCard } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Empty as BaseEmpty, EmptyDescription, EmptyHeader } from '@/components/ui/empty'
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input as BaseInput } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Sheet as BaseSheet, SheetClose, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Spinner as Spin } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { VisitStatus } from '../../../shared/rules.ts'
import type { ApiError } from './api.ts'
import { useLocale, useT } from './i18n.tsx'

export { cn as cx }
export const kyat = (n: number) => n.toLocaleString('en-US') + ' Ks'

export const Button = ({ busy, children, ...p }: ComponentProps<typeof BaseButton> & { busy?: boolean }) =>
  <BaseButton type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined}>{p.asChild ? children : <>{busy && <Spin role="presentation" aria-label={undefined} />}{children}</>}</BaseButton>
export const LinkButton = ({ to, children, ...p }: ComponentProps<typeof BaseButton> & { to: string }) => <BaseButton asChild {...p}><Link to={to}>{children}</Link></BaseButton>
/** A button that opens the camera or photo library. */
export const FileButton = ({ onFile, capture, disabled, className, children, ...p }: Omit<ComponentProps<typeof BaseButton>, 'onChange'> & { onFile: (f: File) => void; capture?: boolean }) => (
  <BaseButton asChild variant="outline" {...p} className={cn('focus-within:ring-[3px] focus-within:ring-ring/50', className)}>
    <label>{children}<input type="file" accept="image/*" capture={capture ? 'environment' : undefined} disabled={disabled} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} /></label>
  </BaseButton>
)

/* ---- fields ---- */
interface Labelled { label: ReactNode; hint?: ReactNode }
export function Labeled({ label, hint, children }: Labelled & { children: (id: string) => ReactNode }) {
  const id = useId()
  return <Field><FieldLabel htmlFor={id}>{label}</FieldLabel>{children(id)}{hint && <FieldDescription>{hint}</FieldDescription>}</Field>
}
export const Input = ({ label, hint, ...p }: ComponentProps<typeof BaseInput> & Labelled) => <Labeled label={label} hint={hint}>{(id) => <BaseInput id={id} {...p} />}</Labeled>
export const Area = ({ label, hint, ...p }: ComponentProps<typeof Textarea> & Labelled) => <Labeled label={label} hint={hint}>{(id) => <Textarea id={id} {...p} />}</Labeled>
export const Select = ({ label, hint, ...p }: ComponentProps<typeof NativeSelect> & Labelled) => <Labeled label={label} hint={hint}>{(id) => <NativeSelect id={id} {...p} />}</Labeled>
/** A number the person can clear and retype without the field fighting back. */
export function NumberInput({ value, onValue, min = 0, max = 100_000_000, ...p }: Labelled & { value: number; onValue: (n: number) => void; min?: number; max?: number }) {
  const [s, setS] = useState(String(value))
  useEffect(() => setS((x) => (Number(x) === value && x !== '' ? x : String(value))), [value])
  return <Input {...p} inputMode="numeric" value={s} onChange={(e) => { const x = e.target.value.replace(/\D/g, ''); setS(x); if (x) onValue(Math.min(max, Math.max(min, +x))) }} onBlur={() => setS(String(value))} />
}
export function Check({ label, hint, checked, onChange }: Labelled & { checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId()
  return <Field orientation="horizontal" className="py-1.5"><Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} /><FieldContent className="gap-0.5"><FieldLabel htmlFor={id} className="font-normal has-data-[state=checked]:bg-transparent">{label}</FieldLabel>{hint && <FieldDescription>{hint}</FieldDescription>}</FieldContent></Field>
}
/** One choice out of a few. */
export function Pills<T extends string | number>({ label, value, onChange, options, scroll, className }: { label?: ReactNode; value: T | undefined; onChange: (v: T) => void; options: { v: T; l: ReactNode }[]; scroll?: boolean; className?: string }) {
  const id = useId()
  return (
    <Field className={cn('min-w-0', className)}>
      {label && <FieldLabel asChild><span id={id}>{label}</span></FieldLabel>}
      <ToggleGroup type="single" variant="outline" spacing={2} aria-labelledby={label ? id : undefined} value={value === undefined ? '' : String(value)} onValueChange={(s) => { const o = options.find((x) => String(x.v) === s); if (o) onChange(o.v) }}
        className={scroll ? '-mx-4 !w-auto overflow-x-auto px-4 py-1 [scrollbar-width:none]' : 'flex-wrap'}>
        {options.map((o) => <ToggleGroupItem key={o.v} value={String(o.v)}>{o.l}</ToggleGroupItem>)}
      </ToggleGroup>
    </Field>
  )
}

/* ---- dates: 'YYYY-MM-DD' outside, shadcn's Calendar inside ---- */

/* ---- showing things ---- */
export const Card = ({ className, ...p }: ComponentProps<typeof BaseCard>) => <BaseCard className={cn('block p-4', className)} {...p} />
export const Spinner = () => { const t = useT(); return <div className="grid place-items-center py-16 text-primary"><Spin className="size-8" aria-label={t('Loading')} /></div> }
export const Empty = ({ children }: { children: ReactNode }) => <BaseEmpty className="border md:p-8"><EmptyHeader><EmptyDescription className="text-base">{children}</EmptyDescription></EmptyHeader></BaseEmpty>
export const Note = ({ tone = 'warning', icon, className, children }: { tone?: 'warning' | 'muted' | 'destructive'; icon?: ReactNode; className?: string; children: ReactNode }) => <Alert role={tone === 'muted' ? 'note' : 'status'} variant={tone} className={className}>{icon}<AlertDescription className="block text-current">{children}</AlertDescription></Alert>
export function Oops({ error, retry }: { error: ApiError | null; retry?: () => void }) {
  const t = useT()
  return error && <Alert variant="destructive"><AlertDescription className="block">{t(error.message)}{retry && <Button variant="link" size="inline" className="ml-2 min-h-0 text-destructive underline" onClick={retry}>{t('Try again')}</Button>}</AlertDescription></Alert>
}
export function Avatar({ name, photo, size = 44 }: { name: string; photo?: string | null; size?: number }) {
  const word = name.split(' ').filter((w) => !/^(ma|ko|daw|u|mg|sayar|sayarma)$/i.test(w))[0] ?? name
  return <Face style={{ width: size, height: size }}>{photo && <AvatarImage src={photo} alt="" className="object-cover" />}<AvatarFallback aria-hidden className="bg-dark font-display text-gold" style={{ fontSize: size * 0.42 }}>{word.slice(0, 1).toUpperCase()}</AvatarFallback></Face>
}
const LABEL: Record<VisitStatus, [string, ComponentProps<typeof Badge>['variant']]> = {
  requested: ['Waiting for answer', 'warning'], confirmed: ['Confirmed', 'info'], arrived: ['Arrived', 'gold'], in_service: ['In service', 'default'],
  to_pay: ['Ready to pay', 'success'], done: ['Finished', 'muted'], cancelled: ['Cancelled', 'muted'], no_show: ['Did not come', 'danger'],
}
export const Status = ({ s }: { s: VisitStatus }) => { const t = useT(); return <Badge variant={LABEL[s][1]}>{t(LABEL[s][0])}</Badge> }

/* ---- panels: a sheet from the bottom on phones; a dialog or a side sheet on wide screens ---- */
const wide = matchMedia('(min-width: 768px)')
const useWide = () => useSyncExternalStore((f) => { wide.addEventListener('change', f); return () => wide.removeEventListener('change', f) }, () => wide.matches)
export function Sheet({ title, onClose, children, side, foot }: { title: ReactNode; onClose: () => void; children: ReactNode; side?: boolean; foot?: ReactNode }) {
  const t = useT(); const { l } = useLocale(); const dialog = useWide() && !side
  const [Root, Content, Title, Close] = dialog ? [Dialog, DialogContent, DialogTitle, DialogClose] : [BaseSheet, SheetContent, SheetTitle, SheetClose]
  return (
    <Root open onOpenChange={(o) => { if (!o) onClose() }}>
      {/* Focus goes to the panel, not the first field, so a phone's keyboard doesn't jump up. */}
      <Content lang={l} showCloseButton={false} aria-describedby={undefined} onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }} {...(!dialog && { side: side && wide.matches ? 'right' as const : 'bottom' as const })}
        className={cn('flex flex-col gap-0 overflow-hidden p-0 outline-none', dialog ? 'max-h-[92dvh] sm:max-w-[34rem]' : side && wide.matches ? 'w-[30rem] sm:max-w-none' : 'max-h-[92dvh] rounded-t-2xl')}>
        <header className="flex items-center gap-3 border-b px-5 py-2"><Title className="min-w-0 flex-1">{title}</Title><Close asChild><Button variant="ghost" size="icon" aria-label={t('Close')} className="-mr-2"><X /></Button></Close></header>
        <div className="grid flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto px-5 py-4">{children}</div>
        {foot && <footer className="safe-b border-t px-5 pt-3">{foot}</footer>}
      </Content>
    </Root>
  )
}
