import { Bell, CalendarDays, House, Image, UserRound, WifiOff } from 'lucide-react'
import { useSyncExternalStore, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import type { Alert } from '../../../shared/types.ts'
import { api, offlineStore, useGet, useMe } from '../lib/api.ts'
import { useLocale, useT } from '../lib/i18n.tsx'
import { cx } from '../lib/ui.tsx'

export function OfflineBar() {
  const off = useSyncExternalStore((f) => offlineStore.on(f), offlineStore.get)
  const t = useT()
  return off ? <p role="status" className="flex items-center justify-center gap-2 bg-warnbg px-4 py-2 text-sm text-warn"><WifiOff size={16} />{t('No internet. Showing what was last loaded.')}</p> : null
}
export function Lang({ dark }: { dark?: boolean }) {
  const { l, set } = useLocale()
  const me = useMe().data
  const go = () => { const n = l === 'en' ? 'my' : 'en'; set(n); if (me) void api('PATCH', '/me', { locale: n }).catch(() => {}) }
  return <button onClick={go} lang={l === 'en' ? 'my' : 'en'} className={cx('min-h-11 rounded-full px-3', dark ? 'text-gold' : 'text-cocoa')}>{l === 'en' ? 'မြန်မာ' : 'English'}</button>
}
export function useUnread() { const me = useMe().data; return useGet<Alert[]>(me ? '/alerts?unread=1' : null, { every: 60_000 }).data?.length ?? 0 }
export function BellLink({ to }: { to: string }) {
  const n = useUnread(); const t = useT()
  return <Link to={to} aria-label={n ? t('{n} new messages', { n }) : t('Messages')} className="relative grid size-11 place-items-center rounded-full text-gold hover:bg-dark"><Bell size={22} />{n > 0 && <span className="tnum absolute right-0.5 top-0.5 grid min-w-5 place-items-center rounded-full bg-gold px-1 text-xs font-semibold text-deep">{n}</span>}</Link>
}
export const Brand = ({ to = '/', short }: { to?: string; short?: boolean }) => <Link to={to} className="flex min-w-0 items-center gap-2.5 text-gold"><img src="/img/mono.png" alt="" width={34} height={32} /><span className="truncate font-display text-lg leading-tight tracking-wide">{short ? 'Stylist' : 'Stylist Beauty Mall'}</span></Link>

export function Page({ title, children, tabs = true }: { title?: ReactNode; children: ReactNode; tabs?: boolean }) {
  const me = useMe().data
  const t = useT()
  const tab = (to: string, Icon: typeof House, name: string) => <NavLink to={to} end className={({ isActive }) => cx('grid min-w-0 flex-1 place-items-center gap-0.5 pt-2 pb-1 text-xs', isActive ? 'font-medium text-cocoa' : 'text-soft')}><Icon size={22} /><span className="max-w-full truncate">{t(name)}</span></NavLink>
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-cream sm:border-x sm:border-line">
      <header className="flex items-center gap-1 bg-deep px-4 py-2.5"><div className="min-w-0 flex-1"><Brand /></div><Lang dark />{me && <BellLink to="/alerts" />}</header>
      <OfflineBar />
      <main className="flex-1 px-4 pt-5 pb-8">{title && <h1 className="mb-4 text-[28px] text-dark">{title}</h1>}{children}</main>
      {tabs && (
        <nav className="safe-b sticky bottom-0 z-10 flex border-t border-line bg-white">
          {tab('/', House, 'Home')}{tab('/visits', CalendarDays, 'Visits')}{me && tab('/looks', Image, 'My looks')}{tab(me ? '/account' : '/login', UserRound, me ? 'Account' : 'Sign in')}
        </nav>
      )}
    </div>
  )
}
