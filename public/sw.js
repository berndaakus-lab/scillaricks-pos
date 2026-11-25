/* Service worker for Scillarick's POS.
 *
 * Rules (a till must never show stale money data):
 *  • /api/*        → never cached, never touched.
 *  • Page requests → network first; if the network is down show /offline.
 *  • Static files  → (Next build files, icons, fonts) cache first, they are content-hashed.
 * Pages themselves are NOT cached: they contain signed-in data.
 */
const VERSION = 'v1'
const STATIC = `sc-static-${VERSION}`
const SHELL = ['/offline', '/icons/icon-192.png', '/icons/icon-512.png', '/brand/mark.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(STATIC).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('sc-') && k !== STATIC).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/offline')))
    return
  }

  const isStatic =
    url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/brand/') || /\.(woff2?|png|jpg|svg|ico)$/.test(url.pathname)
  if (isStatic) {
    event.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC).then(c => c.put(req, copy)) }
        return res
      }))
    )
  }
})
