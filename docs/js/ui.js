import { html, useEffect, useRef, useState } from '../vendor/preact.js'
import { endLabel } from './format.js'

export const PAPERS = [
  ['pois', 'Pois'],
  ['rayures', 'Rayures'],
  ['confettis', 'Confettis'],
  ['damier', 'Damier'],
  ['etoiles', 'Étoiles'],
]

export const Bow = () => html`
  <svg class="bow" viewBox="0 0 120 84" aria-hidden="true">
    <path d="M56 44 34 82l14-3 8 9 10-40Zm8 0 22 38-14-3-8 9-10-40Z" />
    <path d="M60 42C42 6 6 2 6 26s34 28 54 16Zm0 0c18-36 54-40 54-16S80 54 60 42Z" />
    <path class="bow-fold" d="M54 38C42 24 28 18 20 24m46 14c12-14 26-20 34-14" />
    <rect x="50" y="30" width="20" height="22" rx="8" />
  </svg>`

/** Le papier cadeau qui se referme sur un article pris. */
export const Wrap = ({ paper, label, mode = '' }) => html`
  <div class=${`wrap ribbon-${paper} ${mode}`}>
    <i class=${`flap flap-left paper-${paper}`}></i><i class=${`flap flap-right paper-${paper}`}></i>
    <i class="ribbon ribbon-v"></i><i class="ribbon ribbon-h"></i>
    <${Bow} />
    ${label && html`<span class="tag">${label}</span>`}
  </div>`

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function Dialog({ title, onClose, children }) {
  const ref = useRef()
  // Un appui à côté ne doit pas faire perdre ce qui vient d'être saisi.
  const typed = useRef(false)
  useEffect(() => {
    ref.current.showModal()
  }, [])
  async function leave() {
    const dialog = ref.current
    if (!calm()) await dialog.animate({ opacity: [1, 0], translate: ['0 0', '0 24px'] }, { duration: 140, easing: 'ease-in' }).finished.catch(() => {})
    dialog.close()
  }
  return html`
    <dialog ref=${ref} onClose=${onClose} aria-labelledby="dialog-title"
      onCancel=${(e) => { if (e.target === ref.current) { e.preventDefault(); leave() } }}
      onInput=${() => (typed.current = true)}
      onMouseDown=${(e) => e.target === ref.current && !typed.current && leave()}>
      <div class="dialog-body">
        <header class="dialog-head">
          <h2 id="dialog-title">${title}</h2>
          <button type="button" class="icon-button" aria-label="Fermer" onClick=${leave}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg>
          </button>
        </header>
        ${children}
      </div>
    </dialog>`
}

export const Field = ({ label, hint, children }) => html`
  <label class="field"><span class="field-label">${label}</span>${children}${hint && html`<span class="field-hint">${hint}</span>`}</label>`

export function PasswordField({ hint, ...props }) {
  const [shown, setShown] = useState(false)
  return html`
    <div class="field">
      <label class="field-label" for="password">Mot de passe</label>
      <div class="password">
        <input id="password" name="password" type=${shown ? 'text' : 'password'} required autocapitalize="off" spellcheck=${false} ...${props} />
        <button type="button" class="link-button" aria-controls="password" onClick=${() => setShown(!shown)}>${shown ? 'Masquer' : 'Afficher'}<span class="sr-only"> le mot de passe</span></button>
      </div>
      ${hint && html`<span class="field-hint">${hint}</span>`}
    </div>`
}

export const PaperPicker = ({ value, onChange }) => html`
  <fieldset class="papers">
    <legend class="field-label">Papier cadeau</legend>
    <div class="papers-row">
      ${PAPERS.map(([id, name]) => html`
        <label class="paper-choice" key=${id}>
          <input type="radio" name="paper" value=${id} checked=${value === id} onChange=${() => onChange(id)} />
          <span class=${`paper-swatch paper-${id}`}></span>${name}
        </label>`)}
    </div>
  </fieldset>`

/** Formulaire avec état d'envoi et message d'erreur. */
export function Form({ onSubmit, submit, busy: busyLabel, danger, disabled, extra, children, ...props }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const alive = useRef(true)
  useEffect(() => () => (alive.current = false), [])
  async function send(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onSubmit(Object.fromEntries(new FormData(e.target)))
    } catch (err) {
      if (alive.current) setError(err.message)
    }
    if (alive.current) setBusy(false)
  }
  return html`
    <form onSubmit=${send} ...${props}>
      ${children}
      ${error && html`<p class="form-error" role="alert">${error}</p>`}
      <div class="form-actions">
        ${extra}
        <button class=${`button ${danger ? 'button-danger' : ''}`} disabled=${busy || disabled}>${busy ? busyLabel : submit}</button>
      </div>
    </form>`
}

let showToast = () => {}
export const toast = (message) => showToast(message)
export function Toaster() {
  const [message, setMessage] = useState(null)
  const ref = useRef()
  useEffect(() => {
    let timer
    showToast = (text) => {
      clearTimeout(timer)
      setMessage(text)
      // Rouvert à chaque message pour passer devant une boîte de dialogue ouverte.
      ref.current.hidePopover()
      ref.current.showPopover()
      timer = setTimeout(() => setMessage(null), 4500)
    }
  }, [])
  return html`<div ref=${ref} class="toaster" role="status" popover="manual">${message && html`<p class="toast">${message}</p>`}</div>`
}

/** Charge des données et sait les recharger. */
export function useLoad(load, deps) {
  const [state, setState] = useState({ data: undefined, error: null })
  const latest = useRef(0)
  const reload = async () => {
    const id = ++latest.current
    try {
      const data = await load()
      if (id === latest.current) setState({ data, error: null })
    } catch (error) {
      // Une actualisation ratée ne doit pas effacer ce qui est déjà affiché.
      if (id === latest.current) setState((s) => ({ data: s.data, error: error.message }))
    }
  }
  useEffect(() => {
    setState({ data: undefined, error: null })
    reload()
    return () => latest.current++
  }, deps)
  return { ...state, reload, setData: (data) => { latest.current++; setState({ data, error: null }) } }
}

/** Silhouettes des cartes pendant le chargement ; elles n'apparaissent que si l'attente se remarque. */
export const Ghosts = ({ count = 4 }) => html`
  <div class="ghosts" role="status"><span class="sr-only">Chargement…</span>
    <div class="cards" aria-hidden="true">${Array.from({ length: count }, (_, i) => html`<div class="ghost" key=${i}><i></i><b></b><b></b></div>`)}</div>
  </div>`
export const Loading = Ghosts

/** En-tête d'une liste, dans son propre papier cadeau. */
export const Cover = ({ list, children }) => html`
  <header class="cover">
    <${Wrap} paper=${list.paper} mode="still" />
    <div class="cover-label">
      <h1>${list.title}</h1>
      <p class="list-meta">Pour ${list.recipient}. ${endLabel(list.ends_at)}.</p>
      ${list.message && html`<p class="list-message">${list.message}</p>`}
      ${children}
    </div>
  </header>`

export const Bin = () => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 3h4M6 7l1 14h10l1-14M10 11v6m4-6v6" /></svg>`

export function useTitle(title) {
  useEffect(() => {
    if (!title) return
    const before = document.title
    document.title = `${title} · Emballé`
    return () => (document.title = before)
  }, [title])
}
export const Failure = ({ message, retry }) => html`
  <div class="page-message"><p>${message}</p><button class="button" onClick=${retry}>Réessayer</button></div>`
