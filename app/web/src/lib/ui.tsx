import { X } from 'lucide-react'
import { createContext, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Link } from 'react-router'
import type { VisitStatus } from '../../../shared/rules.ts'
import type { ApiError } from './api.ts'
import { useT } from './i18n.tsx'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
type Look = 'main' | 'gold' | 'plain' | 'quiet' | 'bad'
const LOOK: Record<Look, string> = {
  main: 'bg-cocoa text-white hover:bg-dark', gold: 'bg-gold text-deep hover:brightness-95', plain: 'bg-white text-dark border border-line hover:bg-sand',
  quiet: 'text-cocoa hover:bg-sand', bad: 'bg-white text-bad border border-bad/40 hover:bg-badbg',
}
const btn = (look: Look, small?: boolean) => cx('inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors disabled:opacity-50 text-center', small ? 'min-h-9 px-4 text-[15px]' : 'min-h-12 px-6', LOOK[look])
export function Button({ look = 'main', small, busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: Look; small?: boolean; busy?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={cx(btn(look, small), className)}>{children}</button>
}
export const LinkButton = ({ to, look = 'main', small, className, children }: { to: string; look?: Look; small?: boolean; className?: string; children: ReactNode }) =>
  <Link to={to} className={cx(btn(look, small), className)}>{children}</Link>

const box = 'w-full rounded-xl border border-line bg-white px-3.5 min-h-12 text-ink placeholder:text-soft/70 focus:border-bronze'
export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId()
  return <div className="grid gap-1.5"><label htmlFor={id} className="font-medium text-dark">{label}</label>{children(id)}{hint && <p className="text-sm text-soft">{hint}</p>}</div>
}
export const Input = ({ label, hint, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: ReactNode }) => <Field label={label} hint={hint}>{(id) => <input id={id} {...p} className={cx(box, className)} />}</Field>
export const Area = ({ label, hint, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: ReactNode; hint?: ReactNode }) => <Field label={label} hint={hint}>{(id) => <textarea id={id} rows={3} {...p} className={cx(box, 'py-2.5')} />}</Field>
export const Select = ({ label, hint, children, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label: ReactNode; hint?: ReactNode }) => <Field label={label} hint={hint}>{(id) => <select id={id} {...p} className={cx(box, 'pr-8')}>{children}</select>}</Field>
/** A number the person can clear and retype without the field fighting back. */
export function NumberInput({ value, onValue, label, hint, min = 0, max = 100_000_000, step }: { value: number; onValue: (n: number) => void; label: ReactNode; hint?: ReactNode; min?: number; max?: number; step?: number }) {
  const [s, setS] = useState(String(value))
  useEffect(() => setS((x) => (Number(x) === value && x !== '' ? x : String(value))), [value])
  return <Input label={label} hint={hint} inputMode="numeric" step={step} value={s} onChange={(e) => { const x = e.target.value.replace(/\D/g, ''); setS(x); if (x) onValue(Math.min(max, Math.max(min, +x))) }} onBlur={() => setS(String(value))} />
}
export const Check = ({ label, hint, checked, onChange }: { label: ReactNode; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex items-start gap-3 py-1.5"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-cocoa" /><span>{label}{hint && <span className="block text-sm text-soft">{hint}</span>}</span></label>
)
/** One choice out of a few, as tappable pills. */
export function Pills<T extends string | number>({ label, value, onChange, options }: { label?: ReactNode; value: T | undefined; onChange: (v: T) => void; options: { v: T; l: ReactNode; off?: boolean }[] }) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={label ? id : undefined} className="grid gap-2">
      {label && <p id={id} className="font-medium text-dark">{label}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => <button key={o.v} type="button" disabled={o.off} aria-pressed={value === o.v} onClick={() => onChange(o.v)} className={cx('min-h-11 rounded-full border px-4 transition-colors disabled:opacity-40', value === o.v ? 'border-cocoa bg-cocoa text-white' : 'border-line bg-white hover:bg-sand')}>{o.l}</button>)}
      </div>
    </div>
  )
}
export const Card = ({ className, children }: { className?: string; children: ReactNode }) => <section className={cx('rounded-2xl border border-line bg-white p-4', className)}>{children}</section>
export const Spinner = () => { const t = useT(); return <div role="status" className="grid place-items-center py-16"><span className="size-8 animate-spin rounded-full border-3 border-sand border-t-cocoa" /><span className="sr-only">{t('Loading')}</span></div> }
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-soft">{children}</p>
export function Oops({ error, retry }: { error: ApiError | null; retry?: () => void }) {
  const t = useT()
  if (!error) return null
  return <div role="alert" className="rounded-xl bg-badbg px-4 py-3 text-bad">{t(error.message)}{retry && <button className="ml-2 underline" onClick={retry}>{t('Try again')}</button>}</div>
}
export function Avatar({ name, photo, size = 44 }: { name: string; photo?: string | null; size?: number }) {
  const word = name.split(' ').filter((w) => !/^(ma|ko|daw|u|mg|sayar|sayarma)$/i.test(w))[0] ?? name
  return photo ? <img src={photo} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-dark font-display text-gold" style={{ width: size, height: size, fontSize: size * 0.42 }}>{word.slice(0, 1).toUpperCase()}</span>
}
const PILL: Record<VisitStatus, [string, string]> = {
  requested: ['Waiting for answer', 'bg-warnbg text-warn'], confirmed: ['Confirmed', 'bg-infobg text-info'], arrived: ['Arrived', 'bg-gold text-deep'], in_service: ['In service', 'bg-cocoa text-white'],
  to_pay: ['Ready to pay', 'bg-goodbg text-good'], done: ['Finished', 'bg-sand text-soft'], cancelled: ['Cancelled', 'bg-sand text-soft'], no_show: ['Did not come', 'bg-badbg text-bad'],
}
export const Status = ({ s }: { s: VisitStatus }) => { const t = useT(); return <span className={cx('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium', PILL[s][1])}>{t(PILL[s][0])}</span> }

/** A panel over the page: from the bottom on phones, at the side on wide screens. */
export function Sheet({ title, onClose, children, side, foot }: { title: ReactNode; onClose: () => void; children: ReactNode; side?: boolean; foot?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const t = useT()
  const id = useId()
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = document.querySelectorAll('dialog[open]').length > 1 ? 'hidden' : '' } }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose() } }} onMouseDown={(e) => { if (e.target === ref.current) onClose() }}
      className={cx('m-0 mt-auto max-h-[92dvh] w-full max-w-none flex-col overflow-hidden rounded-t-3xl bg-cream open:flex', side ? 'md:ml-auto md:mt-0 md:h-dvh md:max-h-none md:w-[30rem] md:rounded-none' : 'md:m-auto md:w-[34rem] md:rounded-3xl')}>
      <header className="flex items-center gap-3 border-b border-line px-5 py-3"><h2 id={id} className="min-w-0 flex-1 text-xl">{title}</h2><button aria-label={t('Close')} onClick={onClose} className="-mr-2 grid size-11 place-items-center rounded-full hover:bg-sand"><X size={22} /></button></header>
      <div className="grid flex-1 content-start gap-4 overflow-y-auto px-5 py-4">{children}</div>
      {foot && <footer className="safe-b border-t border-line bg-cream px-5 pt-3">{foot}</footer>}
    </dialog>
  )
}
const Toasts = createContext<(s: string) => void>(() => {})
export const useToast = () => useContext(Toasts)
export function ToastHost({ children }: { children: ReactNode }) {
  const [m, setM] = useState<{ s: string; n: number } | null>(null)
  const pop = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!m) return; const x = setTimeout(() => setM(null), 4000); pop.current?.showPopover?.(); return () => clearTimeout(x) }, [m])
  return <Toasts value={(s) => setM({ s, n: Date.now() })}>{children}{m && <div key={m.n} ref={pop} popover="manual" role="status" className="fixed inset-x-4 bottom-24 top-auto mx-auto w-fit max-w-[90vw] rounded-full border-0 bg-deep px-5 py-3 text-white shadow-lg">{m.s}</div>}</Toasts>
}
export const kyat = (n: number) => n.toLocaleString('en-US') + ' Ks'
