import { SUPABASE_KEY, SUPABASE_URL } from '../config.js'
import { createClient } from '../vendor/supabase.js'
import { rememberOwned, visitorSecret } from './store.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { detectSessionInUrl: false, storageKey: 'emballe:session' },
})

const MESSAGES = {
  invalid_credentials: 'E-mail ou mot de passe incorrect.',
  user_already_exists: 'Un compte existe déjà avec cet e-mail. Connectez-vous.',
  email_exists: 'Un compte existe déjà avec cet e-mail. Connectez-vous.',
  weak_password: 'Choisissez un mot de passe plus long ou moins courant (10 caractères minimum).',
  email_address_invalid: 'Cette adresse e-mail ne semble pas valide.',
  validation_failed: 'Vérifiez l’adresse e-mail et le mot de passe.',
  over_request_rate_limit: 'Trop d’essais à la suite. Patientez quelques minutes.',
  TOO_MANY_LISTS: 'Vous avez atteint le maximum de 50 listes. Supprimez-en une pour continuer.',
  TOO_MANY_ITEMS: 'Cette liste a atteint le maximum de 300 cadeaux.',
  ENDS_AT_PAST: 'La date de fin doit être dans le futur.',
  ENDS_AT_LOCKED: 'La liste a déjà été ouverte : sa date de fin ne peut plus changer.',
}

function check({ data, error }) {
  if (!error) return data
  console.error(error)
  throw new Error(
    MESSAGES[error.code] ?? MESSAGES[error.message] ??
      'Connexion impossible pour le moment. Vérifiez votre réseau puis réessayez.',
  )
}

// Compte
export const onSession = (callback) => {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session))
  return () => data.subscription.unsubscribe()
}
export const signIn = async (email, password) => check(await supabase.auth.signInWithPassword({ email, password }))
export const signUp = async (email, password, firstName) =>
  check(await supabase.auth.signUp({ email, password, options: { data: { first_name: firstName } } }))
export const signOut = () => supabase.auth.signOut({ scope: 'local' })

// Listes du créateur
const known = new Map()
/** Ce qu'on sait déjà d'une liste, pour afficher son en-tête sans attendre. */
export const knownList = (id) => known.get(id)
export async function myLists() {
  const lists = check(
    await supabase.from('wishlists').select('*, items(count)').is('items.removed_at', null).order('created_at', { ascending: false }),
  )
  rememberOwned(lists.map((l) => l.share_token))
  lists.forEach((l) => known.set(l.id, l))
  return lists
}
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export async function getList(id) {
  if (!UUID.test(id)) return null
  const list = check(await supabase.from('wishlists').select('*, items(*)').eq('id', id).order('created_at', { referencedTable: 'items' }).maybeSingle())
  if (list) rememberOwned([list.share_token])
  return list
}
export const createList = async (values) => check(await supabase.from('wishlists').insert(values).select().single())
export const updateList = async (id, values) => check(await supabase.from('wishlists').update(values).eq('id', id).select().single())
export async function deleteList(id) {
  check(await supabase.from('wishlists').delete().eq('id', id))
  known.delete(id)
}
export const revealList = async (id) => check(await supabase.rpc('reveal_wishlist', { p_id: id }))
export const copyRemaining = async (id, title) => check(await supabase.rpc('copy_remaining', { p_id: id, p_title: title }))

// Cadeaux
export const createItem = async (values) => check(await supabase.from('items').insert(values).select().single())
export const updateItem = async (id, values) => check(await supabase.from('items').update(values).eq('id', id).select().single())
export const removeItem = async (id) => check(await supabase.from('items').update({ removed_at: new Date().toISOString() }).eq('id', id).select('id').single())
export async function readProduct(url) {
  // Depuis Paris : sinon certaines boutiques masquent les prix aux visiteurs hors d'Europe.
  const { data, error } = await supabase.functions.invoke('product-preview', { body: { url }, region: 'eu-west-3' })
  if (error) {
    console.error(error)
    return { found: false, reason: 'unreachable', images: [] }
  }
  return data
}

// Invités
export const getShared = async (token) =>
  check(await supabase.rpc('get_shared_wishlist', { p_token: token, p_visitor: visitorSecret(token) }))
export const claimItem = async (token, id) =>
  check(await supabase.rpc('claim_item', { p_token: token, p_item: id, p_visitor: visitorSecret(token) }))
export const releaseItem = async (token, id) =>
  check(await supabase.rpc('release_item', { p_token: token, p_item: id, p_visitor: visitorSecret(token) }))
