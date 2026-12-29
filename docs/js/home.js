import { html, useState } from '../vendor/preact.js'
import { Card } from './card.js'
import { InstallButton } from './install.js'
import { Bow, Wrap } from './ui.js'

const DEMO = [
  { id: 1, title: 'Théière en fonte', image_url: 'img/theiere.svg', price: 34, original_price: 45, currency: 'EUR', url: null, note: '' },
  { id: 2, title: 'Casque audio', image_url: 'img/casque.svg', price: 89.9, original_price: null, currency: 'EUR', url: null, note: '' },
  { id: 3, title: 'Livre de cuisine', image_url: 'img/livre.svg', price: 27, original_price: null, currency: 'EUR', url: null, note: '' },
]

/** La promesse, à essayer : la même liste vue par les proches, puis par son créateur. */
function Demo() {
  const [taken, setTaken] = useState([2])
  const [mine, setMine] = useState(false)
  const toggle = (id) => setTaken((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]))
  const side = (value, label) => html`
    <label><input type="radio" name="side" checked=${mine === value} onChange=${() => setMine(value)} /><span>${label}</span></label>`
  return html`
    <div class="demo">
      <fieldset class="sides"><legend class="sr-only">Voir la liste comme</legend>${side(false, 'Vos proches voient')}${side(true, 'Vous voyez')}</fieldset>
      <p class="demo-hint" aria-live="polite">${mine ? 'Rien n’a bougé. Vous ne saurez pas ce qui est pris.' : 'Prenez un cadeau : il s’emballe pour tout le monde.'}</p>
      <ul class="cards">
        ${DEMO.map((item) => {
          const isTaken = taken.includes(item.id) && !mine
          return html`<${Card} key=${item.id} item=${item} muted=${isTaken}
            overlay=${isTaken && html`<${Wrap} paper="pois" label="Déjà pris" />`}>
            ${mine
              ? html`<span class="mystery">Pris ? Mystère</span>`
              : html`<button class=${`button ${isTaken ? 'button-quiet' : ''}`} onClick=${() => toggle(item.id)}>${isTaken ? 'Annuler' : 'Je le prends'}</button>`}
          <//>`
        })}
      </ul>
    </div>`
}

export const Home = ({ signedIn }) => html`
  <section class="hero">
    <div class="hero-text">
      <h1>Tout le monde sait ce qui est pris. Sauf vous.</h1>
      <p>Faites votre liste de cadeaux et envoyez le lien à vos proches. Ils voient ce qui reste à offrir, sans doublon et sans se nommer. Vous gardez la surprise.</p>
      <a class="button button-large" href=${signedIn ? '#/listes' : '#/inscription'}>${signedIn ? 'Voir mes listes' : 'Créer ma liste'}</a>
    </div>
    <${Demo} />
  </section>
  <section class="steps">
    <h2>Du premier lien au dernier paquet</h2>
    <ol>
      <li><h3>Collez un lien</h3><p>Le nom, la photo, le prix et la promo se remplissent seuls. Vous corrigez ce que vous voulez.</p></li>
      <li><h3>Partagez la liste</h3><p>Un seul lien pour la famille et les amis. Ils n’ont pas besoin de compte.</p></li>
      <li><h3>Ouvrez-la après la fête</h3><p>Une fois la date passée, vous décidez quand découvrir ce qui reste.</p><${Bow} /></li>
    </ol>
  </section>
  <${InstallButton} />`
