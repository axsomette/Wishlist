import { extractProduct, looksBlocked, titleFromUrl } from './extract.ts'
import { isPrivateIp } from './fetch-page.ts'
import { parseCurrency, parsePrice } from './price.ts'

function eq(actual: unknown, expected: unknown, label = '') {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)]
  if (a !== b) throw new Error(`${label} attendu ${b}, reçu ${a}`)
}

Deno.test('prix français et anglais', () => {
  const cases: [unknown, number | null][] = [
    ['1 299,90 €', 1299.9], ['1\u202f299,90\u00a0€', 1299.9], ['$1,299.90', 1299.9], ['129.9', 129.9], [49, 49],
    ['1.299,00 €', 1299], ['1,299', 1299], ['129€90', 129.9], ['1\u202f14999€', 1149.99], ['1 149 €', 1149], ['29 €', 29], ['0', null], ['gratuit', null], [null, null],
    ['1.299.000', 1299000], ['Prix : 12,5 €', 12.5],
  ]
  for (const [input, expected] of cases) eq(parsePrice(input), expected, String(input))
  eq(parseCurrency('49,90 €'), 'EUR')
  eq(parseCurrency('usd'), 'USD')
  eq(parseCurrency('CA$ 20'), 'CAD')
})

Deno.test('JSON-LD avec @graph, image objet et prix barré dans la page', () => {
  const p = extractProduct(`<html><head><title>Casque X | Boutique</title><meta property="og:site_name" content="Boutique">
    <script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Product"],"name":"Casque X &amp; étui | Boutique",
    "image":[{"@type":"ImageObject","url":"/img/a.jpg"},"http://cdn.fr/b.jpg"],
    "offers":{"@type":"Offer","price":"79.99","priceCurrency":"EUR"}}]}</script></head>
    <body><del>999 €</del><h1>Casque X</h1><span class="price-old">99,99 €</span><del>120 €</del></body></html>`, 'https://www.boutique.fr/p/casque')
  eq(p, {
    title: 'Casque X & étui', images: ['https://www.boutique.fr/img/a.jpg', 'https://cdn.fr/b.jpg'],
    price: 79.99, original_price: 99.99, currency: 'EUR', site: 'Boutique',
  })
})

Deno.test('JSON-LD avec priceSpecification et retours à la ligne bruts', () => {
  const p = extractProduct(`<script type="application/ld+json">{"@type":"Product","name":"Lampe
    ronde","offers":[{"@type":"Offer","priceSpecification":[{"priceType":"https://schema.org/ListPrice","price":60,"priceCurrency":"EUR"},
    {"price":45,"priceCurrency":"EUR"}]}]}</script>`, 'https://x.fr/')
  eq([p.price, p.original_price, p.currency], [45, 60, 'EUR'])
})

Deno.test('balises Open Graph seules', () => {
  const p = extractProduct(`<meta property="og:title" content="Vase"><meta property="og:image" content="https://i.fr/v.png">
    <meta property="product:price:amount" content="40,00"><meta property="product:sale_price:amount" content="30,00">
    <meta property="product:price:currency" content="EUR">`, 'https://x.fr/vase')
  eq([p.title, p.images, p.price, p.original_price, p.currency], ['Vase', ['https://i.fr/v.png'], 30, 40, 'EUR'])
})

Deno.test('microdonnées', () => {
  const p = extractProduct(`<div itemscope><h1 itemprop="name">Bol <b>bleu</b></h1><img itemprop="image" src="bol.jpg">
    <span itemprop="price" content="12.50">12,50</span><meta itemprop="priceCurrency" content="EUR"></div>`, 'https://x.fr/c/bol')
  eq([p.title, p.images, p.price, p.currency], ['Bol bleu', ['https://x.fr/c/bol.jpg'], 12.5, 'EUR'])
})

Deno.test('Amazon', () => {
  const p = extractProduct(`<title>Amazon.fr</title><span id="productTitle">  Livre de cuisine </span>
    <img id="landingImage" data-old-hires="https://m.media-amazon.com/a.jpg" data-a-dynamic-image='{"https://m.media-amazon.com/a_petit.jpg":[1,1]}'>
    <script>var d = {'colorImages': {'initial': [{"hiRes":"https://m.media-amazon.com/a.jpg"},{"hiRes":"https://m.media-amazon.com/b.jpg"}]}}</script>
    <div class="carousel"><span class="a-price"><span class="a-offscreen">5,00€</span></span></div>
    <div id="corePriceDisplay_desktop_feature_div"><span class="a-price"><span class="a-offscreen">19,99€</span></span>
    <span class="basisPrice">Prix conseillé <span class="a-price"><span class="a-offscreen">29,99€</span></span></span></div>`, 'https://www.amazon.fr/dp/B0')
  eq([p.title, p.images, p.price, p.original_price, p.currency], ['Livre de cuisine', ['https://m.media-amazon.com/a.jpg', 'https://m.media-amazon.com/b.jpg'], 19.99, 29.99, 'EUR'])
})

Deno.test('Amazon sans offre : le prix des autres articles est ignoré', () => {
  const p = extractProduct(`<span id="productTitle">Console</span><div id="corePrice_desktop"></div>
    <div id="usedBuySection"><span id="apex-pricetopay-accessibility-label">5,71 €</span></div>
    <div class="carousel"><span class="a-price"><span class="a-offscreen">30,82€</span></span></div>`, 'https://www.amazon.fr/dp/B0')
  eq([p.title, p.price], ['Console', null])
})

Deno.test('Amazon : prix porté par le texte d’accessibilité', () => {
  const p = extractProduct(`<span id="productTitle">Lampe</span><div id="corePriceDisplay_desktop_feature_div">
    <span id="apex-pricetopay-accessibility-label">24,90 € avec 17 pour cent d’économies</span><span class="a-offscreen"> </span>
    <span class="basisPrice"><span class="a-offscreen">Prix conseillé : 29,99 €</span></span></div>`, 'https://www.amazon.fr/dp/B0')
  eq([p.price, p.original_price], [24.9, 29.99])
})

Deno.test('pas de promo inventée', () => {
  const p = extractProduct(`<meta property="og:price:amount" content="20"><h1>A</h1><del>15 €</del><del>900 €</del>`, 'https://x.fr/')
  eq([p.price, p.original_price], [20, null])
})

Deno.test('page anti-robot et nom deviné', () => {
  eq(looksBlocked('<title>Just a moment...</title>'), true)
  eq(looksBlocked('<title>Robe en lin</title>'), false)
  eq(looksBlocked('<script src="/challenge.js"></script>'), true)
  eq(titleFromUrl('https://www.fnac.com/Casque-audio-Sony-WH/a1234/w-4'), 'Casque audio Sony WH')
  eq(titleFromUrl('https://www.fnac.com/a1192194/J-K-Rowling-Harry-Potter'), 'J K Rowling Harry Potter')
  eq(titleFromUrl('https://x.fr/fr-fr/dp/B0ABC'), null)
})

Deno.test('adresses privées refusées', () => {
  for (const ip of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '172.20.0.1', '192.168.1.1', '::1', 'fd00::1', '::ffff:10.0.0.1']) eq(isPrivateIp(ip), true, ip)
  for (const ip of ['93.184.216.34', '2606:2800:220:1::1']) eq(isPrivateIp(ip), false, ip)
})
