import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Locale } from '../../../shared/time.ts'
import { MY } from './my.ts'

type T = (en: string, v?: Record<string, string | number>) => string
const fill = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? '')) : s)
export const translate = (l: Locale): T => (en, v) => fill(l === 'my' ? (MY[en] ?? en) : en, v)

const Ctx = createContext<{ l: Locale; set: (l: Locale) => void }>({ l: 'en', set: () => {} })
export const useLocale = () => useContext(Ctx)
export const useT = () => translate(useContext(Ctx).l)
/** The Burmese name of a service, category or person when there is one. */
export const useName = () => { const { l } = useLocale(); return (x: { name: string; nameMy?: string } | undefined) => (x ? (l === 'my' && x.nameMy ? x.nameMy : x.name) : '') }

const first = (): Locale => { const s = localStorage.getItem('lang'); return s === 'en' || s === 'my' ? s : /^my/i.test(navigator.language) ? 'my' : 'en' }
export function LocaleHost({ children }: { children: ReactNode }) {
  const [l, setL] = useState<Locale>(first)
  useEffect(() => { document.documentElement.lang = l }, [l])
  return <Ctx value={{ l, set: (x) => { localStorage.setItem('lang', x); setL(x) } }}>{children}</Ctx>
}
/** Desk and owner screens are in English, whatever the phone is set to. */
export const English = ({ children }: { children: ReactNode }) => <Ctx value={{ l: 'en', set: () => {} }}><div lang="en" className="contents">{children}</div></Ctx>
