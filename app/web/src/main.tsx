import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router'
import { Access, Account, Alerts, Login, SignUp } from './client/account.tsx'
import { Book } from './client/book.tsx'
import { Home } from './client/home.tsx'
import { Page } from './client/shell.tsx'
import { Looks, VisitPage, Visits } from './client/visit.tsx'
import { queryClient } from './lib/api.ts'
import { LocaleHost, useT } from './lib/i18n.tsx'
import { LinkButton, Spinner } from './lib/ui.tsx'
import { Toaster } from '@/components/ui/sonner'
import './styles.css'

// Staff screens load separately, so clients on mobile data don't download them.
const staff = () => import('./staff.tsx')
const pick = (k: Exclude<keyof typeof import('./staff.tsx'), 'Guard'>) => lazy(async () => ({ default: (await staff())[k] }))
const Guard = lazy(async () => ({ default: (await staff()).Guard }))
const [TeamLayout, TeamDay, TeamVisit, TeamResults, DeskLayout, DeskToday, Clients, ClientPage, StaffAlerts, StaffMe, Reports, Services, Team, Rules, Log] =
  [pick('TeamLayout'), pick('TeamDay'), pick('TeamVisit'), pick('TeamResults'), pick('DeskLayout'), pick('DeskToday'), pick('Clients'), pick('ClientPage'), pick('StaffAlerts'), pick('StaffMe'), pick('Reports'), pick('Services'), pick('Team'), pick('Rules'), pick('Log')]

function Lost() { const t = useT(); return <Page title={t('This page doesn’t exist')}><LinkButton to="/">{t('Go to the start')}</LinkButton></Page> }
function Top() { const { pathname } = useLocation(); return <div key={pathname.startsWith('/v/') ? pathname : 'x'}><Outlet /></div> }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LocaleHost><BrowserRouter>
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route element={<Top />}>
              <Route path="/" element={<Home />} />
              <Route path="/book" element={<Book />} />
              <Route path="/v/:token" element={<VisitPage />} />
              <Route path="/visits" element={<Visits />} />
              <Route path="/looks" element={<Looks />} />
              <Route path="/account" element={<Account />} />
              <Route path="/alerts" element={<Alerts />} />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<SignUp />} />
              <Route path="/access/:token" element={<Access />} />
            </Route>
            <Route element={<Guard roles={['stylist', 'desk', 'owner']} />}>
              <Route path="/team" element={<TeamLayout />}>
                <Route index element={<TeamDay />} /><Route path="visit/:id" element={<TeamVisit />} /><Route path="results" element={<TeamResults />} /><Route path="alerts" element={<StaffAlerts />} /><Route path="me" element={<StaffMe />} />
              </Route>
            </Route>
            <Route element={<Guard roles={['desk', 'owner']} />}>
              <Route path="/desk" element={<DeskLayout />}>
                <Route index element={<DeskToday />} /><Route path="clients" element={<Clients />} /><Route path="clients/:id" element={<ClientPage />} /><Route path="alerts" element={<StaffAlerts />} /><Route path="me" element={<StaffMe />} />
              </Route>
            </Route>
            <Route element={<Guard roles={['owner']} />}>
              <Route path="/owner" element={<DeskLayout />}>
                <Route index element={<Navigate to="reports" replace />} /><Route path="reports" element={<Reports />} /><Route path="services" element={<Services />} /><Route path="team" element={<Team />} /><Route path="rules" element={<Rules />} /><Route path="log" element={<Log />} />
              </Route>
            </Route>
            <Route path="*" element={<Lost />} />
          </Routes>
        </Suspense>
      </BrowserRouter><Toaster position="top-center" /></LocaleHost>
    </QueryClientProvider>
  </StrictMode>,
)
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js')
