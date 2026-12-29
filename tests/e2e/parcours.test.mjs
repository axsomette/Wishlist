// Le parcours complet, comme de vraies personnes : une créatrice, deux invités, sur ordinateur et sur téléphone.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { addProduct, chromium, confirmAdd, createList, devices, endNow, inDays, invitation, open, PASSWORD, serve, signUp, sql } from './outils.mjs'

let site, browser
before(async () => {
  site = await serve()
  browser = await chromium.launch()
})
after(async () => {
  await browser.close()
  site.close()
})
const card = (page, name) => page.locator('.card', { hasText: name })
const toast = (page, text) => page.locator('.toast', { hasText: text }).waitFor()

for (const [label, options] of [['ordinateur', {}], ['iPhone', devices['iPhone 14']], ['Android', devices['Pixel 7']]]) {
  test(`de la création à la découverte, sur ${label}`, async () => {
    const owner = await open(browser, site.url, options)
    await owner.getByRole('link', { name: 'Créer ma liste' }).click()
    await owner.getByRole('heading', { name: 'Créez votre compte' }).waitFor()
    await signUp(owner, site.url)
    await createList(owner, 'Mes 30 ans', inDays(10))

    await addProduct(owner, 'Regarde ! https://boutique.fr/casque')
    assert.equal(await owner.getByLabel('Prix', { exact: true }).inputValue(), '89,90')
    assert.equal(await owner.getByLabel('Prix avant promo').inputValue(), '129')
    await owner.getByLabel('Précisions').fill('En rouge')
    await confirmAdd(owner)
    assert.match((await card(owner, 'Casque').innerText()).replace(/\s/g, ' '), /89,90 €.*129 €.*−30 %.*En rouge/)
    assert.equal(await card(owner, 'Casque').locator('a').getAttribute('href'), 'https://boutique.fr/casque')

    await addProduct(owner, 'https://boutique.fr/theiere')
    await confirmAdd(owner)
    await owner.getByRole('button', { name: 'Ajouter sans lien' }).click()
    await owner.getByLabel('Nom', { exact: true }).fill('Une surprise')
    await owner.getByLabel('Prix', { exact: true }).fill('beaucoup')
    await owner.getByRole('button', { name: 'Ajouter à la liste' }).click()
    await owner.getByText('Un prix doit être un nombre').waitFor()
    await owner.getByLabel('Prix', { exact: true }).fill('')
    await confirmAdd(owner)
    await addProduct(owner, 'https://boutique-fermee.fr/lampe')
    await owner.getByText('refuse que l’on lise sa fiche').waitFor()
    await confirmAdd(owner)

    await card(owner, 'Une surprise').getByRole('button', { name: 'Modifier' }).click()
    await owner.getByLabel('Nom', { exact: true }).fill('Un week-end')
    await owner.getByRole('button', { name: 'Enregistrer' }).click()
    await card(owner, 'Un week-end').waitFor()
    const link = await invitation(owner)

    const [paul, zoe] = [await open(browser, link, options), await open(browser, link, options)]
    await card(paul, 'Casque').getByRole('button', { name: 'Je le prends' }).click()
    await toast(paul, 'C’est noté')
    await card(paul, 'Casque').getByText('Vous l’offrez').waitFor()

    await card(zoe, 'Casque').getByRole('button', { name: 'Je le prends' }).click()
    await toast(zoe, 'Quelqu’un vient de le prendre')
    await card(zoe, 'Casque').getByText('Déjà pris').waitFor()
    assert.equal(await card(zoe, 'Casque').getByRole('button').count(), 0)
    await zoe.getByLabel('Masquer ceux déjà pris').check()
    assert.equal(await card(zoe, 'Casque').count(), 0)

    await card(zoe, 'Théière').getByRole('button', { name: 'Je le prends' }).click()
    await card(zoe, 'Théière').getByRole('button', { name: 'Finalement, non' }).click()
    await toast(zoe, 'de nouveau disponible')

    await paul.reload()
    await card(paul, 'Casque').getByText('Vous l’offrez').waitFor()

    // La créatrice : rien sur sa page, rien en ouvrant le lien, et une alerte si elle est déconnectée.
    await owner.reload()
    await card(owner, 'Casque').waitFor()
    assert.equal(await owner.locator('.card .wrap').count(), 0)
    await owner.goto(link)
    await owner.getByText('C’est votre liste').waitFor()
    assert.equal(await owner.locator('.card .wrap').count(), 0)
    await owner.getByRole('button', { name: 'Se déconnecter' }).click()
    await owner.getByRole('heading', { name: 'Est-ce votre liste ?' }).waitFor()

    await owner.goto(`${site.url}#/connexion`)
    await owner.getByLabel('E-mail').fill(sql(`select u.email from auth.users u join wishlists w on w.owner_id = u.id where w.share_token = '${link.split('/').pop()}'`))
    await owner.getByLabel('Mot de passe').fill('mauvais-mot-de-passe')
    await owner.getByRole('button', { name: 'Se connecter' }).click()
    await owner.getByText('E-mail ou mot de passe incorrect').waitFor()
    await owner.getByLabel('Mot de passe').fill(PASSWORD)
    await owner.getByRole('button', { name: 'Se connecter' }).click()

    await owner.locator('.box').waitFor()
    endNow(link)
    await owner.reload()
    await owner.locator('.box').click()
    await owner.getByRole('button', { name: 'Voir ce qui reste' }).click()
    await owner.getByText('Il reste 3 cadeaux').waitFor()
    await owner.getByText('1 cadeau pris').waitFor()
    await zoe.reload()
    await zoe.getByText('Cette liste est terminée').waitFor()

    await owner.getByRole('button', { name: 'Nouvelle liste avec ce qui reste' }).click()
    await owner.getByLabel('Nom de la liste').fill('Noël')
    await owner.getByRole('button', { name: 'Créer la liste' }).click()
    await owner.getByRole('heading', { name: 'Noël' }).waitFor()
    assert.equal(await owner.locator('.card').count(), 3)
    await owner.getByRole('button', { name: 'Réglages' }).click()
    await owner.getByRole('button', { name: 'Supprimer cette liste' }).click()
    await owner.getByRole('button', { name: 'Supprimer la liste' }).click()
    await toast(owner, 'Liste supprimée')
    await owner.waitForFunction(() => document.querySelectorAll('.box').length === 1)

    for (const page of [owner, paul, zoe]) assert.deepEqual(page.problems, [])
  })
}

test('accueil : la même liste vue des deux côtés', async () => {
  const page = await open(browser, site.url, devices['iPhone 14'])
  await page.getByRole('button', { name: 'Je le prends' }).first().click()
  assert.equal(await page.locator('.demo .wrap').count(), 2)
  await page.getByText('Vous voyez').click()
  await page.getByText('Rien n’a bougé').waitFor()
  assert.equal(await page.locator('.demo .wrap').count(), 0)
  await page.getByText('Vos proches voient').click()
  assert.equal(await page.locator('.demo .wrap').count(), 2)
})

test('formulaires : mot de passe affichable, saisie protégée, titre de page', async () => {
  const page = await open(browser, `${site.url}#/connexion`)
  const password = page.getByLabel('Mot de passe')
  await password.fill('surprise')
  await page.getByRole('button', { name: 'Afficher le mot de passe' }).click()
  assert.equal(await password.getAttribute('type'), 'text')
  await page.getByRole('button', { name: 'Masquer le mot de passe' }).click()
  assert.equal(await password.getAttribute('type'), 'password')

  await signUp(page, site.url)
  await createList(page, 'Noël')
  assert.equal(await page.title(), 'Noël · Emballé')
  await page.getByRole('button', { name: 'Réglages' }).click()
  await page.getByLabel('Nom de la liste').fill('Noël en famille')
  await page.mouse.click(5, 5)
  await page.waitForTimeout(400)
  assert.equal(await page.locator('dialog').count(), 1, 'un appui à côté garde la saisie')
  await page.keyboard.press('Escape')
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Réglages' }).click()
  await page.getByLabel('Nom de la liste').waitFor()
  await page.mouse.click(5, 5)
  await page.locator('dialog').waitFor({ state: 'detached' })
  assert.deepEqual(page.problems, [])
})

test('supprimer une liste depuis « Mes listes »', async () => {
  const page = await open(browser, site.url, devices['iPhone 14'])
  await signUp(page, site.url)
  await createList(page, 'Noël')
  const link = await invitation(page)
  await page.goto(`${site.url}#/listes`)
  await page.getByRole('button', { name: 'Nouvelle liste' }).click()
  await page.getByLabel('Nom de la liste').fill('Anniversaire')
  await page.getByRole('button', { name: 'Créer la liste' }).click()
  await page.getByRole('heading', { name: 'Anniversaire' }).waitFor()
  await page.goto(`${site.url}#/listes`)

  // Renoncer ne supprime rien.
  await page.getByRole('button', { name: 'Supprimer « Noël »' }).click()
  await page.getByText('« Noël », ses cadeaux').waitFor()
  await page.getByRole('button', { name: 'Fermer' }).click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  assert.equal(await page.locator('.box').count(), 2)

  await page.getByRole('button', { name: 'Supprimer « Noël »' }).click()
  await page.getByRole('button', { name: 'Supprimer la liste' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.box').length === 1)
  await page.getByText('Anniversaire').waitFor()

  // La dernière : on revient à l'accueil des listes, et l'ancien lien ne mène plus à rien.
  await page.getByRole('button', { name: 'Supprimer « Anniversaire »' }).click()
  await page.getByRole('button', { name: 'Supprimer la liste' }).click()
  await page.getByText('Votre première liste').waitFor()
  assert.equal(await page.locator('dialog').count(), 0)
  const guest = await open(browser, link)
  await guest.getByText('Liste introuvable').waitFor()
  assert.deepEqual([...page.problems, ...guest.problems], [])
})

// Des boutiques qui refusent les robots : seule la page affichée à l'écran est lisible.
const SHOPS = {
  // Façon Fnac : données structurées, prix coupé en morceaux, scripts étrangers interdits.
  'casque.html': `<title>Casque audio | Grande Boutique</title><meta property="og:site_name" content="Grande Boutique">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Casque audio Nuage","image":"https://img.test/casque.svg","review":[{"reviewBody":"bien"}],"offers":{"@type":"Offer","price":"59.99","priceCurrency":"EUR"}}</script>
    <h1>Casque audio Nuage</h1><div><del>79<sup>€99</sup></del> <span style="font-size:32px">59<sup>€99</sup></span></div><p>Livraison 2,99 €</p>`,
  // Aucune donnée : tout se lit à l'œil.
  'theiere.html': `<title>Boutique</title><h1>Théière &amp; tasses</h1><img src="https://img.test/theiere.svg" width="400" height="400">
    <span style="text-decoration:line-through">45,00 €</span><b style="font-size:30px">34,00 €</b><div style="margin-top:2500px"><b style="font-size:50px">9 €</b></div>`,
}
async function useFavourite(page, base, shop) {
  await page.route('https://boutique.test/*', (route) => route.fulfill({
    contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': "script-src 'none'" },
    body: `<!doctype html><html><head></head><body>${SHOPS[new URL(route.request().url()).pathname.slice(1)]}</body></html>`,
  }))
  await page.goto(`${base}#/favori`)
  const code = await page.locator('.guide a[href^="javascript:"]').getAttribute('href')
  await page.goto(`https://boutique.test/${shop}`)
  // Comme un vrai favori, l'évaluation directe passe outre la politique de scripts de la boutique.
  await page.evaluate(`void ${decodeURIComponent(code.replace('javascript:', ''))}`).catch(() => {})
  await page.waitForURL(/#\/ajout$/)
}

test('favori : une boutique qui bloque se remplit quand même', async () => {
  const page = await open(browser, site.url)
  await signUp(page, site.url)
  await createList(page, 'Noël')
  await useFavourite(page, site.url, 'casque.html')
  await page.getByLabel('Nom').waitFor()
  const values = () => Promise.all([page.getByLabel('Nom'), page.getByLabel('Prix', { exact: true }), page.getByLabel('Prix avant promo'), page.getByLabel('Lien du produit'), page.getByLabel('Adresse de la photo')].map((f) => f.inputValue()))
  assert.deepEqual(await values(), ['Casque audio Nuage', '59,99', '79,99', 'https://boutique.test/casque.html', 'https://img.test/casque.svg'])
  await page.getByRole('button', { name: 'Ajouter à la liste' }).click()
  await card(page, 'Casque audio Nuage').getByText('−25').waitFor()

  // Deux listes : on choisit.
  await page.goto(`${site.url}#/listes`)
  await createList(page, 'Anniversaire')
  await useFavourite(page, site.url, 'theiere.html')
  await page.getByRole('button', { name: 'Anniversaire' }).click()
  assert.deepEqual(await values(), ['Théière & tasses', '34', '45', 'https://boutique.test/theiere.html', 'https://img.test/theiere.svg'])
  await page.getByRole('button', { name: 'Ajouter à la liste' }).click()
  await page.getByRole('heading', { name: 'Anniversaire' }).waitFor()
  await card(page, 'Théière').waitFor()
  await page.goto(`${site.url}#/ajout`)
  await page.getByText('Rien à ajouter').waitFor()
  assert.deepEqual(page.problems, [])
})

test('boutique bloquée : le mode d’emploi s’affiche pour le bon appareil', async () => {
  for (const [options, label, step] of [[devices['iPhone 14'], 'iPhone', 'Ajouter aux favoris'], [devices['Pixel 7'], 'Android', 'l’étoile'], [{}, 'Ordinateur', 'barre de favoris']]) {
    const page = await open(browser, site.url, options)
    await signUp(page, site.url)
    await createList(page, 'Noël')
    await addProduct(page, 'https://www.bloquee.fr/lampe')
    const guide = page.locator('.guide')
    assert.ok(await guide.getByLabel(label).isChecked(), label)
    assert.match(await guide.innerText(), new RegExp(step))
    assert.equal(await guide.getByRole('link', { name: 'Ouvrir la fiche' }).getAttribute('href'), 'https://www.bloquee.fr/lampe')
    await guide.getByText('Android').click()
    assert.match(await guide.innerText(), /Chrome/)
    // La saisie à la main reste possible.
    await page.getByLabel('Nom').fill('Lampe')
    await confirmAdd(page)
    // Favori déjà utilisé : l'installation se replie.
    await page.evaluate(() => localStorage.setItem('emballe:favori', '1'))
    await addProduct(page, 'https://www.bloquee.fr/lampe')
    assert.equal(await page.locator('.guide details').evaluate((d) => d.open), false)
    assert.deepEqual(page.problems, [])
  }
})

test('favori sans compte : le cadeau attend l’inscription', async () => {
  const page = await open(browser, site.url)
  await useFavourite(page, site.url, 'casque.html')
  await page.getByText('Votre cadeau vous attend').waitFor()
  await page.getByRole('link', { name: 'Créer un compte' }).click()
  await page.getByLabel('Prénom').fill('Léa')
  await page.getByLabel('E-mail').fill(`e2e-${crypto.randomUUID()}@example.com`)
  await page.getByLabel('Mot de passe').fill(PASSWORD)
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await page.getByRole('button', { name: 'Créer une liste' }).click()
  await page.getByLabel('Nom de la liste').fill('Mes 30 ans')
  await page.getByRole('button', { name: 'Créer la liste' }).click()
  await page.getByRole('button', { name: 'Ajouter à la liste' }).click()
  await page.getByRole('heading', { name: 'Mes 30 ans' }).waitFor()
  await card(page, 'Casque audio Nuage').waitFor()
  assert.deepEqual(page.problems, [])
})

test('textes piégés : affichés tels quels, jamais exécutés', async () => {
  const page = await open(browser, site.url)
  await signUp(page, site.url)
  const trap = '<img src=x onerror="window.pirate=1"><script>window.pirate=1</script>'
  await createList(page, trap.slice(0, 80))
  await page.getByRole('button', { name: 'Ajouter sans lien' }).click()
  await page.getByLabel('Nom', { exact: true }).fill(trap)
  await page.getByLabel('Précisions').fill(trap)
  await page.getByLabel('Lien du produit').fill('javascript:window.pirate=1')
  await page.getByRole('button', { name: 'Ajouter à la liste' }).click()
  await page.getByText('n’est pas une adresse valide').waitFor()
  await page.getByLabel('Lien du produit').fill('')
  await confirmAdd(page)
  const guest = await open(browser, await invitation(page))
  await guest.getByText('<script>').first().waitFor()
  for (const p of [page, guest]) assert.equal(await p.evaluate(() => window.pirate), undefined)
  assert.equal(await guest.locator('.card img').count(), 0)
})

test('la politique de sécurité bloque un code injecté', async () => {
  const page = await open(browser, site.url)
  const result = await page.evaluate(async () => {
    const script = document.createElement('script')
    script.textContent = 'window.pirate = 1'
    document.body.append(script)
    const image = document.createElement('div')
    image.innerHTML = '<img src="data:x" onerror="window.pirate = 2">'
    document.body.append(image)
    await new Promise((r) => setTimeout(r, 200))
    const sent = await fetch('https://pirate.test/').then(() => 'envoyé', (e) => e.name)
    return { pirate: window.pirate, sent }
  })
  assert.equal(result.pirate, undefined)
  assert.ok(page.problems.some((p) => /pirate\.test/.test(p) && /Content Security Policy/.test(p)), page.problems.join('\n'))
})

test('un autre compte ne voit pas la liste, une adresse fantaisiste non plus', async () => {
  const owner = await open(browser, site.url)
  await signUp(owner, site.url)
  await createList(owner, 'Privée')
  const id = owner.url().split('/').pop()
  const other = await open(browser, site.url)
  await signUp(other, site.url)
  for (const path of [id, 'n-importe-quoi', "' or 1=1"]) {
    await other.goto(`${site.url}#/liste/${path}`)
    await other.getByRole('heading', { name: 'Liste introuvable' }).waitFor()
    await other.goto(`${site.url}#/listes`)
    await other.getByRole('heading', { name: 'Votre première liste' }).waitFor()
  }
})

describe('installation', () => {
  test('Android : le bouton lance l’installation', async () => {
    const page = await open(browser, site.url, devices['Pixel 7'])
    assert.equal(await page.getByRole('button', { name: 'Installer l’appli' }).count(), 0)
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt', { cancelable: true })
      event.prompt = () => (window.asked = true)
      event.userChoice = Promise.resolve({ outcome: 'accepted' })
      dispatchEvent(event)
    })
    await page.getByRole('button', { name: 'Installer l’appli' }).click()
    assert.equal(await page.evaluate(() => window.asked), true)
    await page.getByRole('button', { name: 'Installer l’appli' }).waitFor({ state: 'detached' })
  })
  test('iPhone : le bouton explique la marche à suivre', async () => {
    const page = await open(browser, site.url, devices['iPhone 14'])
    await page.getByRole('button', { name: 'Installer l’appli' }).click()
    await page.getByText('Sur l’écran d’accueil').waitFor()
  })
  test('Chrome juge le site installable, et il s’ouvre hors ligne', async () => {
    const page = await open(browser, site.url, { serviceWorkers: 'allow' })
    const devtools = await page.context().newCDPSession(page)
    const { errors } = await devtools.send('Page.getAppManifest')
    assert.deepEqual(errors, [])
    const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors')
    assert.deepEqual(installabilityErrors.filter((e) => e.errorId !== 'in-incognito'), [])
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.getByRole('link', { name: 'Créer ma liste' }).waitFor()
    await page.context().setOffline(true)
    await page.reload()
    await page.getByRole('link', { name: 'Créer ma liste' }).waitFor()
    assert.deepEqual(page.problems, [])
  })
})
