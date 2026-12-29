// Le service worker : il partage son origine avec d'autres sites GitHub Pages, il doit rester chez lui.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { beforeEach, test } from 'node:test'
import vm from 'node:vm'

const code = await readFile(new URL('../../docs/sw.js', import.meta.url), 'utf8')
const SITE = 'https://moi.github.io/Wishlist/'
let on, stores, network

beforeEach(() => {
  on = {}
  stores = new Map()
  network = async () => new Response('neuf')
  const key = (r) => new URL(r.url ?? r, SITE).href
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)
    return {
      add: async (r) => store.set(key(r), await network(r)),
      put: async (r, res) => store.set(key(r), res),
      match: async (r) => store.get(key(r))?.clone(),
    }
  }
  vm.runInNewContext(code, {
    URL, Promise, fetch: (r) => network(r),
    self: { registration: { scope: SITE }, addEventListener: (type, f) => (on[type] = f), skipWaiting() {}, clients: { claim() {} } },
    caches: { open, keys: async () => [...stores.keys()], delete: async (k) => stores.delete(k) },
  })
})
const wait = (type) => new Promise((resolve, reject) => on[type]({ waitUntil: (p) => p.then(resolve, reject) }))
function ask(url, { method = 'GET', mode = 'cors' } = {}) {
  let answer = null
  on.fetch({ request: { url, method, mode }, respondWith: (p) => (answer = p) })
  return answer
}

test('ne touche ni à la base, ni aux boutiques, ni aux autres sites', () => {
  for (const url of ['https://x.supabase.co/rest/v1/wishlists', 'https://www.ikea.com/a.jpg', 'https://moi.github.io/autre-site/', 'https://moi.github.io/']) assert.equal(ask(url), null, url)
  assert.equal(ask(`${SITE}js/app.js`, { method: 'POST' }), null)
})
test('réseau d’abord, copie gardée si le réseau tombe', async () => {
  assert.equal(await (await ask(`${SITE}js/app.js`)).text(), 'neuf')
  network = async () => { throw new Error('hors ligne') }
  assert.equal(await (await ask(`${SITE}js/app.js`)).text(), 'neuf')
  await assert.rejects(ask(`${SITE}js/jamais-vu.js`), /hors ligne/)
})
test('hors ligne, la page d’accueil s’ouvre', async () => {
  await wait('install')
  network = async () => { throw new Error('hors ligne') }
  assert.equal(await (await ask(`${SITE}?source=appli`, { mode: 'navigate' })).text(), 'neuf')
})
test('une page d’erreur n’est pas gardée', async () => {
  network = async () => new Response('erreur', { status: 500 })
  await ask(`${SITE}js/app.js`)
  network = async () => { throw new Error('hors ligne') }
  await assert.rejects(ask(`${SITE}js/app.js`))
})
test('nettoie seulement ses anciennes copies', async () => {
  for (const name of ['emballe-v0', 'emballe-v1', 'autre-site-v3']) stores.set(name, new Map())
  await wait('activate')
  assert.deepEqual([...stores.keys()], ['emballe-v1', 'autre-site-v3'])
})
