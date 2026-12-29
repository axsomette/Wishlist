import { html, useState } from '../vendor/preact.js'
import { discount, money, siteName } from './format.js'

function Picture({ item }) {
  const [broken, setBroken] = useState(null)
  if (!item.image_url || broken === item.image_url) {
    return html`<svg class="no-picture" viewBox="0 0 100 100" aria-hidden="true">
      <path d="M18 44h64v42H18zM12 28h76v16H12zM50 28v58M50 28C40 8 22 10 26 22c2 6 14 6 24 6Zm0 0c10-20 28-18 24-6-2 6-14 6-24 6Z" /></svg>`
  }
  return html`<img src=${item.image_url} alt="" loading="lazy" referrerpolicy="no-referrer" onError=${() => setBroken(item.image_url)} />`
}

export const Price = ({ item }) => {
  const off = discount(item)
  if (item.price === null) return null
  return html`<p class="price">
    <strong>${money(item.price, item.currency)}</strong>
    ${off && html`<s><span class="sr-only">au lieu de </span>${money(item.original_price, item.currency)}</s>
      <span class="promo">−${off} %</span>`}
  </p>`
}

/** Carte produit ; `overlay` recouvre l'image (papier cadeau), `children` contient les actions. */
export function Card({ item, overlay, muted, children }) {
  const inner = html`
    <span class="card-picture"><${Picture} item=${item} /></span>
    <span class="card-title">${item.title}</span>`
  return html`
    <li class=${`card ${muted ? 'card-muted' : ''}`}>
      ${item.url
        ? html`<a class="card-link" href=${item.url} target="_blank" rel="noopener noreferrer">${inner}
            <span class="card-site"><span>${siteName(item.url)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h11v11M19 5 5 19" /></svg>
            <span class="sr-only"> (nouvel onglet)</span></span></a>`
        : html`<div class="card-link">${inner}</div>`}
      ${overlay}
      <${Price} item=${item} />
      ${item.note && html`<p class="card-note">${item.note}</p>`}
      <div class="card-actions">${children}</div>
    </li>`
}
