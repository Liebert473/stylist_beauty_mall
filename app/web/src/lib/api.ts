import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Catalog, Me } from '../../../shared/types.ts'

export class ApiError extends Error {
  code: string; status: number
  constructor(message: string, code: string, status: number) { super(message); this.code = code; this.status = status }
}
let offline = false
const hear = new Set<() => void>()
export const offlineStore = { get: () => offline, on: (f: () => void) => { hear.add(f); return () => hear.delete(f) } }
const setOffline = (v: boolean) => { if (v !== offline) { offline = v; hear.forEach((f) => f()) } }

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const raw = body instanceof Blob
  let r: Response
  try {
    r = await fetch('/api' + path, { method, credentials: 'same-origin', headers: body === undefined || raw ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) })
  } catch {
    setOffline(true)
    throw new ApiError('No internet connection. Please try again.', 'offline', 0)
  }
  setOffline(r.headers.has('x-offline'))
  const j = await r.json().catch(() => null) as { error?: string; code?: string } | null
  if (!r.ok) throw new ApiError(j?.error ?? 'Something went wrong. Please try again.', j?.code ?? 'server', r.status)
  return j as T
}
export const get = <T,>(p: string) => api<T>('GET', p)
export const post = <T = unknown,>(p: string, b: unknown = {}) => api<T>('POST', p, b)

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, networkMode: 'always', retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) }, mutations: { networkMode: 'always' } },
})
export const useGet = <T,>(path: string | null, o: { every?: number; keep?: boolean } = {}) =>
  useQuery<T, ApiError>({ queryKey: [path], queryFn: () => get<T>(path!), enabled: !!path, refetchInterval: o.every, placeholderData: o.keep ? (x: T | undefined) => x : undefined } as Parameters<typeof useQuery<T, ApiError>>[0])
export const useMe = () => useGet<Me | null>('/me')
export const useCatalog = () => useQuery<Catalog, ApiError>({ queryKey: ['/catalog'], queryFn: () => get<Catalog>('/catalog'), staleTime: 5 * 60_000 })

/** A change on the server. Afterwards everything on screen is loaded again, so no screen keeps an old answer. */
export function useSend<A, R = unknown>(fn: (a: A) => Promise<R>, done?: (r: R, a: A) => void) {
  const qc = useQueryClient()
  return useMutation<R, ApiError, A>({ mutationFn: fn, onSuccess: async (r, a) => { done?.(r, a); await qc.invalidateQueries() }, onError: (e) => { if (e.status === 409) void qc.invalidateQueries() } })
}

/** Makes a phone photo small enough to send on mobile data. */
export async function shrink(file: File, max = 1400): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new ApiError('This photo can’t be opened. Please choose a JPG or PNG.', 'photo', 0) })
  const k = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('photo'))), 'image/jpeg', 0.82))
}
export async function signOut() {
  await post('/logout').catch(() => {})
  navigator.serviceWorker?.controller?.postMessage('signed-out')
  queryClient.clear()
  location.assign('/')
}
