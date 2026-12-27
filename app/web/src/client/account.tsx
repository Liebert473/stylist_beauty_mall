import { Bell } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { showPhone } from '../../../shared/phone.ts'
import type { Role } from '../../../shared/rules.ts'
import type { Alert } from '../../../shared/types.ts'
import { api, post, queryClient, signOut, useCatalog, useGet, useMe, useSend } from '../lib/api.ts'
import { homeOf } from '../lib/home-of.ts'
import { useLocale, useT } from '../lib/i18n.tsx'
import { pushOff, pushOn, pushState } from '../lib/push.ts'
import { Button, Card, cx, Empty, Input, Oops, Spinner, useToast } from '../lib/ui.tsx'
import { Page } from './shell.tsx'

export const Password = ({ label, value, onChange, fresh }: { label: string; value: string; onChange: (s: string) => void; fresh?: boolean }) => {
  const t = useT(); const [see, setSee] = useState(false)
  return <div className="relative"><Input label={label} type={see ? 'text' : 'password'} hint={fresh ? t('At least 8 characters. Three words are easy to remember.') : undefined} autoComplete={fresh ? 'new-password' : 'current-password'} value={value} onChange={(e) => onChange(e.target.value)} className="pr-18" /><button type="button" className="absolute right-1 top-8 min-h-11 px-3 text-sm text-cocoa" aria-pressed={see} onClick={() => setSee(!see)}>{t(see ? 'Hide' : 'Show')}</button></div>
}
const form = (f: () => void) => (e: FormEvent) => { e.preventDefault(); f() }

export function Login() {
  const t = useT(); const go = useNavigate(); const [q] = useSearchParams(); const me = useMe().data
  const [phone, setPhone] = useState(''); const [password, setPassword] = useState('')
  const send = useSend(() => post<{ role: Role }>('/login', { phone, password }), (r) => { const n = q.get('next'); void go(n?.startsWith('/') && !n.startsWith('//') ? n : homeOf(r), { replace: true }) })
  if (me && !send.isPending && !send.isSuccess) return <Navigate to={homeOf(me)} replace />
  return (
    <Page title={t('Sign in')}>
      <form className="grid gap-4" onSubmit={form(() => send.mutate(undefined))}>
        <Input label={t('Phone number')} type="tel" autoComplete="username" placeholder="09 420 118 220" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        <Password label={t('Password')} value={password} onChange={setPassword} />
        <Oops error={send.error} />
        <Button type="submit" busy={send.isPending}>{t('Sign in')}</Button>
        <p className="text-soft">{t('Forgot your password? Ask the salon for a new password link.')}</p>
        <p>{t('New here?')} <Link className="font-medium text-cocoa underline" to="/signup">{t('Create an account')}</Link></p>
      </form>
    </Page>
  )
}
export function SignUp() {
  const t = useT(); const { l } = useLocale(); const go = useNavigate(); const [q] = useSearchParams()
  const [name, setName] = useState(localStorage.getItem('guest-name') ?? ''); const [phone, setPhone] = useState(localStorage.getItem('guest-phone') ?? ''); const [password, setPassword] = useState('')
  const send = useSend(() => post('/signup', { name, phone, password, locale: l, token: q.get('visit') ?? localStorage.getItem('last-visit') ?? undefined }), () => { for (const k of ['guest-name', 'guest-phone', 'last-visit']) localStorage.removeItem(k); void go('/', { replace: true }) })
  return (
    <Page title={t('Create an account')}>
      <form className="grid gap-4" onSubmit={form(() => send.mutate(undefined))}>
        <Input label={t('Your name')} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
        <Input label={t('Phone number')} type="tel" autoComplete="username" placeholder="09 420 118 220" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        <Password fresh label={t('Choose a password')} value={password} onChange={setPassword} />
        <Oops error={send.error} />
        <Button type="submit" busy={send.isPending}>{t('Create an account')}</Button>
        <p className="text-sm text-soft">{t('Been here before? Your past visits appear after front desk checks your number at your next visit.')}</p>
        <p>{t('Already have an account?')} <Link className="font-medium text-cocoa underline" to="/login">{t('Sign in')}</Link></p>
      </form>
    </Page>
  )
}
export function Access() {
  const { token = '' } = useParams(); const t = useT(); const go = useNavigate()
  const [done, setDone] = useState(false)
  const info = useGet<{ name: string; kind: 'invite' | 'reset'; needsPhone: boolean }>(done ? null : `/access/${token}`)
  const [phone, setPhone] = useState(''); const [password, setPassword] = useState('')
  const send = useSend((_: void) => post<{ role: Role }>(`/access/${token}`, { password, ...(info.data?.needsPhone && { phone }) }), (r) => { setDone(true); queryClient.removeQueries({ queryKey: [`/access/${token}`] }); void go(homeOf(r), { replace: true }) })
  if (info.isLoading) return <Page tabs={false}><Spinner /></Page>
  if (!info.data) return <Page title={t('This link no longer works')}><p>{t('Links work once and only for a few days. Please ask the salon for a new one.')}</p></Page>
  return (
    <Page tabs={false} title={t('Mingalaba, {n}', { n: info.data.name })}>
      <form className="grid gap-4" onSubmit={form(() => send.mutate())}>
        <p>{t('Choose a password. You’ll sign in with your phone number and this password.')}</p>
        {info.data.needsPhone && <Input label={t('Phone number')} type="tel" autoComplete="username" placeholder="09 420 118 220" value={phone} onChange={(e) => setPhone(e.target.value)} required />}
        <Password fresh label={t('Choose a password')} value={password} onChange={setPassword} />
        <Oops error={send.error} />
        <Button type="submit" busy={send.isPending}>{t('Save and open')}</Button>
      </form>
    </Page>
  )
}
export function PushCard() {
  const t = useT(); const cat = useCatalog().data; const [s, setS] = useState<Awaited<ReturnType<typeof pushState>>>(); const [busy, setBusy] = useState(false); const toast = useToast()
  useEffect(() => { void pushState().then(setS) }, [])
  if (!s || s === 'none') return null
  const flip = async () => { setBusy(true); try { if (s === 'on') await pushOff(); else await pushOn(cat!.pushKey) } catch { toast(t('Notifications couldn’t be switched on here.')) } setS(await pushState()); setBusy(false) }
  return <Card className="flex items-center gap-3"><Bell className="shrink-0 text-bronze" /><p className="flex-1">{t(s === 'on' ? 'Notifications are on for this phone.' : s === 'blocked' ? 'Notifications are blocked. You can allow them in your browser’s settings.' : s === 'install' ? 'To get notifications on iPhone, tap Share, then “Add to Home Screen”, and open the app from there.' : 'Get a notification when something about your visits changes.')}</p>{(s === 'on' || s === 'off') && <Button small look="plain" busy={busy} disabled={!cat} onClick={() => void flip()}>{t(s === 'on' ? 'Turn off' : 'Turn on')}</Button>}</Card>
}
export function AccountBody() {
  const me = useMe().data!; const t = useT(); const toast = useToast()
  const [name, setName] = useState(me.name); const [current, setCurrent] = useState(''); const [next, setNext] = useState(''); const [open, setOpen] = useState(false)
  const save = useSend(() => api('PATCH', '/me', { name }), () => toast(t('Saved')))
  const pass = useSend(() => post('/password', { current, next }), () => { setOpen(false); setCurrent(''); setNext(''); toast(t('Password changed')) })
  return (
    <div className="grid gap-5">
      <PushCard />
      <form className="grid gap-3" onSubmit={form(() => save.mutate(undefined))}><Input label={t('Your name')} value={name} onChange={(e) => setName(e.target.value)} /><p className="tnum text-soft">{showPhone(me.phone)}{me.role === 'client' && !me.verified && <span className="block text-sm">{t('Front desk will check this number at your next visit.')}</span>}</p><Oops error={save.error} />{name !== me.name && <Button type="submit" small className="justify-self-start" busy={save.isPending}>{t('Save')}</Button>}</form>
      {open ? <form className="grid gap-3" onSubmit={form(() => pass.mutate(undefined))}><Password label={t('Current password')} value={current} onChange={setCurrent} /><Password fresh label={t('New password')} value={next} onChange={setNext} /><Oops error={pass.error} /><Button type="submit" busy={pass.isPending}>{t('Change password')}</Button></form> : <Button look="plain" onClick={() => setOpen(true)}>{t('Change password')}</Button>}
      <Button look="quiet" onClick={() => void signOut()}>{t('Sign out')}</Button>
    </div>
  )
}
export function Account() {
  const me = useMe(); const t = useT()
  if (me.isPending) return <Page><Spinner /></Page>
  if (!me.data) return <Navigate to="/login" replace />
  return <Page title={t('Account')}><AccountBody /></Page>
}
export function AlertList() {
  const r = useGet<Alert[]>('/alerts'); const t = useT(); const [first] = useState(() => new Set<string>()); const { l } = useLocale()
  const read = useSend(() => post('/alerts/read'))
  useEffect(() => { if (r.data?.some((a) => !a.read)) { r.data.filter((a) => !a.read).forEach((a) => first.add(a.id)); read.mutate(undefined); void navigator.clearAppBadge?.() } }, [r.data]) // eslint-disable-line
  if (r.isPending) return <Spinner />
  if (!r.data?.length) return <><Oops error={r.error} />{!r.error && <Empty>{t('No messages yet.')}</Empty>}</>
  return <ul className="grid gap-2">{r.data.map((a) => <li key={a.id}><Link to={a.link} className={cx('block rounded-2xl border px-4 py-3', first.has(a.id) ? 'border-gold bg-gold/25' : 'border-line bg-white')}><p className="font-medium">{a.title}</p><p className="text-soft">{a.body}</p><p className="mt-1 text-sm text-soft">{new Date(a.at).toLocaleString(l === 'my' ? 'my-MM' : 'en-GB', { timeZone: 'Asia/Yangon', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p></Link></li>)}</ul>
}
export function Alerts() { const t = useT(); const me = useMe(); return me.data === null ? <Navigate to="/login" replace /> : <Page title={t('Messages')}><AlertList /></Page> }
