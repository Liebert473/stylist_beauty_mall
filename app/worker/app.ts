import type { Context } from 'hono'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Role } from '../shared/rules.ts'
import type { Me, Visit } from '../shared/types.ts'
import { oneVisit } from './booking.ts'
import { must, pgCode, Problem, type Db, type Tx } from './db.ts'
import type { Auth } from './auth.ts'
import type { Board } from './board.ts'
import { notify, type Note } from './notify.ts'
import { staff } from './schema.ts'

export interface Vars {
  db: Db; auth: Auth; me: Me | null; origin: string
  /** Work to finish after the reply is sent. */
  jobs: (() => Promise<unknown>)[]
}
export type App = { Bindings: Env; Variables: Vars }
export type Ctx = Context<App>

/** The one live board every staff screen listens to. */
export const board = (env: Env) => env.BOARD.get(env.BOARD.idFromName('salon')) as unknown as DurableObjectStub<Board>

export async function body<T extends z.ZodType>(c: Ctx, schema: T): Promise<z.infer<T>> {
  const raw: unknown = await c.req.json().catch(() => { throw new Problem('The request could not be read.') })
  const r = schema.safeParse(raw)
  if (!r.success) {
    const i = r.error.issues[0]!
    throw new Problem(i.code === 'custom' || i.message.endsWith('.') ? i.message : `Please check “${i.path.join(' ') || 'the form'}”: ${i.message}.`)
  }
  return r.data
}

export const signedIn = (c: Ctx): Me => {
  const me = c.get('me')
  if (!me) throw new Problem('Please sign in.', 401, 'signed_out')
  return me
}
export const allow = (c: Ctx, ...roles: Role[]): Me => {
  const me = signedIn(c)
  if (!roles.includes(me.role)) throw new Problem('Your account can’t do that.', 403, 'not_allowed')
  return me
}
export const isDesk = (me: Me | null) => me?.role === 'desk' || me?.role === 'owner'

/** Runs a change in one transaction, with friendly messages for the database's own refusals. */
export async function change<T>(c: Ctx, fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    const out = await c.get('db').transaction(fn)
    c.get('jobs').push(() => board(c.env).changed())
    return out
  } catch (e) {
    const code = pgCode(e)
    if (code === '23P01') throw new Problem('That time was just taken. Please choose another.', 409, 'taken')
    if (code === '23505') throw new Problem('That already exists.', 409, 'exists')
    if (code === '23503') throw new Problem('That is still used somewhere, so it can’t be removed.', 409, 'in_use')
    throw e
  }
}
/** Alerts are saved with the change; the push goes out after the reply. */
export const tell = async (c: Ctx, tx: Tx, users: (string | null | undefined)[], note: Note | ((l: 'en' | 'my') => Note)) => {
  const me = c.get('me')?.id
  const send = await notify(tx, c.env, c.get('origin'), users.filter((u) => u !== me), note)
  c.get('jobs').push(send)
}

export const myStaffId = async (db: Tx, userId: string) => (await db.select({ id: staff.id }).from(staff).where(eq(staff.userId, userId)))[0]?.id ?? null

/** Loads a visit this staff member may work on. */
export async function visitFor(c: Ctx, tx: Tx, id: string): Promise<{ me: Me; v: Visit }> {
  const me = allow(c, 'stylist', 'desk', 'owner')
  if (!z.uuid().safeParse(id).success) throw new Problem('Not found.', 404)
  const v = must(await oneVisit(tx, id), 'That booking no longer exists.')
  if (me.role === 'stylist' && !v.items.some((i) => i.staffId === me.staffId)) throw new Problem('This client isn’t on your list.', 403, 'not_allowed')
  return { me, v }
}
/** What a stylist or a client may see of a visit. */
export const forStylist = (v: Visit, phones: boolean): Visit => ({ ...v, phone: phones ? v.phone : null, token: '', deskNote: v.deskNote, payment: null })
export const forClient = (v: Visit): Visit => ({ ...v, phone: null, deskNote: '', confirmedMsgAt: null, remindedAt: null, wantsOtherTime: false })

export async function limit(l: { limit(o: { key: string }): Promise<{ success: boolean }> }, key: string) {
  if (!(await l.limit({ key })).success) throw new Problem('Too many tries. Please wait a minute and try again.', 429, 'slow_down')
}
