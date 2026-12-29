// Choisit le nom, les photos, le prix et la promo dans ce que le favori a ramassé sur une fiche (reader.js).
// Ces données viennent d'une adresse web : n'importe qui peut en fabriquer. Tout est vérifié, et la personne valide.
import { siteName } from './format.js'

const valid = (n) => (Number.isFinite(n) && n > 0 && n < 1e7 ? Math.round(n * 100) / 100 : null)

/** Même lecture des prix que price.ts, côté serveur : les tests vérifient qu'elles ne divergent pas. */
export function parsePrice(value) {
  if (typeof value === 'number') return valid(value)
  if (typeof value !== 'string') return null
  const text = value.replace(/(\d)\s*€\s*(\d{2})(?!\d)/, '$1,$2').replace(/(\d[\s\u00a0\u202f]\d{3})(\d{2})(?!\d)/, '$1,$2')
  let n = text.match(/\d(?:[\d.,'’\s\u00a0\u202f]*\d)?/)?.[0].replace(/['’\s\u00a0\u202f]/g, '')
  if (!n) return null
  const [dot, comma] = [n.lastIndexOf('.'), n.lastIndexOf(',')]
  const decimal = Math.max(dot, comma)
  if (decimal >= 0) {
    const thousands = n.length - decimal - 1 === 3 && (dot < 0 || comma < 0)
    if (thousands || n.split(n[decimal]).length > 2) n = n.replace(/[.,]/g, '')
    else n = `${n.slice(0, decimal).replace(/[.,]/g, '')}.${n.slice(decimal + 1)}`
  }
  return valid(Number(n))
}

const SYMBOLS = [[/€|\bEUR\b/i, 'EUR'], [/£|\bGBP\b/i, 'GBP'], [/\bCHF\b/i, 'CHF'], [/\bCAD\b|CA\$|C\$/i, 'CAD'], [/\$|\bUSD\b/i, 'USD']]
export function parseCurrency(value) {
  if (typeof value !== 'string') return null
  const code = value.trim().toUpperCase()
  return /^[A-Z]{3}$/.test(code) ? code : (SYMBOLS.find(([re]) => re.test(value))?.[1] ?? null)
}

const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v])
const objects = (v) => list(v).filter((x) => x && typeof x === 'object')
const string = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)

function findProduct(node, depth = 0) {
  if (depth > 6) return null
  for (const o of objects(node)) {
    if (list(o['@type']).some((t) => /^(https?:\/\/schema\.org\/)?(Product|ProductGroup)$/.test(t))) return o
    const inner = findProduct(o['@graph'] ?? o.mainEntity ?? null, depth + 1)
    if (inner) return inner
  }
  return null
}

function readOffer(product) {
  const offers = [...objects(product?.offers), ...objects(product?.hasVariant).flatMap((v) => objects(v.offers))]
  for (const offer of offers) {
    const specs = objects(offer.priceSpecification)
    const isOld = (s) => /ListPrice|StrikethroughPrice|SRP|RegularPrice/i.test(String(s.priceType ?? ''))
    const current = specs.find((s) => !isOld(s) && parsePrice(s.price) !== null)
    const nested = objects(offer.offers)[0]
    const price = [offer.price, offer.lowPrice, current?.price, nested?.price].map(parsePrice).find((p) => p !== null)
    if (price) return { price, original: parsePrice(specs.find(isOld)?.price), currency: [offer, current, nested].map((o) => parseCurrency(o?.priceCurrency)).find(Boolean) ?? null }
  }
  return { price: null, original: null, currency: null }
}

function cleanTitle(title, site) {
  const text = title?.replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, '’').replace(/&quot;/g, '"').replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  const name = site.toLowerCase().replace(/^www\.|\.[a-z.]+$/g, '')
  const parts = text.split(/\s+[|–—-]\s+/)
  let kept = parts.length
  while (kept > 1 && parts[kept - 1].toLowerCase().includes(name)) kept--
  return (kept < parts.length ? parts.slice(0, kept).join(' - ') : text).slice(0, 200)
}

/** @returns le produit, ou null si l'adresse reçue ne contient rien d'utilisable. */
export function productFromPage(payload) {
  let page
  try {
    page = JSON.parse(decodeURIComponent(payload))
  } catch {
    return null
  }
  if (!page || typeof page !== 'object' || !/^https?:\/\//i.test(page.url) || !URL.canParse(page.url)) return null
  const url = new URL(page.url).href.slice(0, 2048)

  const metas = page.meta && typeof page.meta === 'object' ? page.meta : {}
  const meta = (...keys) => keys.map((k) => (Object.hasOwn(metas, k) ? string(list(metas[k])[0]) : null)).find(Boolean) ?? null
  const site = meta('og:site_name') ?? siteName(url)

  let ld = null
  for (const block of list(page.ld)) {
    try {
      ld ??= findProduct(JSON.parse(block))
    } catch { /* bloc coupé ou invalide */ }
  }
  const offer = readOffer(ld)

  // Ce que l'œil voit autour du titre : [texte, taille, distance au titre, barré ?]
  const seen = list(page.prices).filter((p) => Array.isArray(p) && p[2] > -400 && p[2] < 1600)
    .map(([text, size, distance, old]) => ({ text, value: parsePrice(text), size: Number(size) || 0, distance: Math.abs(distance), old: Boolean(old) }))
    .filter((p) => p.value !== null)
  const shown = seen.filter((p) => !p.old).sort((a, b) => b.size - a.size || a.distance - b.distance)[0]
  const crossed = seen.filter((p) => p.old).sort((a, b) => a.distance - b.distance).map((p) => p.value)

  const sale = parsePrice(meta('product:sale_price:amount', 'og:sale_price:amount'))
  const listed = parsePrice(meta('product:price:amount', 'og:price:amount'))
  let price = offer.price ?? sale ?? listed ?? parsePrice(meta('price')) ?? shown?.value ?? null
  // Certaines boutiques annoncent encore le prix d'avant promo : s'il est barré à l'écran, c'est l'autre le bon.
  if (price !== null && crossed.includes(price) && shown && shown.value < price && shown.value > price / 10) price = shown.value
  const candidates = [offer.original, parsePrice(meta('product:original_price:amount')), sale !== null ? listed : null, ...crossed]
  const original = price === null ? null : (candidates.find((c) => c !== null && c > price && c < price * 10) ?? null)

  const images = [
    ...[...list(ld?.image), ...objects(ld?.hasVariant).flatMap((v) => list(v.image))].map((i) => (typeof i === 'string' ? i : (i?.contentUrl ?? i?.url))),
    meta('og:image:secure_url', 'og:image'), meta('twitter:image'), meta('image'), ...list(page.images),
  ].flatMap((src) => {
    if (!string(src) || !URL.canParse(src, url)) return []
    const u = new URL(src, url)
    if (u.protocol === 'http:') u.protocol = 'https:'
    return u.protocol === 'https:' && u.href.length <= 2048 ? [u.href] : []
  })

  return {
    url,
    title: cleanTitle(string(ld?.name) ?? meta('og:title', 'twitter:title', 'name') ?? string(page.h1) ?? string(page.title), site),
    images: [...new Set(images)].slice(0, 6),
    price,
    original_price: original,
    currency: price === null ? null : (offer.currency ?? parseCurrency(meta('product:price:currency', 'og:price:currency', 'pricecurrency')) ?? parseCurrency(shown?.text)),
  }
}
