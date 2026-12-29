import { html, useState } from '../vendor/preact.js'
import { createList, myLists } from './api.js'
import { isEnded } from './format.js'
import { isApple } from './install.js'
import { ItemForm } from './item-form.js'
import { ListForm } from './list-form.js'
import { productFromPage } from './product.js'
import { bookmarklet } from './reader.js'
import { Failure, Loading, toast, useLoad, useTitle, Wrap } from './ui.js'

// Le produit en route survit à une connexion, mais pas à la fermeture de l'onglet.
const KEY = 'emballe:ajout'
let waiting = null
try { waiting = JSON.parse(sessionStorage.getItem(KEY)) } catch { /* stockage refusé */ }
export const pending = () => waiting
function keep(product) {
  waiting = product
  try {
    if (product) sessionStorage.setItem(KEY, JSON.stringify(product))
    else sessionStorage.removeItem(KEY)
  } catch { /* stockage refusé : la mémoire suffit */ }
}

/** Range le produit apporté par le favori et nettoie l'adresse, pour qu'un rechargement ne le ramène pas. */
export function receive(payload) {
  keep(productFromPage(payload))
  history.replaceState(null, '', '#/ajout')
}

/** Arrivée depuis une boutique : on choisit la liste, puis on valide le cadeau déjà rempli. */
export function Incoming({ firstName }) {
  const [product] = useState(pending)
  const { data: lists, error, reload } = useLoad(myLists, [])
  const [chosen, setChosen] = useState(null)
  const [creating, setCreating] = useState(false)
  useTitle('Ajouter un cadeau')
  if (!product) return html`<div class="page-message"><h1>Rien à ajouter</h1><p>Ouvrez la fiche d’un produit dans une boutique, puis touchez votre favori Emballé.</p><a class="button" href="#/favori">Voir comment faire</a></div>`
  if (!lists) return error ? html`<${Failure} message=${error} retry=${reload} />` : html`<${Loading} />`

  const openLists = lists.filter((l) => !isEnded(l))
  const target = chosen ?? (openLists.length === 1 ? openLists[0].id : null)
  const leave = (id) => { keep(null); location.hash = `/liste/${id}` }

  return html`
    <section class="incoming">
      <h1>${openLists.length ? 'Dans quelle liste ?' : 'Il vous faut une liste'}</h1>
      <p>${product.title || 'Votre cadeau'}</p>
      <ul>${openLists.map((l) => html`
        <li key=${l.id}><button class="pick-list" onClick=${() => setChosen(l.id)}><span class="pick-paper"><${Wrap} paper=${l.paper} mode="still" /></span><strong>${l.title}</strong></button></li>`)}</ul>
      <button class=${`button ${openLists.length ? 'button-quiet' : ''}`} onClick=${() => setCreating(true)}>${openLists.length ? 'Nouvelle liste' : 'Créer une liste'}</button>
      ${creating && html`<${ListForm} firstName=${firstName} onClose=${() => setCreating(false)}
        onSave=${async (values) => { const list = await createList(values); setCreating(false); setChosen(list.id) }} />`}
      ${target && !creating && html`<${ItemForm} product=${product} listId=${target} onClose=${() => leave(target)} onSaved=${(message) => { toast(message); leave(target) }} />`}
    </section>`
}

/** Installation du favori, une seule fois. */
export function Favourite() {
  useTitle('Le favori Emballé')
  const code = bookmarklet(`${location.origin}${location.pathname}`)
  const touch = isApple() || matchMedia('(pointer: coarse)').matches
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      toast('Favori copié.')
    } catch {
      toast('La copie a été refusée par le navigateur. Réessayez.')
    }
  }
  const copyStep = html`<li><strong>Copiez le favori.</strong> <button class="button" onClick=${copy}>${copied ? 'Favori copié' : 'Copier le favori'}</button></li>`
  return html`
    <section class="favourite">
      <h1>Ajoutez depuis n’importe quelle boutique</h1>
      <p>Certaines boutiques, comme la Fnac, refusent que l’on lise leurs pages à distance. Le favori Emballé lit la fiche déjà ouverte dans votre navigateur : nom, photo, prix et promo arrivent dans votre liste.</p>
      <h2>À faire une seule fois</h2>
      ${touch
        ? isApple()
          ? html`<ol class="install-steps">
              ${copyStep}
              <li>Dans <strong>Safari</strong>, sur cette page, touchez <strong>Partager</strong>, puis <strong>Ajouter aux favoris</strong>. Nommez-le <strong>Emballé</strong> et enregistrez.</li>
              <li>Ouvrez vos signets, appuyez longtemps sur <strong>Emballé</strong> et choisissez <strong>Modifier</strong>.</li>
              <li>Effacez l’adresse, <strong>collez</strong> à la place, puis validez.</li>
            </ol>`
          : html`<ol class="install-steps">
              ${copyStep}
              <li>Dans <strong>Chrome</strong>, ouvrez le menu et touchez <strong>l’étoile</strong> pour ajouter cette page aux favoris.</li>
              <li>Touchez <strong>Modifier</strong> : nommez-le <strong>Emballé</strong>, effacez l’adresse et <strong>collez</strong> à la place.</li>
            </ol>`
        : html`<p>Glissez ce bouton dans la barre de favoris de votre navigateur :</p>
            <p><a class="button button-large" href=${code} onClick=${(e) => { e.preventDefault(); toast('Glissez ce bouton dans votre barre de favoris.') }}>Ajouter à Emballé</a></p>
            <p class="field-hint">Barre invisible ? Affichez-la avec Ctrl + Maj + B, ou Cmd + Maj + B sur Mac.</p>`}
      <h2>Ensuite, pour chaque cadeau</h2>
      <ol class="install-steps">
        <li>Ouvrez la fiche du produit dans votre navigateur, pas dans l’appli de la boutique.</li>
        <li>${touch
          ? isApple()
            ? html`Touchez la barre d’adresse : vos favoris s’affichent. Touchez <strong>Emballé</strong>.`
            : html`Touchez la barre d’adresse, écrivez <strong>Emballé</strong> et choisissez le favori.`
          : html`Cliquez sur <strong>Ajouter à Emballé</strong> dans votre barre de favoris.`}</li>
        <li>Vérifiez, puis ajoutez à votre liste.</li>
      </ol>
      <p class="field-hint">Le favori ne lit que la page où vous le touchez, au moment où vous le touchez.</p>
      <a class="button button-quiet" href="#/listes">Mes listes</a>
    </section>`
}
