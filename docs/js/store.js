// Petits souvenirs gardés sur l'appareil. En navigation privée stricte, on se contente de la mémoire.
const memory = new Map()

export function read(key) {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null
  } catch {
    return memory.get(key) ?? null
  }
}

export function write(key, value) {
  memory.set(key, value)
  try {
    localStorage.setItem(key, value)
  } catch { /* stockage refusé par le navigateur */ }
}

/** Secret propre à chaque liste : il permet d'annuler sa réservation sans dire qui l'on est. */
export function visitorSecret(token) {
  const key = `emballe:invite:${token}`
  let secret = read(key)
  if (!secret) {
    secret = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')
    write(key, secret)
  }
  return secret
}

// Les listes créées sur cet appareil : évite qu'un créateur déconnecté ouvre son propre lien et gâche tout.
const OWNED = 'emballe:mes-listes'
export function ownedTokens() {
  try {
    const tokens = JSON.parse(read(OWNED))
    return Array.isArray(tokens) ? tokens : []
  } catch {
    return []
  }
}
export function rememberOwned(tokens) {
  write(OWNED, JSON.stringify([...new Set([...ownedTokens(), ...tokens])]))
}
