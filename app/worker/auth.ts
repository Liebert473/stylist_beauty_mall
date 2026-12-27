import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { phoneNumber } from 'better-auth/plugins/phone-number'
import { and, eq, isNull } from 'drizzle-orm'
import type { Role } from '../shared/rules.ts'
import { randomToken } from './booking.ts'
import { Problem, type Db, type Tx } from './db.ts'
import { accessLinks, account, session, user, verification } from './schema.ts'

export const makeAuth = (db: Db, secret: string, origin: string) =>
  betterAuth({
    database: drizzleAdapter(db, { provider: 'pg', schema: { user, session, account, verification } }),
    secret,
    baseURL: origin,
    trustedOrigins: [origin],
    telemetry: { enabled: false },
    // Accounts are only created by our own signup and invite routes.
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8, maxPasswordLength: 128 },
    plugins: [phoneNumber({ sendOTP: () => { throw new Error('No SMS provider is set up') } })],
    user: {
      additionalFields: {
        role: { type: 'string', input: false, defaultValue: 'client' },
        active: { type: 'boolean', input: false, defaultValue: true },
        locale: { type: 'string', input: false, defaultValue: 'en' },
      },
    },
    session: { expiresIn: 60 * 86_400, updateAge: 86_400 },
    advanced: { cookiePrefix: 'stylist', ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    rateLimit: { enabled: false }, // done with Cloudflare rate limits before the request gets here
  })
export type Auth = ReturnType<typeof makeAuth>

export const goodPassword = (p: string, phone?: string | null) => {
  if (p.length < 8) throw new Problem('Use at least 8 characters for the password.')
  if (/^(.)\1+$/.test(p) || /^(12345678|password|qwertyui)/i.test(p) || (phone && phone.includes(p.replace(/^0/, '')) && /^\d+$/.test(p)))
    throw new Problem('That password is too easy to guess. Please choose another.')
}

/** Creates a login. Email is unused, but the auth tables need a unique one. */
export async function createUser(tx: Tx, auth: Auth, u: { name: string; phone: string | null; role: Role; password?: string; locale?: 'en' | 'my' }) {
  const id = randomToken(16)
  await tx.insert(user).values({ id, name: u.name, email: `${id.toLowerCase()}@no-email.invalid`, phoneNumber: u.phone, role: u.role, locale: u.locale ?? 'en' })
  if (u.password) await setPassword(tx, auth, id, u.password)
  return id
}
export async function setPassword(tx: Tx, auth: Auth, userId: string, password: string) {
  const hash = await (await auth.$context).password.hash(password)
  await tx.delete(account).where(and(eq(account.userId, userId), eq(account.providerId, 'credential')))
  await tx.insert(account).values({ id: randomToken(16), accountId: userId, providerId: 'credential', userId, password: hash })
  await tx.delete(session).where(eq(session.userId, userId))
}

export const hashToken = async (token: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map((b) => b.toString(16).padStart(2, '0')).join('')

/** A one-time link to choose a password. Making a new one cancels older ones. */
export async function makeAccessLink(tx: Tx, userId: string, kind: 'invite' | 'reset', createdBy: string | null) {
  const token = randomToken(24)
  await tx.delete(accessLinks).where(and(eq(accessLinks.userId, userId), isNull(accessLinks.usedAt)))
  await tx.insert(accessLinks).values({ tokenHash: await hashToken(token), userId, kind, createdBy, expiresAt: new Date(Date.now() + (kind === 'invite' ? 7 : 1) * 86_400_000) })
  return token
}
export async function findAccessLink(db: Tx, token: string) {
  const [row] = await db.select({ link: accessLinks, user }).from(accessLinks).innerJoin(user, eq(user.id, accessLinks.userId)).where(eq(accessLinks.tokenHash, await hashToken(token)))
  if (!row || row.link.usedAt || row.link.expiresAt < new Date() || !row.user.active) throw new Problem('This link has expired or was already used. Ask the salon for a new one.', 404, 'link_expired')
  return row
}
