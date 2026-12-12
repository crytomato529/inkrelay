'use strict'
const base = self.registration.scope
const prefix = 'inkrelay-shell:' + base + ':'
const cacheName = prefix + '1-' + (new URL(self.location.href).searchParams.get('v') || 'default')
const shell = [
  'index.html', 'manifest.webmanifest', 'mark.svg', 'range.svg', 'icon-192.png', 'icon-512.png',
  'style.css', 'cards.css', 'desk.css', 'inbox.css', 'inbox.js',
  'feeds.js', 'core.js', 'trends.js', 'export.js', 'revisions.js', 'cards.js', 'desk.js',
  'app.js', 'pwa.js'
]
const paths = new Map(shell.map(file => [new URL(file, base).href, file]))
paths.set(base, 'index.html')

// A single addAll transaction means a failed download never replaces a usable shell.
async function populate() {
  const cache = await caches.open(cacheName)
  const requests = shell.map(file => new Request(new URL(file, base), {
    cache: 'reload', credentials: 'omit', mode: 'same-origin', redirect: 'error'
  }))
  await cache.addAll(requests)
}
self.addEventListener('install', event => {
  event.waitUntil(populate().then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== cacheName).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})

async function lookup(request, file) {
  // Versioned URLs are requested as written online. Offline, canonical paths use one release.
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 6500)
  try {
    const response = await fetch(request, {
      cache: 'no-cache', redirect: 'error', signal: controller.signal
    })
    // A provider's branded error page can arrive as a successful HTML response to a script.
    const type = response.headers.get('content-type') || ''
    if (response.status === 200 && (file === 'index.html' || !/^text\/html\b/i.test(type))) return response
  } catch { /* fall through to the latest complete release */ }
  finally { clearTimeout(timeout) }
  const fallback = await caches.match(new URL(file, base).href, { cacheName })
  return fallback || Response.error()
}
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  url.search = ''
  url.hash = ''
  const file = paths.get(url.href)
  if (file) event.respondWith(lookup(request, file))
})
