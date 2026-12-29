import { extractProduct, looksBlocked, type Product, titleFromUrl } from './extract.ts'
import { fetchPage } from './fetch-page.ts'
import { parsePrice } from './price.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-region',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS })

/** verify_jwt laisse aussi passer la clé publique : on exige un vrai compte connecté. */
async function isSignedIn(req: Request): Promise<boolean> {
  const authorization = req.headers.get('authorization')
  const apikey = req.headers.get('apikey')
  if (!authorization || !apikey) return false
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, { headers: { authorization, apikey } })
  await res.body?.cancel()
  return res.ok
}

/** Les boutiques Shopify publient chaque produit en JSON, prix barré compris. */
async function readShopify(url: string, currency: string | null): Promise<Partial<Product> | null> {
  const u = new URL(url)
  const handle = u.pathname.match(/\/products\/([^/]+)/)?.[1]
  if (!handle) return null
  try {
    const { status, body } = await fetchPage(`${u.origin}/products/${handle}.js`)
    if (status !== 200) return null
    const p = JSON.parse(body)
    const variant = p.variants?.find((v: { id: number }) => String(v.id) === u.searchParams.get('variant')) ?? p
    const price = parsePrice(variant.price / 100)
    const compare = parsePrice((variant.compare_at_price ?? 0) / 100)
    return {
      title: p.title,
      price,
      original_price: price !== null && compare !== null && compare > price ? compare : null,
      currency,
      images: (p.images ?? []).slice(0, 6).map((src: string) => new URL(src, u).href.replace(/^http:/, 'https:')),
    }
  } catch {
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (!(await isSignedIn(req))) return json({ error: 'unauthorized' }, 401)

  const { url } = await req.json().catch(() => ({}))
  if (typeof url !== 'string' || url.length > 2048 || !URL.canParse(url)) return json({ error: 'invalid_url' }, 400)

  // Même en cas d'échec, on renvoie le nom deviné : le formulaire reste utile.
  const failed = (reason: string) =>
    json({ found: false, reason, url, title: titleFromUrl(url), images: [], price: null, original_price: null, currency: null })

  try {
    const page = await fetchPage(url)
    if (page.status === 404 || page.status === 410) return failed('not_found')
    if (page.status >= 400 || looksBlocked(page.body)) return failed('blocked')
    const product = extractProduct(page.body, page.url)
    // Un produit supprimé renvoie souvent vers un rayon ou l'accueil : adresse plus courte et pas de prix.
    const segments = (u: string) => new URL(u).pathname.split('/').filter(Boolean).length
    if (product.price === null && segments(page.url) < segments(url)) return failed('not_found')
    if (/cdn\.shopify\.com|Shopify\.shop/.test(page.body)) {
      const shopify = await readShopify(page.url, product.currency)
      if (shopify) Object.assign(product, shopify)
    }
    if (!product.title && !product.images.length && product.price === null) return failed('empty')
    return json({ found: true, url, ...product, title: product.title ?? titleFromUrl(url) })
  } catch (e) {
    const reason = e instanceof Error && e.message === 'forbidden' ? 'forbidden' : 'unreachable'
    console.warn('product-preview', reason, e instanceof Error ? e.message : e)
    return failed(reason)
  }
})
