// Keeps the app opening on a weak connection, and shows notifications.
const SHELL = 'shell-v1'
const DATA = 'data-v1'
// The last seen copy of these is shown when there is no internet. Everything else needs a connection.
const KEEP = [/^\/api\/catalog$/, /^\/api\/me$/, /^\/api\/me\/home$/, /^\/api\/team\/day/, /^\/api\/desk\/day/, /^\/api\/desk\/todo$/, /^\/api\/visits\/[^/]+$/]

self.addEventListener('install', (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/img/mono.png'])).then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('message', (e) => { if (e.data === 'signed-out') e.waitUntil(caches.delete(DATA)) })

const fresh = async (req, store, key = req) => {
  const cache = await caches.open(store)
  try {
    const r = await fetch(req)
    if (r.ok) await cache.put(key, r.clone())
    else if (r.status === 401 || r.status === 403) await cache.delete(key)
    return r
  } catch (err) {
    const old = await cache.match(key)
    if (!old) throw err
    const h = new Headers(old.headers)
    h.set('x-offline', '1')
    return new Response(old.body, { status: 200, headers: h })
  }
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin) return
  if (u.pathname.startsWith('/api/')) {
    if (KEEP.some((k) => k.test(u.pathname))) e.respondWith(fresh(e.request, DATA))
    return
  }
  if (e.request.mode === 'navigate') return e.respondWith(fresh(new Request('/'), SHELL, '/'))
  // Built files have a new name whenever they change, so a saved copy is always right.
  if (u.pathname.startsWith('/assets/')) e.respondWith(caches.open(SHELL).then(async (c) => (await c.match(e.request)) ?? fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r })))
  else if (/^\/(img|icons)\//.test(u.pathname)) e.respondWith(fresh(e.request, SHELL))
})

// The push itself is empty; the words come from the salon's own server.
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let list = []
  try { const r = await fetch('/api/alerts?unread=1', { credentials: 'same-origin' }); if (r.ok) list = await r.json() } catch {}
  const a = list[0] ?? { title: 'Stylist Beauty Mall', body: 'Open the app to see what’s new.', link: '/', id: 'new' }
  await self.registration.showNotification(a.title, { body: a.body, tag: a.id, icon: '/icons/icon-192.png', data: { link: a.link } })
  if (navigator.setAppBadge) await navigator.setAppBadge(list.length || 1).catch(() => {})
})()))
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const link = new URL(e.notification.data?.link ?? '/', location.origin).href
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (cs) => {
    if (cs[0]) { await cs[0].focus(); return cs[0].navigate(link).catch(() => self.clients.openWindow(link)) }
    return self.clients.openWindow(link)
  }))
})
