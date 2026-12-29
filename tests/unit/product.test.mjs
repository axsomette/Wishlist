// Le favori : ce qu'on retient d'une fiche, et ce qu'on refuse.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as server from '../../supabase/functions/product-preview/price.ts'
import { parseCurrency, parsePrice, productFromPage } from '../../docs/js/product.js'
import { bookmarklet } from '../../docs/js/reader.js'

const read = (page) => productFromPage(encodeURIComponent(JSON.stringify({ url: 'https://www.boutique.fr/p/1', title: '', h1: '', meta: {}, ld: [], prices: [], images: [], ...page })))

test('les prix se lisent comme sur le serveur', () => {
  for (const v of ['1 299,90 €', '1\u202f299,90\u00a0€', '$1,299.90', '129.9', 49, '1.299,00 €', '1,299', '129€90', '59€99', '1\u202f14999€', '1 149 €', '0', 'gratuit', null, '1.299.000', 'Prix : 12,5 €', -3]) {
    assert.equal(parsePrice(v), server.parsePrice(v), String(v))
  }
  for (const v of ['49,90 €', 'usd', 'CA$ 20', 'CHF 12', '£3', '', null]) assert.equal(parseCurrency(v), server.parseCurrency(v), String(v))
})

test('fiche avec données structurées et ancien prix barré à l’écran', () => {
  const p = read({
    title: 'Casque X | Boutique', h1: 'Casque X',
    ld: [JSON.stringify({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'Product', name: 'Casque X &amp; étui | Boutique', image: ['/a.jpg', { url: 'http://cdn.fr/b.jpg' }], offers: { price: '59.99', priceCurrency: 'EUR' } }] })],
    prices: [['59€99', 32, 200, 0], ['79€99', 16, 180, 1], ['999 €', 16, 3000, 1]],
  })
  assert.deepEqual(p, { url: 'https://www.boutique.fr/p/1', title: 'Casque X & étui', images: ['https://www.boutique.fr/a.jpg', 'https://cdn.fr/b.jpg'], price: 59.99, original_price: 79.99, currency: 'EUR' })
})

test('fiche sans aucune donnée : on lit ce qui est affiché', () => {
  const p = read({ h1: 'Vase bleu', prices: [['4,90 €', 13, 400, 0], ['30,00 €', 28, 120, 0], ['40,00 €', 18, 110, 1], ['12 €', 40, 5000, 0]], images: ['https://i.fr/vase.jpg'] })
  assert.deepEqual([p.title, p.price, p.original_price, p.currency, p.images], ['Vase bleu', 30, 40, 'EUR', ['https://i.fr/vase.jpg']])
})

test('la boutique annonce encore le prix d’avant promo', () => {
  const p = read({ meta: { 'og:title': ['Lampe'], 'og:price:amount': ['100'] }, prices: [['100 €', 14, 90, 1], ['70 €', 30, 90, 0]] })
  assert.deepEqual([p.price, p.original_price], [70, 100])
})

test('pas de promo ni de prix inventés', () => {
  assert.equal(read({ h1: 'A', prices: [['20 €', 30, 50, 0], ['15 €', 20, 50, 1], ['900 €', 20, 50, 1]] }).original_price, null)
  assert.deepEqual([read({ h1: 'A' }).price, read({ h1: 'A' }).currency], [null, null])
})

test('adresse fabriquée : rien de dangereux ne passe', () => {
  for (const bad of ['', '%', '{}', 'null', '[]', '"x"', encodeURIComponent('{"url":"javascript:alert(1)"}'), encodeURIComponent('{"url":5}')]) assert.equal(productFromPage(bad), null, bad)
  const p = read({ meta: 5, ld: [4, '{', 'null'], prices: ['x', [null, null, 0, 0], 7], images: ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 9, {}], h1: { a: 1 }, title: 'x'.repeat(900) })
  assert.deepEqual([p.images, p.price, p.title.length], [[], null, 200])
})

test('le favori tient dans un favori et n’appelle aucun serveur', () => {
  const code = bookmarklet('https://exemple.fr/Wishlist/')
  assert.match(code, /^javascript:[\w%.!~*'()-]+$/)
  assert.ok(code.length < 8000, `${code.length} caractères`)
  assert.doesNotMatch(decodeURIComponent(code), /fetch|XMLHttp|cookie|localStorage|sessionStorage|password|import/)
})
