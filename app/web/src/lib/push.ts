import { api, post } from './api.ts'

export const pushState = async (): Promise<'on' | 'off' | 'blocked' | 'install' | 'none'> => {
  const ios = /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return ios ? 'install' : 'none'
  if (Notification.permission === 'denied') return 'blocked'
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off'
}
export async function pushOn(key: string) {
  if ((await Notification.requestPermission()) !== 'granted') return false
  const reg = await navigator.serviceWorker.ready
  const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes })
  await post('/push', { endpoint: sub.endpoint })
  return true
}
export async function pushOff() {
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
  if (!sub) return
  await api('POST', '/push/off', { endpoint: sub.endpoint }).catch(() => {})
  await sub.unsubscribe()
}
