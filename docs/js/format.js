export const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`

export function money(value, currency) {
  const whole = Number.isInteger(Number(value))
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency, minimumFractionDigits: whole ? 0 : 2 }).format(value)
}

export function discount(item) {
  if (item.price === null || item.original_price === null || item.original_price <= item.price) return null
  return Math.round((1 - item.price / item.original_price) * 100) || null
}

export function siteName(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** Retrouve l'adresse dans un texte partagé depuis une appli : « Regarde ça ! https://… » */
export function findUrl(text) {
  const found = text.match(/https?:\/\/\S+/i)?.[0] ?? (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text.trim()) ? `https://${text.trim()}` : null)
  return found && URL.canParse(found) ? new URL(found).href : null
}

// Les dates : on choisit un jour, la liste se termine à la fin de ce jour-là.
const pad = (n) => String(n).padStart(2, '0')
export const toDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
export function endOfDay(day) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d, 23, 59, 59).toISOString()
}
export const isEnded = (list) => Boolean(list.ends_at) && new Date(list.ends_at) <= new Date()

export function endLabel(endsAt) {
  if (!endsAt) return 'Sans date de fin'
  const end = new Date(endsAt)
  const now = new Date()
  const date = end.toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'long', ...(end.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  })
  if (end <= now) return `Terminée le ${date}`
  const days = Math.round((new Date(end).setHours(12, 0, 0, 0) - new Date(now).setHours(12, 0, 0, 0)) / 864e5)
  if (days === 0) return 'Se termine ce soir'
  if (days === 1) return 'Se termine demain'
  return days <= 60 ? `Se termine le ${date}, dans ${days} jours` : `Se termine le ${date}`
}
