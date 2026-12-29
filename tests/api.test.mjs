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
  const { data } = await call('/auth/v1/signup', { body: { email, password: 'mot-de-passe-test' } })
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

test('aucune trace interne de PostgreSQL ne trahit une réservation', async () => {
  // Réserver verrouille la ligne du cadeau et y laisse un numéro de transaction (xmax) : il doit rester illisible.
  const list = await newList(owner)
  const item = await newItem(owner, list.id)
  await rpc('claim_item', { p_token: list.share_token, p_item: item.id, p_visitor: visitor() })
  for (const table of ['items', 'wishlists']) {
    for (const column of ['xmax', 'xmin', 'cmax', 'cmin', 'ctid', 'tableoid']) {
      const get = (query) => call(`/rest/v1/${table}?${query}`, { method: 'GET', token: owner })
      assert.ok((await get(`select=id,${column}`)).status >= 400, `${table}.${column} lisible`)
      assert.ok((await get(`select=id&${column}=not.is.null`)).status >= 400, `${table}.${column} utilisable en filtre`)
      assert.ok((await get(`select=id&order=${column}`)).status >= 400, `${table}.${column} utilisable en tri`)
    }
  }
  const patch = await call(`/rest/v1/items?id=eq.${item.id}&select=id,xmax`, { method: 'PATCH', token: owner, body: { note: 'x' } })
  assert.ok(patch.status >= 400, 'xmax lisible après une modification')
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

test('impossible de falsifier une liste ou un cadeau', async () => {
  const list = await newList(owner)
  const other = await newList(owner)
  const item = await newItem(owner, list.id)
  const stranger = (await call('/auth/v1/user', { method: 'GET', token: await signUp() })).data.id
  for (const body of [{ owner_id: stranger }, { share_token: 'facile' }, { revealed_at: null }, { id: crypto.randomUUID() }]) {
    assert.ok((await call(`/rest/v1/wishlists?id=eq.${list.id}`, { method: 'PATCH', token: owner, body })).status >= 400, JSON.stringify(body))
    assert.ok((await call('/rest/v1/wishlists', { token: owner, body: { title: 'x', recipient: 'x', ...body } })).status >= 400, JSON.stringify(body))
  }
  assert.ok((await call(`/rest/v1/items?id=eq.${item.id}`, { method: 'PATCH', token: owner, body: { wishlist_id: other.id } })).status >= 400)
  for (const body of [{ title: ' ' }, { title: 'x'.repeat(201) }, { price: -1 }, { currency: 'euro' }, { note: 'x'.repeat(301) }]) {
    assert.ok((await call(`/rest/v1/items?id=eq.${item.id}`, { method: 'PATCH', token: owner, body })).status >= 400, JSON.stringify(body).slice(0, 40))
  }
})

test('un invité ne peut agir que sur la liste de son lien', async () => {
  const [mine, other] = [await newList(owner), await newList(owner)]
  const item = await newItem(owner, other.id)
  const claim = (p_token, p_visitor) => rpc('claim_item', { p_token, p_item: item.id, p_visitor })
  assert.equal((await claim(mine.share_token, visitor())).data, 'not_found')
  for (const bad of ['court', '', null, 'x'.repeat(101)]) assert.ok((await claim(other.share_token, bad)).status >= 400, String(bad))
  assert.equal((await shared(other, visitor())).items[0].taken, false)
  const keys = Object.keys((await shared(other, visitor())))
  assert.ok(!keys.some((k) => /owner_id|token|revealed|^id$/.test(k)), `rien de privé dans la vue invité : ${keys}`)
})

test('seules les fonctions prévues sont appelables, aucune table n’est ouverte sans compte', () => {
  const granted = (role) => sql(`select string_agg(p.proname, ',' order by p.proname) from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('${role}', p.oid, 'execute')`)
  assert.equal(granted('anon'), 'claim_item,get_shared_wishlist,release_item')
  assert.equal(granted('authenticated'), 'claim_item,copy_remaining,count_preview,get_shared_wishlist,release_item,reveal_wishlist')
  const tables = sql("select string_agg(distinct table_name || ':' || grantee, ',') from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon', 'authenticated')")
  assert.deepEqual(tables.split(',').sort(), ['items:authenticated', 'wishlists:authenticated'])
  assert.equal(sql("select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity"), '0')
  assert.equal(sql("select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and not 'search_path=\"\"' = any(proconfig)"), '0')
})

test('limites : listes, cadeaux et lectures de produits', async () => {
  const token = await signUp()
  const { id } = (await call('/auth/v1/user', { method: 'GET', token })).data
  const list = await newList(token)
  sql(`insert into wishlists (owner_id, title, recipient) select '${id}', 'x', 'x' from generate_series(1, 49)`)
  const more = await call('/rest/v1/wishlists', { token, body: { title: 'x', recipient: 'x' } })
  assert.deepEqual([more.status, more.data.message], [400, 'TOO_MANY_LISTS'])
  sql(`insert into items (wishlist_id, title) select '${list.id}', 'x' from generate_series(1, 300)`)
  const item = await call('/rest/v1/items', { token, body: { wishlist_id: list.id, title: 'x' } })
  assert.deepEqual([item.status, item.data.message], [400, 'TOO_MANY_ITEMS'])

  assert.equal((await rpc('count_preview', {}, token)).data, true)
  sql(`update preview_usage set used = 150 where user_id = '${id}'`)
  assert.equal((await rpc('count_preview', {}, token)).data, false)
  sql(`update preview_usage set day = current_date - 1 where user_id = '${id}'`)
  assert.equal((await rpc('count_preview', {}, token)).data, true, 'le compteur repart chaque jour')
  assert.ok((await rpc('count_preview', {})).status >= 400)
  assert.ok((await call('/rest/v1/preview_usage?select=*', { method: 'GET', token })).status >= 400)
})

test('adresses dangereuses refusées', async () => {
  const list = await newList(owner)
  for (const field of ['url', 'image_url']) {
    for (const value of ['javascript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', 'vbscript:x', '//evil.fr', 'file:///etc/passwd']) {
      const res = await call('/rest/v1/items', { token: owner, body: { wishlist_id: list.id, title: 'x', [field]: value } })
      assert.equal(res.status, 400, `${field} ${value}`)
    }
  }
})

test('lecture de produit réservée aux comptes connectés, réseau interne refusé', async () => {
  assert.equal((await call('/functions/v1/product-preview', { body: { url: 'https://example.com' } })).status, 401)
  assert.equal((await call('/functions/v1/product-preview', { token: KEY, body: { url: 'https://example.com' } })).status, 401)
  for (const url of ['http://127.0.0.1/', 'http://169.254.169.254/latest', 'http://kong:8000/', 'http://localhost./', 'http://metadata.google.internal./', 'file:///etc/passwd']) {
    const { data } = await call('/functions/v1/product-preview', { token: owner, body: { url } })
    assert.deepEqual([data.found, data.reason], [false, 'forbidden'], url)
  }
})
