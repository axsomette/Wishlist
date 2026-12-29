// Sécurité de la lecture de produits : le réseau est entièrement simulé.
import { deepStrictEqual as assertEquals, rejects } from 'node:assert/strict'
import { fetchPage, isPrivateIp } from './fetch-page.ts'
import { handle } from './handler.ts'

type Reply = (url: URL) => Response
const html = (body: string, init: ResponseInit = {}) => new Response(body, { headers: { 'content-type': 'text/html' }, ...init })
const PRODUCT = '<title>Vélo bleu</title><meta property="og:title" content="Vélo bleu"><meta property="og:price:amount" content="120">'

const assertRejects = (run: () => Promise<unknown>, message: string, label?: string) => rejects(run, { message }, label)

/** Remplace DNS et réseau le temps d'un test, et note les adresses réellement appelées. */
async function withNetwork(options: { dns?: Record<string, string[]>; web?: Reply; use?: () => Response }, run: (called: string[]) => Promise<void>) {
  const { fetch, Deno: { resolveDns } } = globalThis
  const called: string[] = []
  Deno.env.set('SUPABASE_URL', 'https://base.test')
  // deno-lint-ignore no-explicit-any
  ;(Deno as any).resolveDns = (host: string, type: string) => {
    const ips = (options.dns?.[host] ?? ['93.184.216.34']).filter((ip) => ip.includes(':') === (type === 'AAAA'))
    return ips.length ? Promise.resolve(ips) : Promise.reject(new Error('aucune adresse'))
  }
  globalThis.fetch = ((input: string | URL) => {
    const url = new URL(input)
    if (url.host === 'base.test') return Promise.resolve(options.use?.() ?? Response.json(true))
    called.push(url.href)
    return Promise.resolve((options.web ?? (() => html(PRODUCT)))(url))
  }) as typeof fetch
  try {
    await run(called)
  } finally {
    globalThis.fetch = fetch
    Deno.resolveDns = resolveDns
  }
}

const ask = async (body: unknown, headers: Record<string, string> = { authorization: 'Bearer x', apikey: 'k' }) => {
  const res = await handle(new Request('https://f.test', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }))
  return { status: res.status, data: await res.json() }
}

Deno.test('adresses privées, tunnels et formes déguisées', () => {
  for (const ip of ['0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '198.18.0.1', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::1', '2001::1', '2001:0:53aa::1']) {
    assertEquals(isPrivateIp(ip), true, ip)
  }
  for (const ip of ['93.184.216.34', '172.32.0.1', '100.128.0.1', '2606:2800:220:1::1', '2001:4860:4860::8888']) assertEquals(isPrivateIp(ip), false, ip)
})

Deno.test('aucune requête ne part vers le réseau interne', async () => {
  await withNetwork({ dns: { 'piege.fr': ['10.0.0.5'], 'mixte.fr': ['93.184.216.34', '::1'], 'tunnel.fr': ['2002:7f00:1::1'] } }, async (called) => {
    for (const url of ['http://127.0.0.1/', 'http://127.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://localhost/', 'http://localhost./', 'http://kong:8000/',
      'http://metadata.google.internal/', 'http://metadata.google.internal./', 'http://x.local/', 'https://boutique.fr:8443/', 'https://moi:secret@boutique.fr/',
      'file:///etc/passwd', 'ftp://boutique.fr/', 'data:text/html,x', 'http://piege.fr/', 'http://mixte.fr/', 'http://tunnel.fr/']) {
      await assertRejects(() => fetchPage(url), 'forbidden', url)
    }
    assertEquals(called, [])
  })
})

Deno.test('un nom sans adresse est refusé', async () => {
  await withNetwork({ dns: { 'vide.fr': [] } }, async (called) => {
    await assertRejects(() => fetchPage('https://vide.fr/'), 'unresolved')
    assertEquals(called, [])
  })
})

Deno.test('chaque redirection est revérifiée', async () => {
  const web: Reply = (u) => u.host === 'boutique.fr' ? new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } }) : html('secret')
  await withNetwork({ web }, async (called) => {
    await assertRejects(() => fetchPage('https://boutique.fr/p'), 'forbidden')
    assertEquals(called, ['https://boutique.fr/p'])
  })
})

Deno.test('boucle de redirections et page trop lourde sont bornées', async () => {
  await withNetwork({ web: () => new Response(null, { status: 301, headers: { location: '/encore' } }) }, async (called) => {
    await assertRejects(() => fetchPage('https://boutique.fr/'), 'too_many_redirects')
    assertEquals(called.length, 6)
  })
  const endless = () => new Response(new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(1_000_000).fill(97)) }), { headers: { 'content-type': 'text/html' } })
  await withNetwork({ web: endless }, async () => {
    assertEquals((await fetchPage('https://boutique.fr/')).body.length < 6_000_000, true)
  })
  await withNetwork({ web: () => new Response('binaire', { headers: { 'content-type': 'video/mp4' } }) }, async () => {
    assertEquals((await fetchPage('https://boutique.fr/')).body, '')
  })
})

Deno.test('sans compte, rien n’est lu', async () => {
  await withNetwork({}, async (called) => {
    assertEquals((await ask({ url: 'https://boutique.fr/' }, {})).status, 401)
    assertEquals(called, [])
  })
  await withNetwork({ use: () => Response.json({ message: 'permission denied' }, { status: 403 }) }, async (called) => {
    assertEquals((await ask({ url: 'https://boutique.fr/' })).status, 401)
    assertEquals(called, [])
  })
})

Deno.test('limite du jour atteinte : le nom est deviné, la page n’est pas lue', async () => {
  await withNetwork({ use: () => Response.json(false) }, async (called) => {
    const { data } = await ask({ url: 'https://boutique.fr/velo-bleu-enfant.html' })
    assertEquals([data.found, data.reason, data.title], [false, 'too_many', 'Velo bleu enfant'])
    assertEquals(called, [])
  })
})

Deno.test('demandes mal formées', async () => {
  await withNetwork({}, async () => {
    for (const body of ['pas du json', 'null', '[]', {}, { url: 12 }, { url: 'pas une adresse' }, { url: `https://a.fr/${'x'.repeat(2100)}` }]) {
      assertEquals((await ask(body)).status, 400, JSON.stringify(body).slice(0, 40))
    }
    assertEquals((await handle(new Request('https://f.test'))).status, 405)
    assertEquals((await handle(new Request('https://f.test', { method: 'OPTIONS' }))).status, 200)
  })
})

Deno.test('lecture réussie, page absente, page bloquée', async () => {
  await withNetwork({}, async () => {
    const { status, data } = await ask({ url: 'https://boutique.fr/velo' })
    assertEquals([status, data.found, data.title, data.price], [200, true, 'Vélo bleu', 120])
  })
  await withNetwork({ web: () => html('', { status: 404 }) }, async () => assertEquals((await ask({ url: 'https://boutique.fr/velo' })).data.reason, 'not_found'))
  await withNetwork({ web: () => html('', { status: 403 }) }, async () => assertEquals((await ask({ url: 'https://boutique.fr/velo' })).data.reason, 'blocked'))
  await withNetwork({ web: () => { throw new Error('panne') } }, async () => assertEquals((await ask({ url: 'https://boutique.fr/velo' })).data.reason, 'unreachable'))
})

Deno.test('une page piégée ne peut renvoyer que des images https', async () => {
  const web = () => html(`${PRODUCT}<meta property="og:image" content="javascript:alert(1)"><meta property="og:image" content="data:text/html,x"><meta property="og:image" content="http://boutique.fr/a.jpg">`)
  await withNetwork({ web }, async () => assertEquals((await ask({ url: 'https://boutique.fr/velo' })).data.images, ['https://boutique.fr/a.jpg']))
})
