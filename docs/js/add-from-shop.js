import { html, useState } from '../vendor/preact.js'
import { createList, myLists } from './api.js'
import { isEnded } from './format.js'
import { rememberFavourite } from './favourite.js'
import { ItemForm } from './item-form.js'
import { ListForm } from './list-form.js'
import { productFromPage } from './product.js'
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
  if (waiting) rememberFavourite()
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
