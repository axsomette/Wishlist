import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

let data
let refuse = false
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k) => { if (refuse) throw new Error('refusé'); return data.get(k) ?? null },
    setItem: (k, v) => { if (refuse) throw new Error('refusé'); data.set(k, v) },
  },
})
const { ownedTokens, read, rememberOwned, visitorSecret, write } = await import('../../docs/js/store.js')
beforeEach(() => { data = new Map(); refuse = false })

test('secret d’invité : long, stable, différent pour chaque liste', () => {
  const a = visitorSecret('liste-a')
  assert.match(a, /^[0-9a-f]{48}$/)
  assert.equal(visitorSecret('liste-a'), a)
  assert.notEqual(visitorSecret('liste-b'), a)
})
test('mes listes : sans doublon, et résiste à un stockage abîmé', () => {
  rememberOwned(['a', 'b'])
  rememberOwned(['b', 'c'])
  assert.deepEqual(ownedTokens(), ['a', 'b', 'c'])
  for (const bad of ['{oups', 'null', '"texte"', '{}']) {
    data.set('emballe:mes-listes', bad)
    assert.deepEqual(ownedTokens(), [], bad)
  }
})
test('stockage refusé : la mémoire prend le relais', () => {
  refuse = true
  write('clé', 'valeur')
  assert.equal(read('clé'), 'valeur')
  assert.equal(visitorSecret('liste-c'), visitorSecret('liste-c'))
})
