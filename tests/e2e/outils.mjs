// Outils communs aux tests navigateur : sert docs/ en le branchant sur la base locale (`npx supabase start`).
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'

export const { chromium, devices } = createRequire(import.meta.url)('playwright')
export const API = process.env.API_URL ?? 'http://127.0.0.1:54321'
export const KEY = process.env.PUBLISHABLE_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'
const DB = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
export const PASSWORD = 'surprise-2026'

export const sql = (query) => execFileSync('psql', [DB, '-qAt', '-c', query]).toString().trim()

const ROOT = join(import.meta.dirname, '../../docs')
const TYPES = {
  '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
}

export async function serve() {
  const server = createServer(async (req, res) => {
    let path = req.url.split('?')[0].replace(/^\/Wishlist/, '')
    if (path.endsWith('/')) path += 'index.html'
    try {
      let body = await readFile(join(ROOT, path))
      if (path === '/config.js') body = `export const SUPABASE_URL = '${API}'\nexport const SUPABASE_KEY = '${KEY}'`
      // La politique de sécurité n'autorise que le vrai projet : on y met la base locale à la place.
      if (path === '/index.html') body = String(body).replace(/https:\/\/[a-z]+\.supabase\.co/g, API)
      res.setHeader('content-type', TYPES[extname(path)] ?? 'text/plain')
      res.end(body)
    } catch {
      res.statusCode = 404
      res.end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${server.address().port}/Wishlist/`, close: () => server.close() }
}

export const PRODUCTS = {
  theiere: { title: 'Théière en fonte émaillée 1,2 L', price: 34, original_price: 45 },
  casque: { title: 'Casque audio sans fil à réduction de bruit, autonomie 30 heures', price: 89.9, original_price: 129 },
  livre: { title: 'Le grand livre de la cuisine de saison', price: 27, original_price: null },
}

/** Ouvre un onglet isolé ; la lecture des boutiques y est simulée. */
export async function open(browser, base, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', ...options,
  })
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-region' }
  await context.route('**/functions/v1/product-preview**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers })
    const { url } = route.request().postDataJSON()
    const key = Object.keys(PRODUCTS).find((k) => url.includes(k))
    await route.fulfill({
      headers,
      json: key
        ? { found: true, url, ...PRODUCTS[key], currency: 'EUR', images: [`https://img.test/${key}.svg`, 'https://img.test/casque.svg'] }
        : { found: false, reason: 'blocked', title: 'Lampe de chevet', images: [], price: null, original_price: null, currency: null },
    })
  })
  await context.route('https://img.test/*', async (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: await readFile(join(ROOT, 'img', new URL(route.request().url()).pathname)) }))
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.problems = []
  page.on('pageerror', (e) => page.problems.push(e.message))
  page.on('console', (m) => /Content Security Policy|Refused to/.test(m.text()) && page.problems.push(m.text()))
  await page.goto(base)
  return page
}

export async function signUp(page, base, firstName = 'Léa') {
  const email = `e2e-${crypto.randomUUID()}@example.com`
  await page.goto(`${base}#/inscription`)
  await page.getByLabel('Prénom').fill(firstName)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Mot de passe').fill(PASSWORD)
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await page.getByRole('heading', { name: 'Votre première liste' }).waitFor()
  return email
}

export async function createList(page, title, endsOn) {
  await page.getByRole('button', { name: /^(Créer une|Nouvelle) liste$/ }).click()
  await page.getByLabel('Nom de la liste').fill(title)
  if (endsOn) await page.getByLabel('Date de fin').fill(endsOn)
  await page.getByRole('button', { name: 'Créer la liste' }).click()
  await page.getByText('Votre liste est vide').waitFor()
}

export async function addProduct(page, link) {
  await page.getByLabel('Collez le lien').fill(link)
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('dialog input')?.value && !document.querySelector('.reading'))
}
export async function confirmAdd(page) {
  await page.getByRole('button', { name: 'Ajouter à la liste' }).click()
  await page.locator('dialog').waitFor({ state: 'detached' })
}

export async function invitation(page) {
  await page.getByRole('button', { name: 'Partager le lien' }).click()
  const link = await page.getByLabel('Lien d’invitation').inputValue()
  await page.getByRole('button', { name: 'Fermer' }).click()
  return link
}

export const inDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)

/** Termine une liste sans attendre sa date. */
export const endNow = (link) =>
  sql(`alter table wishlists disable trigger user; update wishlists set ends_at = now() - interval '1 hour' where share_token = '${link.split('/').pop()}'; alter table wishlists enable trigger user`)
