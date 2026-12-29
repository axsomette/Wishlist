import { html, useState } from '../vendor/preact.js'
import { createList, myLists } from './api.js'
import { endLabel, isEnded, plural } from './format.js'
import { InstallButton } from './install.js'
import { DeleteList, ListForm } from './list-form.js'
import { Bin, Failure, Loading, useLoad, useTitle, Wrap } from './ui.js'

export function Lists({ firstName }) {
  const { data: lists, error, reload } = useLoad(myLists, [])
  const [creating, setCreating] = useState(false)
  const [chosen, setChosen] = useState(null)
  const [removing, setRemoving] = useState(null)
  useTitle('Mes listes')
  if (!lists) return error ? html`<${Failure} message=${error} retry=${reload} />` : html`<${Loading} />`

  // Hors des deux affichages ci-dessous : supprimer la dernière liste passe de l'un à l'autre.
  const removal = removing && html`<${DeleteList} list=${removing} onClose=${() => setRemoving(null)} onDeleted=${() => { setRemoving(null); reload() }} />`
  const form = creating && html`<${ListForm} firstName=${firstName} onClose=${() => setCreating(false)}
    onSave=${async (values) => { const list = await createList(values); location.hash = `/liste/${list.id}` }} />`

  if (!lists.length) {
    return html`
      <section class="empty">
        <h1>Votre première liste</h1>
        <p>Un anniversaire, Noël, une naissance : donnez-lui un nom, vous ajouterez les cadeaux ensuite.</p>
        <button class="button button-large" onClick=${() => setCreating(true)}>Créer une liste</button>
      </section><${InstallButton} />${form}${removal}`
  }

  return html`
    <section>
      <div class="page-head">
        <h1>Mes listes</h1>
        <button class="button" onClick=${() => setCreating(true)}>Nouvelle liste</button>
      </div>
      <ul class="boxes">
        ${lists.map((list) => html`
          <li key=${list.id}>
            <a class=${`box ${chosen === list.id ? 'box-chosen' : ''}`} href=${`#/liste/${list.id}`} onClick=${() => setChosen(list.id)}>
              <${Wrap} paper=${list.paper} mode="still" />
              <span class="box-label">
                <strong>${list.title}</strong>
                <span>${plural(list.items[0].count, 'cadeau', 'cadeaux')}</span>
                <span>${isEnded(list) && !list.revealed_at ? 'Terminée, à ouvrir' : endLabel(list.ends_at)}</span>
              </span>
            </a>
            <button class="icon-button" aria-label=${`Supprimer « ${list.title} »`} title="Supprimer" onClick=${() => setRemoving(list)}><${Bin} /></button>
          </li>`)}
      </ul>
    </section><${InstallButton} />${form}${removal}`
}
