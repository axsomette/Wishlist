import assert from 'node:assert/strict'
import { test } from 'node:test'
import { amount, asText, discount, endLabel, endOfDay, findUrl, isEnded, money, plural, siteName, toDay } from '../../docs/js/format.js'

const plain = (s) => s.replace(/[\u00a0\u202f]/g, ' ')

test('prix saisis', () => {
  for (const [text, value] of [['', null], ['  ', null], ['29,90', 29.9], ['29.9', 29.9], ['1 299,90', 1299.9], ['0', 0], ['12', 12]]) assert.equal(amount(text), value, text)
  for (const text of ['abc', '-5', '1e9', '0x10', 'Infinity', '12€', '1,2,3', '999999999']) assert.throws(() => amount(text), /nombre/, text)
})
test('prix réaffichés dans le formulaire', () => {
  assert.deepEqual([null, undefined, 129, 89.9, 0].map(asText), ['', '', '129', '89,90', '0'])
})
test('prix affichés', () => {
  assert.equal(plain(money(34, 'EUR')), '34 €')
  assert.equal(plain(money(1299.9, 'EUR')), '1 299,90 €')
})
test('promo', () => {
  const off = (price, original_price) => discount({ price, original_price })
  assert.equal(off(59.99, 74.99), 20)
  for (const pair of [[10, null], [null, 10], [10, 10], [12, 10], [99.9, 100]]) assert.equal(off(...pair), null, String(pair))
})
test('lien retrouvé dans un texte, et rien d’autre que du http(s)', () => {
  assert.equal(findUrl('https://a.fr/x'), 'https://a.fr/x')
  assert.equal(findUrl('Regarde ça ! https://a.fr/x?b=1 trop beau'), 'https://a.fr/x?b=1')
  assert.equal(findUrl('www.fnac.com/a123'), 'https://www.fnac.com/a123')
  for (const bad of ['', 'bonjour', 'javascript:alert(1)', 'data:text/html,<script>', 'file:///etc/passwd', 'http://']) assert.equal(findUrl(bad), null, bad)
})
test('nom du site', () => {
  assert.equal(siteName('https://www.ikea.com/fr/'), 'ikea.com')
  assert.equal(siteName('n’importe quoi'), '')
})
test('dates', () => {
  assert.equal(toDay(new Date(endOfDay('2027-01-10'))), '2027-01-10')
  assert.equal(new Date(endOfDay('2027-01-10')).getHours(), 23)
  assert.equal(isEnded({ ends_at: null }), false)
  assert.equal(isEnded({ ends_at: '2020-01-01' }), true)
  assert.equal(isEnded({ ends_at: new Date(Date.now() + 1e6).toISOString() }), false)
})
test('phrase de fin', () => {
  const inDays = (n) => endOfDay(toDay(new Date(Date.now() + n * 864e5)))
  assert.equal(endLabel(null), 'Sans date de fin')
  assert.equal(endLabel(inDays(0)), 'Se termine ce soir')
  assert.equal(endLabel(inDays(1)), 'Se termine demain')
  assert.match(endLabel(inDays(5)), /, dans 5 jours$/)
  assert.doesNotMatch(endLabel(inDays(90)), /dans/)
  assert.match(endLabel('2020-03-04T12:00:00Z'), /^Terminée le 4 mars 2020$/)
})
test('pluriels', () => assert.deepEqual([0, 1, 2].map((n) => plural(n, 'cadeau', 'cadeaux')), ['0 cadeau', '1 cadeau', '2 cadeaux']))
