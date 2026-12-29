import { html, useEffect, useState } from '../vendor/preact.js'
import { Dialog } from './ui.js'

// Android et ordinateur : le navigateur propose l'installation, on garde sa proposition pour notre bouton.
let proposal = null
const listeners = new Set()
const notify = () => listeners.forEach((f) => f())
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  proposal = e
  notify()
})
addEventListener('appinstalled', () => {
  proposal = null
  notify()
})

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error)

export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
// Un iPad récent se présente comme un Mac, mais avec un écran tactile.
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

export function InstallButton() {
  const [, refresh] = useState(0)
  const [help, setHelp] = useState(false)
  useEffect(() => {
    const update = () => refresh((n) => n + 1)
    listeners.add(update)
    return () => listeners.delete(update)
  }, [])

  if (isInstalled() || (!proposal && !isApple())) return null

  async function install() {
    if (!proposal) return setHelp(true)
    proposal.prompt()
    await proposal.userChoice
    proposal = null
    notify()
  }

  return html`
    <div class="install">
      <img src="img/icone.svg" alt="" width="52" height="52" />
      <p>Gardez vos listes à portée de main sur votre écran d’accueil.</p>
      <button class="button button-quiet" onClick=${install}>Installer l’appli</button>
      ${help && html`<${Dialog} title="Installer l’appli" onClose=${() => setHelp(false)}>
        <ol class="install-steps">
          <li>Touchez <strong>Partager</strong>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M7 11H5v10h14V11h-2" /></svg> dans votre navigateur.</li>
          <li>Choisissez <strong>Sur l’écran d’accueil</strong>.</li>
          <li>Touchez <strong>Ajouter</strong>, puis ouvrez Emballé et connectez-vous.</li>
        </ol>
      <//>`}
    </div>`
}
