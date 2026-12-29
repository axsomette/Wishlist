import { html, useState } from '../vendor/preact.js'
import { deleteList } from './api.js'
import { endOfDay, toDay } from './format.js'
import { Dialog, Field, Form, PaperPicker, toast } from './ui.js'

/** Confirmation avant de supprimer une liste, depuis « Mes listes » ou ses réglages. */
export const DeleteList = ({ list, onClose, onDeleted }) => html`
  <${Dialog} title="Supprimer cette liste ?" onClose=${onClose}>
    <p>« ${list.title} », ses cadeaux et les réservations seront effacés pour tout le monde. Le lien partagé ne marchera plus. C’est définitif.</p>
    <${Form} danger submit="Supprimer la liste" busy="Suppression…" onSubmit=${async () => { await deleteList(list.id); toast('Liste supprimée.'); onDeleted() }} />
  <//>`

/** Création et réglages d'une liste. */
export function ListForm({ list, firstName, onSave, onClose, onDelete }) {
  const [paper, setPaper] = useState(list?.paper ?? 'pois')
  const day = list?.ends_at ? toDay(new Date(list.ends_at)) : ''
  const today = toDay(new Date())

  const submit = ({ title, recipient, message, ends_on }) =>
    onSave({
      title: title.trim(), recipient: recipient.trim(), message: message.trim(), paper,
      // Une date inchangée n'est pas renvoyée : elle peut être déjà passée.
      ...((ends_on ?? day) !== day && { ends_at: ends_on ? endOfDay(ends_on) : null }),
    })

  return html`
    <${Dialog} title=${list ? 'Réglages de la liste' : 'Nouvelle liste'} onClose=${onClose}>
      <${Form} onSubmit=${submit} submit=${list ? 'Enregistrer' : 'Créer la liste'} busy="Enregistrement…">
        <${Field} label="Nom de la liste"><input name="title" required maxlength="80" placeholder="Mes 30 ans" defaultValue=${list?.title} autofocus /><//>
        <div class="field-row">
          <${Field} label="Pour qui ?"><input name="recipient" required maxlength="40" defaultValue=${list?.recipient ?? firstName} /><//>
          <${Field} label="Date de fin (facultatif)">
            <input name="ends_on" type="date" min=${day && day < today ? day : today} defaultValue=${day} disabled=${Boolean(list?.revealed_at)} />
          <//>
        </div>
        <p class="field-hint">${list?.revealed_at
          ? 'La liste a été ouverte : sa date de fin ne peut plus changer.'
          : 'Après cette date, plus personne ne peut réserver et vous pourrez découvrir ce qui reste.'}</p>
        <${Field} label="Un mot pour vos proches (facultatif)"><textarea name="message" rows="3" maxlength="500" defaultValue=${list?.message}></textarea><//>
        <${PaperPicker} value=${paper} onChange=${setPaper} />
      <//>
      ${onDelete && html`<div class="dialog-danger"><button type="button" class="link-button" onClick=${onDelete}>Supprimer cette liste</button></div>`}
    <//>`
}
