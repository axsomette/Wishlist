import { html, render, useEffect, useState } from '../vendor/preact.js'
import { onSession, signOut } from './api.js'
import { Account } from './account.js'
import { Incoming, pending, receive } from './add-from-shop.js'
import { Editor } from './editor.js'
import { Favourite } from './favourite.js'
import { Guest } from './guest.js'
import { Home } from './home.js'
import './install.js'
import { Lists } from './lists.js'
import { calm, Loading, Toaster } from './ui.js'

const go = (path) => (location.hash = path)

function useRoute() {
  const parse = () => {
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
    // Le favori apporte un produit dans l'adresse : on le met de côté tout de suite.
    if (parts[0] === 'ajout' && parts[1]) receive(parts.pop())
    return parts
  }
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    // Quand le navigateur sait le faire, le paquet choisi se déplie jusqu'à devenir l'en-tête de la liste.
    const show = async () => {
      setRoute(parse())
      await new Promise((r) => setTimeout(r))
      scrollTo(0, 0)
      document.querySelector('main')?.focus({ preventScroll: true })
    }
    const update = () => (document.querySelector('.box-chosen') && document.startViewTransition && !calm() ? document.startViewTransition(show) : show())
    addEventListener('hashchange', update)
    // L'adresse a pu changer entre le premier affichage et ici.
    setRoute(parse())
    return () => removeEventListener('hashchange', update)
  }, [])
  return route
}

function Header({ session, page }) {
  const guest = page === 'cadeaux'
  return html`
    <header class=${`site-header ${session ? 'signed-in' : ''}`}>
      <a class="logo" href="#/"><img src="img/icone.svg" alt="" width="34" height="34" /><span class="logo-name">Emballé</span></a>
      <nav>
        ${session
          ? html`<a href="#/listes" aria-current=${page === 'listes' ? 'page' : null}>Mes listes</a><button class="link-button" onClick=${async () => { await signOut(); if (!guest) go('/') }}>Se déconnecter</button>`
          : html`<a href=${guest ? '#/inscription' : '#/connexion'}>${guest ? 'Créer ma liste' : 'Se connecter'}</a>`}
      </nav>
    </header>`
}

function App() {
  const [page, id] = useRoute()
  const [session, setSession] = useState(undefined)
  useEffect(() => onSession((next) => setSession((prev) => (prev?.user.id && prev.user.id === next?.user.id ? prev : next))), [])

  if (session === undefined) return html`<${Loading} />`
  const userId = session?.user.id
  const signing = page === 'connexion' || page === 'inscription'
  const incoming = page === 'ajout' || (signing && pending())
  const needsAccount = page === 'listes' || page === 'liste' || page === 'ajout'

  let content
  if (page === 'cadeaux' && id) content = html`<${Guest} key=${id + userId} token=${id} signedIn=${Boolean(session)} />`
  else if (needsAccount && !session) content = html`<${Account} />`
  else if (page === 'favori') content = html`<${Favourite} />`
  else if (incoming && session) content = html`<${Incoming} firstName=${session.user.user_metadata.first_name} />`
  else if (page === 'liste' && id) content = html`<${Editor} key=${id} id=${id} />`
  else if (page === 'listes' || (session && signing)) content = html`<${Lists} firstName=${session.user.user_metadata.first_name} />`
  else if (signing) content = html`<${Account} key=${page} isNew=${page === 'inscription'} />`
  else content = html`<${Home} signedIn=${Boolean(session)} />`

  return html`
    <${Header} session=${session} page=${page} />
    <main tabindex="-1">${content}</main>
    <${Toaster} />`
}

render(html`<${App} />`, document.getElementById('app'))
