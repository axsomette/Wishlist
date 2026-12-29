// Le favori « Emballé » : il s'exécute sur la fiche ouverte dans le navigateur de la personne, puis revient ici.
// Il reste chez elle pour toujours : il ne fait donc que ramasser, et c'est product.js, sur le site, qui choisit.

/** Copiée telle quelle dans le favori : elle ne doit rien utiliser d'extérieur. */
function collect(home) {
  if (location.href.startsWith(home)) return alert('Ouvrez d’abord la fiche d’un produit dans une boutique, puis touchez ce favori.')
  const clean = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max)
  const d = document
  const meta = {}
  for (const e of d.querySelectorAll('meta[content],[itemprop]')) {
    const key = (e.getAttribute('property') || e.getAttribute('name') || e.getAttribute('itemprop') || '').toLowerCase()
    if (!/^(og:(title|site_name|image|image:secure_url|price:.+|sale_price:.+)|product:.*price.*|twitter:(title|image)|name|image|price|pricecurrency)$/.test(key)) continue
    if (key === 'name' && e.closest('[itemprop=brand],[itemprop=review],[itemprop=author]')) continue
    const value = clean(e.content || e.getAttribute('content') || e.src || e.href || e.textContent, 1500)
    if (value && (meta[key] = meta[key] || []).length < 6) meta[key].push(value)
  }
  const ld = []
  for (const e of d.querySelectorAll('script[type*="ld+json"]')) {
    try {
      const text = JSON.stringify(JSON.parse(e.textContent.replace(/[\r\n\t]+/g, ' ')), (k, v) => (/^(description|review|reviews|aggregateRating|itemListElement|articleBody)$/.test(k) ? undefined : v))
      if (/"Product/.test(text) && text.length < 25000) ld.push(text)
    } catch (_) { /* bloc illisible : les autres suffisent */ }
  }
  const h1 = [...d.querySelectorAll('h1')].find((e) => e.textContent.trim() && e.getClientRects().length)
  const top = h1 ? h1.getBoundingClientRect().top : -scrollY
  const isPrice = (s) => s.length < 25 && /^(?:(?:€|£|\$|CHF|EUR)\s*\d[\d\s.,'’]*|\d[\d\s.,'’]*(?:€|£|\$|CHF|EUR)(?:\s*\d{2})?)(?:\s*TTC)?\*?$/i.test(s)
  const seen = new Set()
  const prices = []
  const texts = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT)
  while (texts.nextNode() && prices.length < 60) {
    if (!/€|£|\$|CHF|EUR/i.test(texts.currentNode.data)) continue
    let e = texts.currentNode.parentElement
    let found = null
    // Un prix est souvent coupé en morceaux : 59 + €99. On remonte tant que l'ensemble se lit comme un prix.
    for (let i = 0; e && i < 4; i++, e = e.parentElement) if (isPrice(clean(e.textContent, 99))) found = e
    if (!found || seen.has(found)) continue
    seen.add(found)
    const box = found.getBoundingClientRect()
    if (!box.width || !box.height) continue
    let old = false
    for (let p = found, i = 0; p && i < 4; i++, p = p.parentElement) old = old || /line-through/.test(getComputedStyle(p).textDecorationLine) || /^(DEL|S|STRIKE)$/.test(p.tagName)
    const parts = [found, ...found.querySelectorAll('*')]
    old = old || parts.some((p) => /line-through/.test(getComputedStyle(p).textDecorationLine))
    prices.push([clean(found.textContent, 30), Math.round(Math.max(...parts.map((p) => parseFloat(getComputedStyle(p).fontSize)))), Math.round(box.top - top), old ? 1 : 0])
  }
  const images = [...d.images]
    .map((e) => [e.currentSrc || e.src, e.getBoundingClientRect(), e.naturalWidth])
    .filter(([src, box, width]) => /^https?:/.test(src) && src.length < 1500 && width >= 100 && box.width >= 120 && Math.abs(box.top - top) < 1500)
    .sort((a, b) => b[1].width * b[1].height - a[1].width * a[1].height)
    .slice(0, 6).map((x) => x[0])
  const page = { url: location.href.slice(0, 2000), title: clean(d.title, 300), h1: clean(h1 && h1.textContent, 300), meta, ld: ld.slice(0, 3), prices, images }
  location.href = `${home}#/ajout/${encodeURIComponent(JSON.stringify(page))}`
}

export const bookmarklet = (home) => `javascript:${encodeURIComponent(`(${collect})(${JSON.stringify(home)})`)}`
