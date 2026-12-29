import { html, useState } from '../vendor/preact.js'
import { signIn, signUp } from './api.js'
import { Field, Form, Wrap } from './ui.js'

export function Account() {
  const [isNew, setIsNew] = useState(true)
  const [confirm, setConfirm] = useState(false)

  async function submit({ first_name, email, password }) {
    if (!isNew) return signIn(email.trim(), password)
    const { session } = await signUp(email.trim(), password, first_name.trim())
    if (!session) setConfirm(true)
  }

  if (confirm) return html`<div class="page-message"><h1>Vérifiez vos e-mails</h1><p>Cliquez sur le lien reçu pour activer votre compte, puis connectez-vous ici.</p></div>`

  return html`
    <section class="account">
      <div class="account-box">
        <h1>${isNew ? 'Créez votre compte' : 'Bon retour'}</h1>
        <${Form} key=${isNew} onSubmit=${submit} submit=${isNew ? 'Créer mon compte' : 'Se connecter'} busy="Un instant…">
          ${isNew && html`<${Field} label="Prénom" hint="Vos proches le verront sur vos listes."><input name="first_name" required maxlength="40" autocomplete="given-name" /><//>`}
          <${Field} label="E-mail"><input name="email" type="email" required autocomplete="email" /><//>
          <${Field} label="Mot de passe" hint=${isNew && '8 caractères minimum.'}>
            <input name="password" type="password" required minlength=${isNew ? 8 : undefined} autocomplete=${isNew ? 'new-password' : 'current-password'} />
          <//>
        <//>
        <button class="link-button" onClick=${() => setIsNew(!isNew)}>${isNew ? 'J’ai déjà un compte' : 'Créer un compte'}</button>
      </div>
      <div class="account-gift"><${Wrap} paper="pois" /></div>
    </section>`
}
