// Ce que la page publiée doit toujours respecter.
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { SUPABASE_KEY, SUPABASE_URL } from '../../docs/config.js'

const docs = new URL('../../docs/', import.meta.url)
const text = (path) => readFile(new URL(path, docs), 'utf8')
const page = await text('index.html')
const csp = Object.fromEntries(page.match(/Content-Security-Policy" content="([^"]+)"/)[1].split(';').map((d) => {
  const [name, ...values] = d.trim().split(' ')
  return [name, values]
}))

test('politique de sécurité stricte', () => {
  assert.deepEqual(csp['default-src'], ["'none'"])
  assert.deepEqual(csp['script-src'], ["'self'"])
  assert.deepEqual(csp['connect-src'], ["'self'", SUPABASE_URL])
  assert.deepEqual([csp['base-uri'], csp['form-action']], [["'none'"], ["'none'"]])
  assert.doesNotMatch(JSON.stringify(csp), /unsafe|\*/)
})
test('aucun script dans la page, aucun fichier venu d’ailleurs', () => {
  assert.deepEqual([...page.matchAll(/<script(?![^>]*\bsrc=)/g)], [])
  assert.doesNotMatch(page, /(?:src|href)="(?:https?:)?\/\//)
  assert.doesNotMatch(page, /\son\w+=/)
})
test('le code n’insère jamais de HTML brut', async () => {
  for (const file of await readdir(new URL('js/', docs))) {
    assert.doesNotMatch(await text(`js/${file}`), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|dangerouslySet/, file)
  }
})
test('seule la clé publique est publiée', async () => {
  assert.match(SUPABASE_KEY, /^sb_publishable_/)
  for (const file of ['config.js', 'sw.js', ...(await readdir(new URL('js/', docs))).map((f) => `js/${f}`)]) {
    assert.doesNotMatch(await text(file), /sb_secret_|sbp_|service_role|eyJ[\w-]{20}/, file)
  }
})
test('appli installable : icônes présentes et à la bonne taille', async () => {
  const manifest = JSON.parse(await text('manifest.webmanifest'))
  assert.equal(manifest.display, 'standalone')
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'))
  const icons = [...manifest.icons, { src: 'img/icone-ios-180.png', sizes: '180x180' }]
  for (const { src, sizes } of icons) {
    const png = await readFile(new URL(src, docs))
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src)
  }
})
