import { html, useState } from '../vendor/preact.js'
import { isApple, isInstalled } from './install.js'
import { bookmarklet } from './reader.js'
import { read, write } from './store.js'
import { toast, useTitle } from './ui.js'

// Une fois le favori utilisé sur cet appareil, on ne montre plus que l'essentiel.
const USED = 'emballe:favori'
export const rememberFavourite = () => write(USED, '1')

const DEVICES = [['iphone', 'iPhone'], ['android', 'Android'], ['ordinateur', 'Ordinateur']]
const thisDevice = () => (isApple() ? 'iphone' : matchMedia('(pointer: coarse)').matches ? 'android' : 'ordinateur')

function CopyButton({ code }) {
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
  return html`<button type="button" class="button" onClick=${copy}>${copied ? 'Favori copié' : 'Copier le favori'}</button>`
}

const INSTALL = {
  iphone: (code) => html`<ol class="install-steps">
    <li>Copiez le favori. <${CopyButton} code=${code} /></li>
    <li>Ouvrez <strong>Safari</strong> sur n’importe quelle page. Touchez <strong>Partager</strong>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M7 11H5v10h14V11h-2" /></svg>, puis <strong>Ajouter aux favoris</strong>. Nommez-le <strong>Emballé</strong> et enregistrez.</li>
    <li>Ouvrez vos <strong>signets</strong>, appuyez longtemps sur Emballé et choisissez <strong>Modifier</strong>.</li>
    <li>Effacez l’adresse, <strong>collez</strong> à la place, puis validez.</li>
  </ol>`,
  android: (code) => html`<ol class="install-steps">
    <li>Copiez le favori. <${CopyButton} code=${code} /></li>
    <li>Ouvrez <strong>Chrome</strong> sur n’importe quelle page. Touchez le menu <strong>⋮</strong>, puis <strong>l’étoile</strong>.</li>
    <li>Dans le menu <strong>⋮</strong>, ouvrez <strong>Favoris</strong>. À côté de la page ajoutée, touchez <strong>⋮</strong>, puis <strong>Modifier</strong>.</li>
    <li>Nommez-le <strong>Emballé</strong>, effacez l’adresse et <strong>collez</strong> à la place.</li>
  </ol>`,
  ordinateur: (code) => html`<p>Glissez ce bouton dans la barre de favoris de votre navigateur :</p>
    <p><a class="button" href=${code} onClick=${(e) => { e.preventDefault(); toast('Glissez ce bouton dans votre barre de favoris.') }}>Ajouter à Emballé</a></p>
    <p class="field-hint">Barre invisible ? Affichez-la avec Ctrl + Maj + B, ou Cmd + Maj + B sur Mac.</p>`,
}

const USE = {
  iphone: html`Dans Safari, touchez la <strong>barre d’adresse</strong> : vos favoris s’affichent. Touchez <strong>Emballé</strong>.`,
  android: html`Dans Chrome, touchez la <strong>barre d’adresse</strong>, écrivez <strong>Emballé</strong> et touchez le favori proposé.`,
  ordinateur: html`Cliquez sur <strong>Ajouter à Emballé</strong> dans votre barre de favoris.`,
}

/** Mode d'emploi selon l'appareil. Avec un `link`, il s'agit d'une fiche précise que la boutique bloque. */
export function FavouriteGuide({ link }) {
  const [device, setDevice] = useState(thisDevice)
  const [known] = useState(() => read(USED) === '1')
  const code = bookmarklet(`${location.origin}${location.pathname}`)
  return html`
    <div class="guide">
      <fieldset class="sides"><legend class="sr-only">Votre appareil</legend>
        ${DEVICES.map(([id, label]) => html`<label key=${id}><input type="radio" name="device" checked=${device === id} onChange=${() => setDevice(id)} /><span>${label}</span></label>`)}
      </fieldset>
      <details open=${!known}>
        <summary>${link ? '1. La première fois' : 'À faire une seule fois'} : installez le favori</summary>
        ${INSTALL[device](code)}
      </details>
      <div>
        <p class="guide-title">${link ? '2. Pour ce cadeau' : 'Ensuite, pour chaque cadeau'}</p>
        <ol class="install-steps">
          <li>${link
            ? html`Ouvrez la fiche dans votre navigateur. <a class="button" href=${link} target="_blank" rel="noopener noreferrer">Ouvrir la fiche</a>`
            : 'Ouvrez la fiche du produit dans votre navigateur, pas dans l’appli de la boutique.'}</li>
          <li>${USE[device]}</li>
          <li>Tout est rempli : vérifiez, puis ajoutez à votre liste.</li>
        </ol>
        ${isInstalled() && html`<p class="field-hint">La première fois, votre navigateur vous demandera de vous connecter à Emballé.</p>`}
      </div>
    </div>`
}

export function Favourite() {
  useTitle('Le favori Emballé')
  return html`
    <section class="favourite">
      <h1>Ajoutez depuis n’importe quelle boutique</h1>
      <p>Certaines boutiques, comme la Fnac, refusent que l’on lise leurs pages à distance. Le favori Emballé lit la fiche déjà ouverte dans votre navigateur : nom, photo, prix et promo arrivent dans votre liste.</p>
      <${FavouriteGuide} />
      <p class="field-hint">Le favori ne lit que la page où vous le touchez, au moment où vous le touchez.</p>
      <a class="button button-quiet" href="#/listes">Mes listes</a>
    </section>`
}
