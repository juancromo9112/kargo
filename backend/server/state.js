// Reglas sobre el estado compartido: contraseñas solo como hash en el servidor,
// nunca se devuelven al navegador; la sesión es de cada navegador y no se guarda.
import { hashPassword } from './auth.js'
import { seed } from './seed.js'

/** Estado inicial: datos de ejemplo con las contraseñas convertidas en hash. */
export function initialState() {
  const s = seed()
  delete s.session
  const adminPass = process.env.KARGO_ADMIN_PASSWORD
  s.users = s.users.map(({ password, ...u }) => ({
    ...u,
    passwordHash: hashPassword(u.username === 'admin' && adminPass ? adminPass : password)
  }))
  return s
}

/** Lo que recibe el navegador: sin hashes ni contraseñas. */
export function publicState(state) {
  const { session, ...rest } = state
  return { ...rest, users: (rest.users || []).map(({ password, passwordHash, ...u }) => u) }
}

/**
 * Une el estado que envía el navegador con el guardado: una contraseña nueva se
 * convierte en hash; si el usuario no trae contraseña, conserva la que tenía.
 */
export function mergeIncoming(incoming, stored) {
  const { session, ...rest } = incoming || {}
  const hashes = new Map((stored.users || []).map((u) => [u.id, u.passwordHash]))
  const users = (rest.users || []).map(({ password, passwordHash, ...u }) => ({
    ...u,
    passwordHash: password ? hashPassword(password) : hashes.get(u.id) || null
  }))
  return { ...rest, users }
}
