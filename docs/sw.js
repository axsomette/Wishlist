// Garde une copie de l'interface pour qu'elle s'ouvre même avec un mauvais réseau.
// Réseau d'abord : une nouvelle version du site est toujours prise en compte.
// Les données (Supabase) et les images des boutiques ne passent jamais par ce cache.
const PREFIX = 'emballe-'
const CACHE = PREFIX + 'v1'
const SCOPE = new URL(self.registration.scope)

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add('./')).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  // L'origine est partagée avec d'autres sites GitHub Pages : on ne touche qu'à nos caches.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return
  event.respondWith(networkFirst(request))
})

async function networkFirst(request) {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(request)
    if (response.status === 200) cache.put(request, response.clone()).catch(() => {})
    return response
  } catch (error) {
    const saved = await cache.match(request, { ignoreSearch: true }) ?? (request.mode === 'navigate' && await cache.match('./'))
    if (saved) return saved
    throw error
  }
}
