// Chaque écran et chaque formulaire, sur plusieurs tailles de téléphone : rien ne dépasse, tout se touche au doigt.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { addProduct, chromium, confirmAdd, createList, endNow, inDays, invitation, open, serve, signUp } from './outils.mjs'

const SIZES = [[320, 568], [360, 740], [390, 844], [430, 932], [844, 390]]
const SHOTS = process.env.CAPTURES
let site, browser
before(async () => {
  site = await serve()
  browser = await chromium.launch()
  if (SHOTS) await mkdir(SHOTS, { recursive: true })
})
after(async () => {
  await browser.close()
  site.close()
})

/** Cherche tout ce qui déborde, tout ce qui est trop petit pour un doigt, et les champs qui font zoomer l'iPhone. */
function audit() {
  const found = []
  const name = (e) => `${e.tagName.toLowerCase()}.${e.className?.baseVal ?? e.className} « ${(e.textContent || e.name || e.placeholder || '').trim().slice(0, 30)} »`
  const root = document.querySelector('dialog[open]') ?? document.body
  if (document.documentElement.scrollWidth > innerWidth) found.push(`la page déborde : ${document.documentElement.scrollWidth} > ${innerWidth}`)
  if (root.scrollWidth > root.clientWidth) found.push(`le cadre déborde : ${root.scrollWidth} > ${root.clientWidth}`)
  const frame = root.getBoundingClientRect()
  for (const e of root.querySelectorAll('*')) {
    // Le défilé de la démo de l'accueil sort volontairement de l'écran ; les paquets sont coupés par leur cadre.
    if (e.closest('.demo .cards, .wrap, svg, .sr-only, [hidden], .toaster') || !e.checkVisibility({ opacityProperty: true })) continue
    const r = e.getBoundingClientRect()
    if (!r.width || !r.height) continue
    if (r.left < frame.left - 1 || r.right > frame.right + 1) found.push(`dépasse : ${name(e)} [${Math.round(r.left)}, ${Math.round(r.right)}]`)
    if (e.scrollWidth > e.clientWidth + 1 && e.matches('button, .button, label, h1, h2, h3, p, .box-label')) found.push(`texte trop large : ${name(e)}`)
    if (e.matches('button, .button, input:not([type=radio], [type=checkbox]), select, textarea, nav a') && r.height < 34) found.push(`trop petit : ${name(e)} ${Math.round(r.height)}px`)
    if (e.matches('input, select, textarea') && parseFloat(getComputedStyle(e).fontSize) < 16) found.push(`fait zoomer l'iPhone : ${name(e)}`)
  }
  return found
}

async function check(page, label) {
  const failures = []
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(60)
    failures.push(...(await page.evaluate(audit)).map((f) => `${label} ${width}px : ${f}`))
    if (SHOTS && (width === 390 || width === 320)) await page.screenshot({ path: `${SHOTS}/${label}-${width}.png`, fullPage: !(await page.locator('dialog[open]').count()) })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  assert.deepEqual(failures, [])
}

test('écrans sur téléphone', async (t) => {
  const page = await open(browser, site.url, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const close = () => page.getByRole('button', { name: 'Fermer' }).click()

  await t.test('accueil', () => check(page, 'accueil'))
  await page.goto(`${site.url}#/inscription`)
  await t.test('inscription', () => check(page, 'inscription'))
  await page.goto(`${site.url}#/connexion`)
  await t.test('connexion', () => check(page, 'connexion'))
  await signUp(page, site.url, 'Marie-Bénédicte Anne-Charlotte')
  await t.test('première liste', () => check(page, 'premiere-liste'))

  await page.getByRole('button', { name: 'Créer une liste' }).click()
  await t.test('formulaire de liste', () => check(page, 'formulaire-liste'))
  await close()
  await createList(page, 'Anniversaire de mariage extraordinairement-interminable', inDays(12))
  await t.test('liste vide', () => check(page, 'liste-vide'))
  await addProduct(page, 'https://www.boutique.fr/casque-p1.html')
  await t.test('formulaire de cadeau', () => check(page, 'formulaire-cadeau'))
  await confirmAdd(page)
  for (const p of ['theiere', 'livre', 'lampe']) {
    await addProduct(page, `https://www.une-boutique-au-nom-vraiment-tres-long.fr/${p}`)
    if (p === 'lampe') await t.test('boutique bloquée', () => check(page, 'boutique-bloquee'))
    await confirmAdd(page)
  }
  await t.test('liste remplie', () => check(page, 'liste-remplie'))
  await page.getByRole('button', { name: 'Modifier' }).first().click()
  await t.test('modifier un cadeau', () => check(page, 'modifier-cadeau'))
  await close()
  await page.getByRole('button', { name: 'Retirer' }).first().click()
  await t.test('retirer un cadeau', () => check(page, 'retirer-cadeau'))
  await close()
  await page.getByRole('button', { name: 'Réglages' }).click()
  await t.test('réglages', () => check(page, 'reglages'))
  await close()
  await page.getByRole('button', { name: 'Partager le lien' }).click()
  await t.test('partage', () => check(page, 'partage'))
  await close()
  const link = await invitation(page)
  await page.goto(`${site.url}#/listes`)
  await page.locator('.box').waitFor()
  await t.test('mes listes', () => check(page, 'mes-listes'))
  await page.goto(`${site.url}#/favori`)
  await page.getByRole('button', { name: 'Copier le favori' }).or(page.getByRole('link', { name: 'Ajouter à Emballé' })).waitFor()
  await t.test('favori', () => check(page, 'favori'))
  await page.goto(`${site.url}#/listes`)
  await page.locator('.box').waitFor()
  await page.getByRole('button', { name: /^Supprimer «/ }).first().click()
  await t.test('suppression de liste', () => check(page, 'suppression-liste'))
  await page.getByRole('button', { name: 'Fermer' }).click()
  await page.locator('dialog').waitFor({ state: 'detached' })

  const guest = await open(browser, link, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await guest.getByRole('button', { name: 'Je le prends' }).first().click()
  await guest.getByText('Vous l’offrez').waitFor()
  await guest.waitForTimeout(1300)
  await t.test('vue invité', () => check(guest, 'invite'))

  endNow(link)
  await page.locator('.box').click()
  await page.reload()
  await page.getByText('La liste est terminée').waitFor()
  await t.test('liste terminée', () => check(page, 'terminee'))
  await page.getByRole('button', { name: 'Voir ce qui reste' }).click()
  await page.getByText('Il reste 3 cadeaux').waitFor()
  await page.waitForTimeout(1500)
  await t.test('résultats', () => check(page, 'resultats'))
  await page.goto(`${site.url}#/cadeaux/inconnu`)
  await page.getByText('Liste introuvable').waitFor()
  await t.test('lien inconnu', () => check(page, 'introuvable'))
  assert.deepEqual([...page.problems, ...guest.problems], [])
})
