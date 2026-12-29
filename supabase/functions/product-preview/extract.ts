import { Parser } from 'htmlparser2'
import { parseCurrency, parsePrice } from './price.ts'

export interface Product {
  title: string | null
  images: string[]
  price: number | null
  original_price: number | null
  currency: string | null
  site: string | null
}

type Json = Record<string, unknown>

/** Ce qu'on retient de la page en un seul passage. */
interface Page {
  title: string
  h1: string
  meta: Map<string, string[]>
  itemprops: Map<string, string[]>
  jsonLd: string[]
  /** Prix barrés rencontrés après le titre principal. */
  crossedPrices: string[]
  amazon: { title: string; price: string; original: string; images: string[] }
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const OLD_PRICE_CLASS =
  /(?:old|was|strike|striked|barre|barred|crossed|compare|original|list|regular|initial|ancien|before)[-_]*(?:at[-_]*)?(?:price|prix)|(?:price|prix)[-_]*(?:old|was|strike|barre|barred|crossed|compare|original|list|initial|ancien|before)/i
const AMAZON_PRICE_ID = /^(corePrice|apex_|price_inside_buybox|kindle-price|price$)/
/** Au-delà de cette distance du titre, un prix barré appartient sans doute à un autre produit. */
const CROSSED_PRICE_RANGE = 60_000

function readPage(html: string): Page {
  const page: Page = {
    title: '', h1: '', meta: new Map(), itemprops: new Map(), jsonLd: [], crossedPrices: [],
    amazon: { title: '', price: '', original: '', images: [] },
  }
  const push = (map: Map<string, string[]>, key: string, value: string) => {
    if (!value.trim()) return
    map.set(key, [...(map.get(key) ?? []), value.trim()])
  }

  // Chaque capture accumule le texte d'un élément jusqu'à sa fermeture.
  type Capture = { depth: number; text: string; done: (text: string) => void }
  let captures: Capture[] = []
  let depth = 0
  let h1Position = -1
  // Zones Amazon : le bloc prix du produit, et l'ancien prix à l'intérieur. Ailleurs, ce sont d'autres articles.
  let priceDepth = -1
  let usedDepth = -1
  let basisDepth = -1

  const parser = new Parser({
    onopentag(name, attrs) {
      const isVoid = VOID.has(name)
      if (!isVoid) depth++
      const capture = (done: (text: string) => void) => captures.push({ depth, text: '', done })
      const cls = attrs.class ?? ''

      if (name === 'meta') {
        const key = (attrs.property ?? attrs.name ?? '').toLowerCase()
        if (key && attrs.content) push(page.meta, key, attrs.content)
      }
      if (attrs.itemprop) {
        const direct = attrs.content ?? (name === 'img' ? attrs.src : name === 'link' ? attrs.href : undefined)
        if (direct !== undefined) push(page.itemprops, attrs.itemprop, direct)
        else if (!isVoid) capture((t) => push(page.itemprops, attrs.itemprop, t))
      }
      if (name === 'img' && attrs.id === 'landingImage') {
        const src = attrs['data-old-hires'] || attrs['data-a-dynamic-image']?.match(/https:[^"]+/)?.[0]
        if (src) page.amazon.images.push(src)
      }
      if (isVoid) return

      if (name === 'title' && !page.title) capture((t) => (page.title ||= t))
      if (name === 'h1' && h1Position < 0) {
        h1Position = parser.startIndex
        capture((t) => (page.h1 = t))
      }
      if (name === 'script' && !attrs.src && !attrs.type?.includes('json')) {
        // Galerie Amazon : une adresse haute définition par photo.
        capture((t) => {
          if (t.includes('colorImages')) page.amazon.images.push(...[...t.matchAll(/"hiRes":"(https:[^"]+)"/g)].map((m) => m[1]))
        })
      }
      if (name === 'script' && /ld\+json/i.test(attrs.type ?? '')) capture((t) => page.jsonLd.push(t))
      if (attrs.id === 'productTitle') capture((t) => (page.amazon.title ||= t))
      // Une offre d'occasion n'est pas le prix du cadeau.
      if (usedDepth < 0 && /^(used|renewed)/i.test(attrs.id ?? '')) usedDepth = depth
      if (usedDepth < 0 && attrs.id === 'apex-pricetopay-accessibility-label') capture((t) => (page.amazon.price ||= t))
      if (priceDepth < 0 && usedDepth < 0 && AMAZON_PRICE_ID.test(attrs.id ?? '')) priceDepth = depth
      if (basisDepth < 0 && /\bbasisPrice\b/.test(cls)) basisDepth = depth
      if (priceDepth >= 0 && /\ba-offscreen\b/.test(cls)) {
        const inBasis = basisDepth >= 0
        capture((t) => {
          if (inBasis) page.amazon.original ||= t
          else page.amazon.price ||= t
        })
      }
      const crossed = name === 'del' || name === 's' || name === 'strike' || OLD_PRICE_CLASS.test(cls)
      if (crossed && h1Position >= 0 && parser.startIndex - h1Position < CROSSED_PRICE_RANGE) {
        capture((t) => t.trim().length < 60 && page.crossedPrices.push(t))
      }
    },
    ontext(text) {
      for (const c of captures) c.text += text
    },
    onclosetag(name) {
      if (VOID.has(name)) return
      const closing = captures.filter((c) => c.depth === depth)
      if (closing.length) {
        captures = captures.filter((c) => c.depth !== depth)
        for (const c of closing) c.done(c.text.replace(/\s+/g, ' ').trim())
      }
      if (basisDepth === depth) basisDepth = -1
      if (priceDepth === depth) priceDepth = -1
      if (usedDepth === depth) usedDepth = -1
      depth--
    },
  }, { decodeEntities: true, lowerCaseAttributeNames: true })
  parser.write(html)
  parser.end()
  return page
}

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v])
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const hasType = (o: Json, re: RegExp) => asArray(o['@type']).some((t) => typeof t === 'string' && re.test(t))

function findProduct(node: unknown, level = 0): Json | null {
  if (level > 6) return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findProduct(child, level + 1)
      if (found) return found
    }
    return null
  }
  if (!isObject(node)) return null
  if (hasType(node, /(^|\/)(Product|ProductGroup|IndividualProduct|ProductModel|Book)$/)) return node
  return findProduct(node['@graph'], level + 1) ?? findProduct(node.mainEntity, level + 1)
}

function parseJsonLd(blocks: string[]): Json | null {
  for (const block of blocks) {
    // Certains sites laissent des retours à la ligne bruts ou un habillage CDATA/commentaire.
    const cleaned = block.replace(/^\s*(?:<!--|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)|(?:-->|\/\/\s*\]\]>|\]\]>)\s*$/g, '').replace(/[\u0000-\u001f]+/g, ' ')
    try {
      const product = findProduct(JSON.parse(cleaned))
      if (product) return product
    } catch { /* bloc invalide : on essaie le suivant */ }
  }
  return null
}

function readImages(value: unknown): string[] {
  return asArray(value).flatMap((v) =>
    typeof v === 'string' ? [v] : isObject(v) ? [text(v.contentUrl) ?? text(v.url)].filter((x): x is string => !!x) : []
  )
}

function readOffer(product: Json): { price: number | null; original: number | null; currency: string | null } {
  let offers = asArray(product.offers).filter(isObject)
  if (!offers.length) {
    offers = asArray(product.hasVariant).filter(isObject).flatMap((v) => asArray(v.offers)).filter(isObject)
  }
  for (const offer of offers) {
    const specs = asArray(offer.priceSpecification).filter(isObject)
    const isOld = (s: Json) => /ListPrice|StrikethroughPrice|SRP|RegularPrice/i.test(String(s.priceType ?? ''))
    const old = specs.find(isOld)
    const current = specs.find((s) => !isOld(s) && parsePrice(s.price) !== null)
    const nested = asArray(offer.offers).filter(isObject)[0]
    const price = parsePrice(offer.price) ?? parsePrice(offer.lowPrice) ?? parsePrice(current?.price) ?? parsePrice(nested?.price)
    if (price !== null) {
      return {
        price,
        original: parsePrice(old?.price),
        currency: parseCurrency(offer.priceCurrency) ?? parseCurrency(current?.priceCurrency) ?? parseCurrency(nested?.priceCurrency),
      }
    }
  }
  return { price: null, original: null, currency: null }
}

/** Beaucoup de sites échappent le HTML jusque dans leur JSON : « Tom &amp; Lola ». */
function decodeHtml(value: string): string {
  let out = ''
  const parser = new Parser({ ontext: (t) => (out += t) }, { decodeEntities: true })
  parser.write(value)
  parser.end()
  return out
}

function cleanTitle(title: string | null, site: string | null): string | null {
  if (!title) return null
  let t = decodeHtml(title).replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim()
  if (site) {
    const parts = t.split(/\s+[|–—-]\s+/)
    const name = site.toLowerCase().replace(/^www\.|\.[a-z.]+$/g, '')
    while (parts.length > 1 && parts[parts.length - 1].toLowerCase().includes(name)) parts.pop()
    if (parts.length < t.split(/\s+[|–—-]\s+/).length) t = parts.join(' - ')
  }
  return t.slice(0, 200) || null
}

export function extractProduct(html: string, pageUrl: string): Product {
  const page = readPage(html)
  const host = new URL(pageUrl).hostname.replace(/^www\./, '')
  const meta = (...keys: string[]) => keys.map((k) => page.meta.get(k)?.[0]).find((v) => v) ?? null
  const prop = (key: string) => page.itemprops.get(key)?.[0] ?? null
  const site = meta('og:site_name') ?? host

  const ld = parseJsonLd(page.jsonLd)
  const offer = ld ? readOffer(ld) : { price: null, original: null, currency: null }
  const isAmazon = /(^|\.)amazon\.[a-z.]+$/.test(host)
  const amazon = isAmazon ? page.amazon : null

  const title =
    text(amazon?.title) ?? text(ld?.name) ?? meta('og:title', 'twitter:title') ?? prop('name') ?? text(page.h1) ?? text(page.title)

  const salePrice = parsePrice(meta('product:sale_price:amount', 'og:sale_price:amount'))
  const metaPrice = parsePrice(meta('product:price:amount', 'og:price:amount', 'twitter:data1'))
  const price = parsePrice(amazon?.price) ?? offer.price ?? salePrice ?? metaPrice ?? parsePrice(prop('price'))

  let original: number | null = null
  if (price !== null) {
    const candidates = [
      parsePrice(amazon?.original),
      offer.original,
      parsePrice(meta('product:original_price:amount', 'og:standard_price:amount', 'product:price:standard_amount')),
      salePrice !== null ? metaPrice : null,
      ...(isAmazon ? [] : page.crossedPrices.map(parsePrice)),
    ]
    // Un « ancien prix » plus de dix fois supérieur est presque toujours une erreur de lecture.
    original = candidates.find((c): c is number => c !== null && c > price && c < price * 10) ?? null
  }

  const images = [
    ...(amazon?.images ?? []),
    ...(ld ? readImages(ld.image) : []),
    ...(ld ? asArray(ld.hasVariant).filter(isObject).flatMap((v) => readImages(v.image)) : []),
    ...(page.meta.get('og:image:secure_url') ?? []),
    ...(page.meta.get('og:image') ?? []),
    ...(page.meta.get('twitter:image') ?? []),
    ...(page.itemprops.get('image') ?? []),
  ].flatMap((src) => {
    try {
      const u = new URL(src, pageUrl)
      // Le site est servi en https : une image http serait bloquée par le navigateur.
      if (u.protocol === 'http:') u.protocol = 'https:'
      return u.protocol === 'https:' && u.href.length <= 2048 ? [u.href] : []
    } catch {
      return []
    }
  })

  return {
    title: cleanTitle(title, site),
    images: [...new Set(images)].slice(0, 6),
    price,
    original_price: original,
    currency: price === null ? null : (parseCurrency(amazon?.price) ?? offer.currency ??
      parseCurrency(meta('product:price:currency', 'og:price:currency', 'product:sale_price:currency')) ??
      parseCurrency(prop('priceCurrency')) ?? null),
    site,
  }
}

/** Page anti-robot servie à la place de la fiche produit. */
export function looksBlocked(html: string): boolean {
  const title = html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? ''
  if (/captcha|access denied|just a moment|un instant|attention required|robot|pardon our interruption|are you human|accès refusé|request blocked/i.test(title)) return true
  if (!title && html.length < 1_000) return true
  return html.length < 20_000 && /captcha-delivery|validateCaptcha|cf-chl|px-captcha/i.test(html)
}

/** À défaut de mieux, devine un nom à partir de l'adresse : /casque-audio-sony-p123.html → « Casque audio sony » */
export function titleFromUrl(url: string): string | null {
  const words = new URL(url).pathname.split('/')
    .map((part) => {
      try { return decodeURIComponent(part) } catch { return part }
    })
    .map((part) => part.replace(/\.(html?|php|aspx?)$/i, '').split(/[-_+\s]+/).filter((w) => /^[\p{L}'’]+$|^\d{1,4}$/u.test(w)))
    .filter((w) => w.filter((x) => /\p{L}{3,}/u.test(x)).length >= 2)
    .sort((a, b) => b.length - a.length)[0]
  if (!words) return null
  const t = words.join(' ')
  return (t[0].toUpperCase() + t.slice(1)).slice(0, 200)
}
