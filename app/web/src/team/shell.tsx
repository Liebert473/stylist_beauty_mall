import { BarChart3, CalendarDays, ClipboardList, History, Scissors, Settings2, UserRound, Users, UsersRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router'
import { buttonVariants } from '@/components/ui/button'
import type { Role } from '../../../shared/rules.ts'
import { AccountBody, AlertList } from '../client/account.tsx'
import { BellLink, Brand, Lang, OfflineBar, ON_DARK } from '../client/shell.tsx'
import { useMe } from '../lib/api.ts'
import { homeOf } from '../lib/home-of.ts'
import { English, useT } from '../lib/i18n.tsx'
import { useLive } from '../lib/live.ts'
import { cx, Spinner } from '../lib/ui.tsx'

/** Only lets the right people in; everyone else goes to their own home or the sign-in page. */
export function Guard({ roles }: { roles: Role[] }) {
  const me = useMe(); const loc = useLocation()
  const ok = !!me.data && roles.includes(me.data.role)
  useLive(ok)
  if (me.isPending) return <Spinner />
  if (!me.data) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  if (!ok) return <Navigate to={homeOf(me.data)} replace />
  return <Outlet />
}
type Tab = [string, typeof CalendarDays, string]
function Shell({ tabs, wide, lang, children }: { tabs: Tab[]; wide?: boolean; lang?: boolean; children: ReactNode }) {
  const t = useT(); const me = useMe().data!
  const base = me.role === 'stylist' ? '/team' : '/desk'
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="bg-deep"><div className={cx('mx-auto flex items-center gap-1 px-4 py-2', wide ? 'max-w-[100rem]' : 'max-w-xl')}>
        <div className="min-w-0 flex-1"><Brand to={base} short={lang} /></div>
        {wide && <nav className="hidden gap-1 lg:flex">{tabs.map(([to, , name]) => <NavLink key={to} to={to} end={to === '/desk'} className={({ isActive }) => cx(buttonVariants({ variant: isActive ? 'gold' : 'ghost' }), 'min-h-11 px-3.5 font-normal', !isActive && ON_DARK)}>{name}</NavLink>)}</nav>}
        {lang && <Lang dark />}<BellLink to={`${base}/alerts`} />
        <NavLink to={`${base}/me`} aria-label={t('Account')} className={cx(buttonVariants({ variant: 'ghost', size: 'icon' }), ON_DARK)}><UserRound className="size-[22px]" /></NavLink>
      </div></header>
      <OfflineBar />
      <main className={cx('mx-auto w-full flex-1 px-4 pt-4 pb-10', wide ? 'max-w-[100rem]' : 'max-w-xl')}>{children}</main>
      <nav className={cx('safe-b sticky bottom-0 z-20 border-t bg-card', wide && 'lg:hidden')}><div className={cx('mx-auto flex overflow-x-auto', !wide && 'max-w-xl')}>{tabs.map(([to, Icon, name]) => <NavLink key={to} to={to} end={to === base} className={({ isActive }) => cx('grid min-w-17 flex-1 place-items-center gap-0.5 px-1 pt-2 pb-1 text-xs', isActive ? 'font-medium text-primary' : 'text-muted-foreground')}><Icon size={22} />{t(name)}</NavLink>)}</div></nav>
    </div>
  )
}
export const TeamLayout = () => <Shell lang tabs={[['/team', CalendarDays, 'My day'], ['/team/results', BarChart3, 'My results']]}><Outlet /></Shell>
export function DeskLayout() {
  const me = useMe().data!
  const own: Tab[] = me.role === 'owner' ? [['/owner/reports', BarChart3, 'Reports'], ['/owner/services', Scissors, 'Services'], ['/owner/team', UsersRound, 'Team'], ['/owner/rules', Settings2, 'Rules'], ['/owner/log', History, 'History']] : []
  const my: Tab[] = me.staffId ? [['/team', ClipboardList, 'My clients']] : []
  return <English><Shell wide tabs={[['/desk', CalendarDays, 'Today'], ['/desk/clients', Users, 'Clients'], ...my, ...own]}><Outlet /></Shell></English>
}
export const StaffAlerts = () => { const t = useT(); return <div className="mx-auto max-w-xl"><h1 className="mb-4 text-[28px] text-dark">{t('Messages')}</h1><AlertList /></div> }
export const StaffMe = () => { const t = useT(); return <div className="mx-auto max-w-xl"><h1 className="mb-4 text-[28px] text-dark">{t('Account')}</h1><AccountBody /></div> }
