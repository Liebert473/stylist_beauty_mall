import { and, count, eq } from 'drizzle-orm'
import type { PhotoRef } from '../shared/types.ts'
import { dateOf } from '../shared/time.ts'
import type { Ctx } from './app.ts'
import { randomToken } from './booking.ts'
import { Problem, type Tx } from './db.ts'
import { photos } from './schema.ts'

const MAX = 4 * 1024 * 1024
/** Trust the bytes, not the file name. */
const kindOf = (b: Uint8Array) =>
  b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg'
  : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e ? 'image/png'
  : String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP' ? 'image/webp' : null

export async function readImage(c: Ctx) {
  if (Number(c.req.header('content-length') ?? 0) > MAX) throw new Problem('That photo is too large. Please use one under 4 MB.')
  const bytes = new Uint8Array(await c.req.arrayBuffer())
  if (bytes.length > MAX) throw new Problem('That photo is too large. Please use one under 4 MB.')
  const type = kindOf(bytes)
  if (!type) throw new Problem('Please choose a JPG, PNG or WebP photo.')
  return { bytes, type }
}
export async function storePhoto(c: Ctx, tx: Tx, p: { clientId: string; visitId: string; kind: 'request' | 'before' | 'after'; max: number }): Promise<PhotoRef> {
  const { bytes, type } = await readImage(c)
  const [n] = await tx.select({ n: count() }).from(photos).where(and(eq(photos.visitId, p.visitId), eq(photos.kind, p.kind)))
  if (n!.n >= p.max) throw new Problem(`You can add up to ${p.max} photos.`, 409)
  const key = `clients/${p.clientId}/${randomToken(16)}`
  await c.env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: type } })
  const [row] = await tx.insert(photos).values({ clientId: p.clientId, visitId: p.visitId, kind: p.kind, key, type, createdBy: c.get('me')?.id ?? null }).returning()
  return photoRef(row!)
}
export const photoRef = (r: typeof photos.$inferSelect): PhotoRef => ({ id: r.id, kind: r.kind, url: `/api/photo/${r.id}`, date: dateOf(r.createdAt) })
export async function sendObject(c: Ctx, key: string, cache: string) {
  const o = await c.env.PHOTOS.get(key)
  if (!o) throw new Problem('That photo is gone.', 404)
  return new Response(o.body as unknown as BodyInit, { headers: { 'Content-Type': o.httpMetadata?.contentType ?? 'image/jpeg', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } })
}
