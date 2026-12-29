import { html, useEffect, useRef, useState } from '../vendor/preact.js'
import { copyRemaining, deleteList, getList, knownList, removeItem, revealList, updateList } from './api.js'
import { Card } from './card.js'
import { findUrl, isEnded, plural } from './format.js'
import { ItemForm } from './item-form.js'
import { ListForm } from './list-form.js'
import { Cover, Dialog, Failure, Form, Ghosts, toast, useLoad, useTitle, Wrap } from './ui.js'

const shareUrl = (list) => `${location.origin}${location.pathname}#/cadeaux/${list.share_token}`

function Share({ list, onClose }) {
  const url = shareUrl(list)
  const input = useRef()
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      toast('Lien copié.')
    } catch {
      input.current.select()
      toast('Copiez le lien sélectionné.')
    }
  }
  return html`
    <${Dialog} title="Partager la liste" onClose=${onClose}>
      <p>Envoyez ce lien aux personnes qui veulent vous offrir quelque chose. Elles n’ont pas besoin de compte.</p>
      <div class="share-row"><input ref=${input} readonly value=${url} aria-label="Lien d’invitation" onFocus=${(e) => e.target.select()} />
        <button class="button" onClick=${copy}>Copier le lien</button></div>
      ${navigator.share && html`<button class="button button-quiet" onClick=${() => navigator.share({ title: list.title, url }).catch(() => {})}>Envoyer avec une appli</button>`}
      <p class="field-hint">Ne l’ouvrez pas vous-même sans être connecté : vous verriez ce qui est pris.</p>
    <//>`
}

function AddBar({ onAdd }) {
  const [text, setText] = useState('')
  const [error, setError] = useState(false)
  function submit(e) {
    e.preventDefault()
    const url = findUrl(text)
    setError(!url)
    if (!url) return
    setText('')
    onAdd(url)
  }
  return html`
    <form class="add-bar" onSubmit=${submit} novalidate>
      <label for="add-url">Collez le lien d’un produit</label>
      <div class="add-row">
        <input id="add-url" inputmode="url" autocomplete="off" placeholder="https://…" value=${text} aria-invalid=${error} aria-describedby="add-error"
          onInput=${(e) => { setText(e.target.value); setError(false) }} />
        <button class="button">Ajouter</button>
      </div>
      <p id="add-error" class="form-error" role="alert" hidden=${!error}>Ce n’est pas un lien. Copiez l’adresse de la page du produit.</p>
      <button type="button" class="link-button" onClick=${() => onAdd(null)}>Ajouter sans lien</button>
    </form>`
}

const EmptyBox = () => html`
  <svg class="empty-box" viewBox="0 0 160 120" aria-hidden="true">
    <path class="box-lid" d="M92 20 150 6l5 18-58 15z" /><path class="box-side" d="M22 56h100v56H22z" /><path class="box-lid" d="M14 42h116v18H14z" /><path class="box-ribbon" d="M66 42h14v70H66z" />
  </svg>`

/** Liste terminée et ouverte : ce qui reste d'un côté, ce qui a été offert de l'autre. */
function Results({ list, taken, fresh }) {
  const [copying, setCopying] = useState(false)
  const isTaken = (i) => taken.includes(i.id)
  const left = list.items.filter((i) => !i.removed_at && !isTaken(i))
  const given = list.items.filter(isTaken)
  return html`
    <section class="results">
      <div class="page-head">
        <h2>${left.length ? `Il reste ${plural(left.length, 'cadeau', 'cadeaux')}` : 'Tout a été pris !'}</h2>
        ${left.length > 0 && html`<button class="button" onClick=${() => setCopying(true)}>Nouvelle liste avec ce qui reste</button>`}
      </div>
      <ul class="cards">${left.map((i) => html`<${Card} key=${i.id} item=${i} overlay=${fresh && html`<${Wrap} paper=${list.paper} mode="opening" />`} />`)}</ul>
      ${given.length > 0 && html`<h2>${plural(given.length, 'cadeau pris', 'cadeaux pris')}</h2>
        <ul class="cards">${given.map((i) => html`<${Card} key=${i.id} item=${i} muted overlay=${html`<${Wrap} paper=${list.paper} mode="still" label="Pris" />`} />`)}</ul>`}
      ${copying && html`<${Dialog} title="Nouvelle liste avec ce qui reste" onClose=${() => setCopying(false)}>
        <${Form} submit="Créer la liste" busy="Création…" onSubmit=${async ({ title }) => { location.hash = `/liste/${await copyRemaining(list.id, title.trim())}` }}>
          <label class="field"><span class="field-label">Nom de la liste</span><input name="title" required maxlength="80" defaultValue=${list.title} /></label>
        <//><//>`}
    </section>`
}

export function Editor({ id }) {
  const { data: list, error, reload } = useLoad(() => getList(id), [id])
  const [dialog, setDialog] = useState(null)
  const [results, setResults] = useState(null)
  const [opening, setOpening] = useState(false)
  const close = () => setDialog(null)

  // Une liste déjà ouverte montre directement ses résultats.
  useEffect(() => {
    if (list?.revealed_at && !results) revealList(id).then((taken) => setResults({ taken, fresh: false }), (e) => toast(e.message))
  }, [list?.revealed_at])

  useTitle(list?.title)

  if (list === undefined) {
    if (error) return html`<${Failure} message=${error} retry=${reload} />`
    return html`<article>${knownList(id) && html`<${Cover} list=${knownList(id)} />`}<${Ghosts} /></article>`
  }
  if (list === null) return html`<div class="page-message"><h1>Liste introuvable</h1><p>Elle a été supprimée ou appartient à un autre compte.</p><a class="button" href="#/listes">Voir mes listes</a></div>`

  const ended = isEnded(list)
  const items = list.items.filter((i) => !i.removed_at)
  const saved = (message) => { close(); toast(message); reload() }

  async function open() {
    setOpening(true)
    try {
      setResults({ taken: await revealList(id), fresh: true })
      reload()
    } catch (e) {
      toast(e.message)
    }
    setOpening(false)
  }

  return html`
    <article>
      <${Cover} list=${list}>
        <div class="list-tools">
          ${!ended && html`<button class="button" onClick=${() => setDialog({ type: 'share' })}>Partager le lien</button>`}
          <button class="button button-quiet" onClick=${() => setDialog({ type: 'settings' })}>Réglages</button>
        </div>
      <//>

      ${ended && !results && !list.revealed_at && html`
        <section class="opening-panel">
          <h2>La liste est terminée</h2>
          <p>Découvrez ce qui reste quand vous voulez. Une fois ouverte, elle ne pourra plus être prolongée.</p>
          <button class="button button-large" disabled=${opening} onClick=${open}>${opening ? 'Ouverture…' : 'Voir ce qui reste'}</button>
        </section>`}

      ${results
        ? html`<${Results} list=${list} taken=${results.taken} fresh=${results.fresh} />`
        : html`
          ${!ended && html`<${AddBar} onAdd=${(url) => setDialog({ type: 'item', url })} />`}
          ${items.length === 0
            ? !ended && html`<div class="page-message blank"><${EmptyBox} /><p>Votre liste est vide. Collez un premier lien juste au-dessus.</p></div>`
            : html`
              ${!ended && html`<p class="secret-note">Vous ne verrez pas ici ce qui est pris. ${list.ends_at
                ? 'Vous pourrez ouvrir la liste une fois la date passée.'
                : html`Pour découvrir un jour ce qui reste, <button class="link-button" onClick=${() => setDialog({ type: 'settings' })}>ajoutez une date de fin</button>.`}</p>`}
              <ul class="cards">
                ${items.map((item) => html`
                  <${Card} key=${item.id} item=${item}>
                    ${!ended && html`
                      <button class="button button-quiet" onClick=${() => setDialog({ type: 'item', item })}>Modifier</button>
                      <button class="icon-button" aria-label="Retirer" title="Retirer" onClick=${() => setDialog({ type: 'remove', item })}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 3h4M6 7l1 14h10l1-14M10 11v6m4-6v6" /></svg></button>`}
                  <//>`)}
              </ul>`}`}

      <footer class="list-foot"><button class="link-button" onClick=${() => setDialog({ type: 'delete' })}>Supprimer cette liste</button></footer>

      ${dialog?.type === 'share' && html`<${Share} list=${list} onClose=${close} />`}
      ${dialog?.type === 'item' && html`<${ItemForm} item=${dialog.item} url=${dialog.url} listId=${id} onClose=${close} onSaved=${saved} />`}
      ${dialog?.type === 'settings' && html`<${ListForm} list=${list} onClose=${close}
        onSave=${async (values) => { await updateList(id, values); saved('Réglages enregistrés.') }} />`}
      ${dialog?.type === 'remove' && html`<${Dialog} title="Retirer ce cadeau ?" onClose=${close}>
        <p>« ${dialog.item.title} » disparaîtra de la liste. Si quelqu’un l’avait déjà pris, cette personne continuera à le voir.</p>
        <${Form} danger submit="Retirer" busy="Un instant…" onSubmit=${async () => { await removeItem(dialog.item.id); saved('Cadeau retiré.') }} /><//>`}
      ${dialog?.type === 'delete' && html`<${Dialog} title="Supprimer cette liste ?" onClose=${close}>
        <p>Les cadeaux et les réservations seront effacés pour tout le monde. Le lien partagé ne marchera plus.</p>
        <${Form} danger submit="Supprimer la liste" busy="Suppression…" onSubmit=${async () => { await deleteList(id); toast('Liste supprimée.'); location.hash = '/listes' }} /><//>`}
    </article>`
}
