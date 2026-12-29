import { html, useState } from '../vendor/preact.js'
import { signIn, signUp } from './api.js'
import { pending } from './add-from-shop.js'
import { Field, Form, PasswordField, useTitle, Wrap } from './ui.js'

export function Account({ isNew = false }) {
  const [confirm, setConfirm] = useState(false)
  useTitle(isNew ? 'Créer un compte' : 'Se connecter')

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
        ${pending() && html`<p class="notice">Votre cadeau vous attend : ${isNew ? 'créez votre compte' : 'connectez-vous'} pour l’ajouter à une liste.</p>`}
        <${Form} onSubmit=${submit} submit=${isNew ? 'Créer mon compte' : 'Se connecter'} busy="Un instant…">
          ${isNew && html`<${Field} label="Prénom" hint="Vos proches le verront sur vos listes."><input name="first_name" required maxlength="40" autocomplete="given-name" /><//>`}
          <${Field} label="E-mail"><input name="email" type="email" required autocomplete="email" /><//>
          <${PasswordField} hint=${isNew && '10 caractères minimum.'} minlength=${isNew ? 10 : undefined} autocomplete=${isNew ? 'new-password' : 'current-password'} />
        <//>
        <a class="link-button" href=${isNew ? '#/connexion' : '#/inscription'}>${isNew ? 'J’ai déjà un compte' : 'Créer un compte'}</a>
      </div>
      <div class="account-gift"><${Wrap} paper=${isNew ? 'pois' : 'rayures'} /></div>
    </section>`
}
