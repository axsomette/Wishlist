import { html, useEffect, useState } from '../vendor/preact.js'
import { claimItem, getShared, releaseItem } from './api.js'
import { Card } from './card.js'
import { endLabel, plural } from './format.js'
import { ownedTokens } from './store.js'
import { Failure, Loading, toast, useLoad, Wrap } from './ui.js'

const REFRESH_MS = 15_000

/** Le créateur déconnecté ouvre son propre lien : on l'arrête avant qu'il ne voie quoi que ce soit. */
const Gate = ({ onPass }) => html`
  <section class="empty">
    <h1>Est-ce votre liste ?</h1>
    <p>Elle a été créée sur cet appareil. Si c’est la vôtre, la suite gâcherait la surprise.</p>
    <a class="button button-large" href="#/listes">Oui, revenir à mes listes</a>
    <button class="link-button" onClick=${onPass}>Non, je viens offrir un cadeau</button>
  </section>`

export function Guest({ token, signedIn }) {
  const [passed, setPassed] = useState(signedIn || !ownedTokens().includes(token))
  return passed ? html`<${SharedList} token=${token} />` : html`<${Gate} onPass=${() => setPassed(true)} />`
}

function SharedList({ token }) {
  const { data: list, error, reload, setData } = useLoad(() => getShared(token), [token])
  const [hideTaken, setHideTaken] = useState(false)
  const [busy, setBusy] = useState(null)
  // Seuls les cadeaux emballés pendant la visite s'animent, pas ceux qui l'étaient à l'arrivée.
  const [initial, setInitial] = useState(null)

  useEffect(() => {
    if (list && !initial) setInitial(new Set(list.items.filter((i) => i.taken).map((i) => i.id)))
  }, [list])

  // Les autres réservent en même temps : la liste se met à jour toute seule.
  useEffect(() => {
    const refresh = () => document.visibilityState === 'visible' && reload()
    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [token])

  if (list === undefined) return error ? html`<${Failure} message=${error} retry=${reload} />` : html`<${Loading} />`
  if (list === null) return html`<div class="page-message"><h1>Liste introuvable</h1><p>Vérifiez le lien reçu, ou demandez-en un nouveau.</p></div>`

  async function toggle(item) {
    setBusy(item.id)
    try {
      const result = await (item.mine ? releaseItem : claimItem)(token, item.id)
      if (result === 'claimed' || result === 'released') {
        const taken = result === 'claimed'
        setInitial((s) => { const next = new Set(s); next.delete(item.id); return next })
        setData({ ...list, items: list.items.map((i) => (i.id === item.id ? { ...i, taken, mine: taken } : i)) })
        toast(taken ? 'C’est noté. Personne ne saura que c’est vous.' : 'Le cadeau est de nouveau disponible.')
      } else {
        toast({ taken: 'Quelqu’un vient de le prendre.', ended: 'La liste est terminée.', not_found: 'Ce cadeau vient d’être retiré de la liste.' }[result])
      }
    } catch (e) {
      toast(e.message)
    }
    setBusy(null)
    reload()
  }

  const present = list.items.filter((i) => !i.removed)
  const free = present.filter((i) => !i.taken).length
  const shown = hideTaken ? list.items.filter((i) => !i.taken || i.mine) : list.items

  return html`
    <article>
      <header class="list-head">
        <div>
          <h1>${list.title}</h1>
          <p class="list-meta">Pour ${list.recipient}. ${endLabel(list.ends_at)}.</p>
          ${list.message && html`<p class="list-message">${list.message}</p>`}
        </div>
      </header>

      ${list.is_owner
        ? html`<p class="notice">C’est votre liste, vue par vos proches. Ce qui est pris vous reste caché. <a href="#/listes">Revenir à mes listes</a></p>`
        : list.ended
          ? html`<p class="notice">Cette liste est terminée : on ne peut plus réserver de cadeau.</p>`
          : html`<p class="guest-intro">Cliquez sur « Je le prends » pour le cadeau que vous allez offrir. Il s’emballe pour tous les invités, personne ne saura que c’est vous, et ${list.recipient} ne verra rien.</p>`}

      ${present.length === 0 && !shown.length && html`<p class="page-message">La liste est encore vide. Revenez un peu plus tard.</p>`}

      ${!list.is_owner && present.length > 0 && html`
        <div class="guest-bar">
          <p><strong>${free === 0 ? 'Tout est déjà pris' : plural(free, 'cadeau encore libre', 'cadeaux encore libres')}</strong> sur ${present.length}</p>
          ${free < present.length && html`<label class="check"><input type="checkbox" checked=${hideTaken} onChange=${(e) => setHideTaken(e.target.checked)} />Masquer ceux déjà pris</label>`}
        </div>`}

      <ul class="cards">
        ${shown.map((item) => html`
          <${Card} key=${item.id} item=${item} muted=${item.taken && !item.mine}
            overlay=${item.taken && html`<${Wrap} paper=${list.paper} mode=${initial?.has(item.id) ? 'still' : ''} label=${item.mine ? 'Vous l’offrez' : 'Déjà pris'} />`}>
            ${item.removed && html`<p class="card-note">Retiré de la liste depuis que vous l’avez pris.</p>`}
            ${!list.is_owner && !list.ended && (!item.taken || item.mine) && html`
              <button class=${`button ${item.mine ? 'button-quiet' : ''}`} disabled=${busy === item.id} onClick=${() => toggle(item)}>${item.mine ? 'Finalement, non' : 'Je le prends'}</button>`}
          <//>`)}
      </ul>
      ${list.items.some((i) => i.mine) && !list.ended && html`<p class="field-hint">Pour changer d’avis, revenez avec ce même navigateur : c’est lui qui se souvient de votre choix.</p>`}
    </article>`
}
