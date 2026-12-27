import { execFileSync } from 'node:child_process'
import pg from 'pg'
import { addDays, dateOf, minOf } from '../../shared/time.ts'

export const URL_ = 'http://localhost:5198'
const PG = (process.env.LOCAL_PG ?? 'postgres://postgres:x@localhost:5433') + '/stylist_test'
export const today = dateOf(Date.now())
export const day = (n: number) => addDays(today, n)
export const nowMin = () => minOf(Date.now())
export const S = { thandar: '00000000-0000-4000-8000-000000000001', zaw: '00000000-0000-4000-8000-000000000002', ei: '00000000-0000-4000-8000-000000000003', hnin: '00000000-0000-4000-8000-000000000004' }

let n = Math.floor(Math.random() * 200)
/** One browser: keeps its cookies and has its own address. */
export class Person {
  cookie = ''
  ip = `10.1.${Math.floor(++n / 250)}.${n % 250}`
  async raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const r = await fetch(`${URL_}/api${path}`, { method, headers: { 'cf-connecting-ip': this.ip, cookie: this.cookie, ...(body instanceof Uint8Array ? {} : { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body) })
    for (const c of r.headers.getSetCookie()) {
      const [pair] = c.split(';'); const [k] = pair!.split('=')
      this.cookie = [...this.cookie.split('; ').filter((x) => x && !x.startsWith(k + '=')), ...(/max-age=0/i.test(c) ? [] : [pair!])].join('; ')
    }
    return r
  }
  async do<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await this.raw(method, path, body)
    const j = await r.json() as T & { error?: string }
    if (!r.ok) throw new Error(`${r.status} ${j.error}`)
    return j
  }
  get = <T = any>(p: string) => this.do<T>('GET', p)
  post = <T = any>(p: string, b: unknown = {}) => this.do<T>('POST', p, b)
}
export const query = async (sql: string, args: unknown[] = []) => {
  const db = new pg.Client(PG); await db.connect()
  try { return (await db.query(sql, args)).rows } finally { await db.end() }
}
let phones = 420_000_000 + Math.floor(Math.random() * 9_000_000)
export const phone = () => `09${phones++}`
export const PASS = 'golden-comb-7'

export async function crew() {
  const link = execFileSync('node', ['scripts/owner-link.mjs', URL_], { env: { ...process.env, DATABASE_URL: PG } }).toString().trim()
  const owner = new Person()
  await owner.post(`/access/${link.split('/').at(-1)}`, { password: PASS, phone: phone() })
  const join = async (name: string, role: string, staffId: string | null) => {
    if (staffId) await query('update staff set user_id = null where id = $1', [staffId])
    const { token } = await owner.post('/owner/logins', { name, phone: phone(), role, staffId })
    const p = new Person(); await p.post(`/access/${token}`, { password: PASS }); return p
  }
  return { owner, desk: await join('Front desk', 'desk', null), ei: await join('Ma Ei Ei', 'stylist', S.ei), hnin: await join('Ma Hnin Ei', 'stylist', S.hnin) }
}
export async function signUp(name = 'Ma Su Su') {
  const p = new Person(); const ph = phone()
  await p.post('/signup', { name, phone: ph, password: PASS })
  return Object.assign(p, { phone: ph })
}
export const gel = (staffId: string | null = S.ei) => [{ serviceId: 'gel', staffId }]
