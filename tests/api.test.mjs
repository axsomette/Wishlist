// Vérifie les règles de secret contre une vraie base : `npx supabase start` puis `npm run test:api`.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'

const API = process.env.API_URL ?? 'http://127.0.0.1:54321'
const KEY = process.env.PUBLISHABLE_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'
const FUNCTIONS = process.env.FUNCTIONS_URL ?? `${API}/functions/v1`
const DB = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

async function call(path, { token, method = 'POST', body } = {}) {
  const res = await fetch(path.startsWith('/functions/v1') ? FUNCTIONS + path.slice(13) : API + path, {
    method,
    headers: {
      apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=representation',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, data: text ? JSON.parse(text) : null }
}
const rpc = (name, body, token) => call(`/rest/v1/rpc/${name}`, { body, token })
const sql = (query) => execFileSync('psql', [DB, '-qAt', '-c', query]).toString().trim()

async function signUp() {
  const email = `t${crypto.randomUUID()}@example.com`
  const { data } = await call('/auth/v1/signup', { body: { email, password: 'motdepasse-test' } })
  assert.ok(data.access_token, JSON.stringify(data))
  return data.access_token
}
async function newList(token, extra = {}) {
  const { status, data } = await call('/rest/v1/wishlists', {
    token, body: { title: 'Noël', recipient: 'Léa', ends_at: new Date(Date.now() + 864e5).toISOString(), ...extra },
  })
  assert.equal(status, 201, JSON.stringify(data))
  return data[0]
}
async function newItem(token, wishlist_id, title = 'Vélo') {
  const { status, data } = await call('/rest/v1/items', { token, body: { wishlist_id, title, url: 'https://x.fr/velo', price: 20 } })
  assert.equal(status, 201, JSON.stringify(data))
  return data[0]
}
const visitor = () => crypto.randomUUID() + crypto.randomUUID()
const shared = async (list, who, token) => (await rpc('get_shared_wishlist', { p_token: list.share_token, p_visitor: who }, token)).data
const end = (list) => sql(`alter table wishlists disable trigger user; update wishlists set ends_at = now() - interval '1 minute' where id='${list.id}'; alter table wishlists enable trigger user`)

const owner = await signUp()

test('réservation, doublon refusé, annulation par la même personne seulement', async () => {
  const list = await newList(owner)
  const item = await newItem(owner, list.id)
  const [a, b] = [visitor(), visitor()]
  const claim = (who) => rpc('claim_item', { p_token: list.share_token, p_item: item.id, p_visitor: who })

  const results = (await Promise.all([claim(a), claim(b)])).map((r) => r.data).sort()
  assert.deepEqual(results, ['claimed', 'taken'], 'deux clics simultanés : un seul gagne')

  const mineA = (await shared(list, a)).items[0].mine
  const [winner, loser] = mineA ? [a, b] : [b, a]
  assert.deepEqual([(await shared(list, loser)).items[0].taken, (await shared(list, loser)).items[0].mine], [true, false])

  await rpc('release_item', { p_token: list.share_token, p_item: item.id, p_visitor: loser })
  assert.equal((await shared(list, winner)).items[0].taken, true, "un autre invité ne peut pas annuler")
  await rpc('release_item', { p_token: list.share_token, p_item: item.id, p_visitor: winner })
  assert.equal((await shared(list, winner)).items[0].taken, false)
})

test('le créateur ne peut rien apprendre avant la fin', async () => {
  const list = await newList(owner)
  const [taken, free] = [await newItem(owner, list.id), await newItem(owner, list.id, 'Livre')]
  await rpc('claim_item', { p_token: list.share_token, p_item: taken.id, p_visitor: visitor() })

  const view = await shared(list, visitor(), owner)
  assert.equal(view.is_owner, true)
  assert.ok(view.items.every((i) => i.taken === null && i.mine === null))
  for (const i of [taken, free]) {
    assert.equal((await rpc('claim_item', { p_token: list.share_token, p_item: i.id, p_visitor: visitor() }, owner)).data, 'owner')
  }
  assert.ok((await call('/rest/v1/claims?select=*', { method: 'GET', token: owner })).status >= 400)
  assert.ok((await call('/rest/v1/claims?select=*', { method: 'GET' })).status >= 400)
  assert.ok((await call('/rest/v1/items?select=id,claims(item_id)', { method: 'GET', token: owner })).status >= 400)
  assert.ok((await rpc('reveal_wishlist', { p_id: list.id }, owner)).status >= 400)
  assert.ok((await rpc('copy_remaining', { p_id: list.id, p_title: 'x' }, owner)).status >= 400)
  assert.ok((await call(`/rest/v1/wishlists?id=eq.${list.id}`, { method: 'PATCH', token: owner, body: { revealed_at: new Date().toISOString() } })).status >= 400)
  assert.ok((await call(`/rest/v1/wishlists?id=eq.${list.id}`, { method: 'PATCH', token: owner, body: { ends_at: '2020-01-01' } })).status >= 400)
  assert.ok((await call(`/rest/v1/items?id=eq.${taken.id}`, { method: 'DELETE', token: owner })).status >= 400)
})

test('un cadeau retiré reste visible pour la personne qui l’a pris', async () => {
  const list = await newList(owner)
  const item = await newItem(owner, list.id)
  const [a, b] = [visitor(), visitor()]
  await rpc('claim_item', { p_token: list.share_token, p_item: item.id, p_visitor: a })
  const res = await call(`/rest/v1/items?id=eq.${item.id}`, { method: 'PATCH', token: owner, body: { removed_at: new Date().toISOString() } })
  assert.equal(res.status, 200)
  assert.equal((await shared(list, a)).items[0].removed, true)
  assert.equal((await shared(list, b)).items.length, 0)
  assert.equal((await shared(list, a, owner)).items.length, 0, 'même secret, mais connecté en créateur : rien ne fuit')
})

test('fin de liste : réservations closes, ouverture, copie du reste', async () => {
  const list = await newList(owner)
  const [taken, free] = [await newItem(owner, list.id), await newItem(owner, list.id, 'Livre')]
  const a = visitor()
  await rpc('claim_item', { p_token: list.share_token, p_item: taken.id, p_visitor: a })
  end(list)
  assert.equal((await rpc('claim_item', { p_token: list.share_token, p_item: free.id, p_visitor: a })).data, 'ended')
  assert.equal((await rpc('release_item', { p_token: list.share_token, p_item: taken.id, p_visitor: a })).data, 'ended')
  assert.equal((await shared(list, a)).ended, true)

  assert.deepEqual((await rpc('reveal_wishlist', { p_id: list.id }, owner)).data, [taken.id])
  const reopen = await call(`/rest/v1/wishlists?id=eq.${list.id}`, { method: 'PATCH', token: owner, body: { ends_at: new Date(Date.now() + 1e9).toISOString() } })
  assert.ok(reopen.status >= 400, 'on ne rouvre pas une liste déjà ouverte')

  const { data: copy } = await rpc('copy_remaining', { p_id: list.id, p_title: 'La suite' }, owner)
  const { data: items } = await call(`/rest/v1/items?wishlist_id=eq.${copy}`, { method: 'GET', token: owner })
  assert.deepEqual(items.map((i) => i.title), ['Livre'])
})

test('les listes des autres sont inaccessibles', async () => {
  const list = await newList(owner)
  const item = await newItem(owner, list.id)
  const other = await signUp()
  assert.deepEqual((await call(`/rest/v1/wishlists?id=eq.${list.id}`, { method: 'GET', token: other })).data, [])
  assert.deepEqual((await call(`/rest/v1/items?id=eq.${item.id}`, { method: 'PATCH', token: other, body: { title: 'Piraté' } })).data, [])
  assert.ok((await call('/rest/v1/items', { token: other, body: { wishlist_id: list.id, title: 'Intrus' } })).status >= 400)
  assert.ok((await call('/rest/v1/wishlists?select=*', { method: 'GET' })).status >= 400, 'sans compte, pas de liste')
  end(list)
  assert.ok((await rpc('reveal_wishlist', { p_id: list.id }, other)).status >= 400)
  assert.equal((await rpc('get_shared_wishlist', { p_token: 'inconnu' })).data, null)
})

test('adresses dangereuses refusées', async () => {
  const list = await newList(owner)
  const res = await call('/rest/v1/items', { token: owner, body: { wishlist_id: list.id, title: 'x', url: 'javascript:alert(1)' } })
  assert.equal(res.status, 400)
})

test('lecture de produit réservée aux comptes connectés, réseau interne refusé', async () => {
  assert.equal((await call('/functions/v1/product-preview', { body: { url: 'https://example.com' } })).status, 401)
  assert.equal((await call('/functions/v1/product-preview', { token: KEY, body: { url: 'https://example.com' } })).status, 401)
  for (const url of ['http://127.0.0.1/', 'http://169.254.169.254/latest', 'http://kong:8000/', 'file:///etc/passwd']) {
    const { data } = await call('/functions/v1/product-preview', { token: owner, body: { url } })
    assert.deepEqual([data.found, data.reason], [false, 'forbidden'], url)
  }
})
