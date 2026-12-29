import { html, useEffect, useState } from '../vendor/preact.js'
import { createItem, readProduct, updateItem } from './api.js'
import { findUrl, siteName } from './format.js'
import { Dialog, Field, Form } from './ui.js'

const EMPTY = { title: '', url: '', image_url: '', price: '', original_price: '', currency: 'EUR', note: '' }
const CURRENCIES = ['EUR', 'CHF', 'GBP', 'USD', 'CAD']
const FAILURES = {
  blocked: (site) => `${site} ne laisse pas lire ses fiches automatiquement. Complétez les infos ci-dessous.`,
  not_found: () => 'Cette page n’existe plus. Vérifiez le lien.',
  empty: (site) => `Aucune info produit trouvée sur ${site}. Complétez-les ci-dessous.`,
  forbidden: () => 'Ce lien ne mène pas à une boutique en ligne. Vérifiez-le.',
  unreachable: (site) => `${site} ne répond pas. Complétez les infos ci-dessous ou réessayez plus tard.`,
}

const amount = (text) => {
  const n = Number(String(text).replace(/\s/g, '').replace(',', '.'))
  if (text === '') return null
  if (!Number.isFinite(n) || n < 0 || n >= 1e8) throw new Error('Un prix doit être un nombre, par exemple 29,90.')
  return n
}
const asText = (n) => (n === null || n === undefined ? '' : (Number.isInteger(n) ? String(n) : n.toFixed(2)).replace('.', ','))

/** Ajout ou modification d'un cadeau. Un `url` de départ déclenche la lecture de la page. */
export function ItemForm({ item, url, listId, onSaved, onClose }) {
  const [values, setValues] = useState(
    item
      ? { ...EMPTY, ...item, url: item.url ?? '', image_url: item.image_url ?? '', price: asText(item.price), original_price: asText(item.original_price) }
      : { ...EMPTY, url: url ?? '' },
  )
  const [images, setImages] = useState([])
  const [reading, setReading] = useState(false)
  const [notice, setNotice] = useState(null)
  const set = (patch) => setValues((v) => ({ ...v, ...patch }))
  const bind = (name) => ({ value: values[name], onInput: (e) => set({ [name]: e.target.value }) })

  async function fill(link, keepTexts) {
    setReading(true)
    setNotice(null)
    const p = await readProduct(link)
    setReading(false)
    if (!p.found) setNotice((FAILURES[p.reason] ?? FAILURES.unreachable)(siteName(link)))
    else if (p.price === null) setNotice('Le prix n’a pas été trouvé. Ajoutez-le ci-dessous si vous le connaissez.')
    setImages(p.images)
    setValues((v) => ({
      ...v,
      title: (keepTexts && v.title) || p.title || v.title,
      image_url: (keepTexts && v.image_url) || p.images[0] || v.image_url,
      ...(p.found && p.price !== null && { price: asText(p.price), original_price: asText(p.original_price), currency: p.currency ?? v.currency }),
    }))
  }
  useEffect(() => {
    if (url) fill(url)
  }, [])

  async function submit() {
    const link = values.url.trim() ? findUrl(values.url) : null
    if (values.url.trim() && !link) throw new Error('Le lien du produit n’est pas une adresse valide.')
    const image = values.image_url.trim() ? findUrl(values.image_url) : null
    const row = {
      title: values.title.trim(), url: link, image_url: image, price: amount(values.price), original_price: amount(values.original_price),
      currency: values.currency, note: values.note.trim(),
    }
    if (item) await updateItem(item.id, row)
    else await createItem({ ...row, wishlist_id: listId })
    onSaved(item ? 'Cadeau modifié.' : 'Cadeau ajouté.')
  }

  const currencies = [...new Set([...CURRENCIES, values.currency])]
  return html`
    <${Dialog} title=${item ? 'Modifier le cadeau' : 'Ajouter un cadeau'} onClose=${onClose}>
      ${reading && html`<p class="reading" role="status">Lecture de la page sur ${siteName(values.url)}…</p>`}
      ${notice && html`<p class="notice" role="status">${notice}</p>`}
      <${Form} onSubmit=${submit} submit=${item ? 'Enregistrer' : 'Ajouter à la liste'} busy="Enregistrement…" disabled=${reading} class=${reading ? 'is-reading' : ''}>
        <${Field} label="Nom"><input required maxlength="200" ...${bind('title')} /><//>
        <div class="price-row">
          <${Field} label="Prix"><input inputmode="decimal" ...${bind('price')} /><//>
          <${Field} label="Prix avant promo"><input inputmode="decimal" ...${bind('original_price')} /><//>
          <${Field} label="Devise">
            <select onChange=${(e) => set({ currency: e.target.value })}>${currencies.map((c) => html`<option key=${c} value=${c} selected=${c === values.currency}>${c}</option>`)}</select>
          <//>
        </div>
        ${images.length > 1 && html`
          <fieldset class="picture-choice"><legend class="field-label">Photo</legend>
            <div>${images.map((src, i) => html`
              <label key=${src}><input type="radio" name="picture" checked=${values.image_url === src} onChange=${() => set({ image_url: src })} />
                <img src=${src} alt=${`Photo ${i + 1}`} referrerpolicy="no-referrer" onError=${(e) => (e.target.closest('label').hidden = true)} /></label>`)}</div>
          </fieldset>`}
        <${Field} label="Précisions (facultatif)" hint="Taille, couleur, modèle…"><input maxlength="300" ...${bind('note')} /><//>
        <${Field} label="Lien du produit"><input inputmode="url" ...${bind('url')} /><//>
        <${Field} label="Adresse de la photo"><input inputmode="url" ...${bind('image_url')} /><//>
        ${item && values.url && html`
          <button type="button" class="link-button" disabled=${reading} onClick=${() => { const link = findUrl(values.url); if (link) fill(link, true) }}>Actualiser le prix depuis le site</button>`}
      <//>
    <//>`
}
