// Contraseñas con scrypt y tokens firmados (HMAC), sin dependencias externas.
import crypto from 'node:crypto'

const SECRET = process.env.KARGO_SECRET || crypto.randomBytes(32).toString('hex')
if (!process.env.KARGO_SECRET) console.warn('[kargo] KARGO_SECRET no definido: las sesiones se cierran al reiniciar el servidor.')
const TOKEN_HOURS = 12

export function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex')
  return `scrypt$${salt}$${crypto.scryptSync(String(plain), salt, 32).toString('hex')}`
}

export function checkPassword(plain, stored) {
  const [kind, salt, hash] = String(stored || '').split('$')
  if (kind !== 'scrypt' || !salt || !hash) return false
  const got = crypto.scryptSync(String(plain), salt, 32)
  const want = Buffer.from(hash, 'hex')
  return got.length === want.length && crypto.timingSafeEqual(got, want)
}

const b64 = (s) => Buffer.from(s).toString('base64url')
const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url')

export function makeToken(userId) {
  const body = b64(JSON.stringify({ uid: userId, exp: Date.now() + TOKEN_HOURS * 3600e3 }))
  return `${body}.${sign(body)}`
}

/** Devuelve el id de usuario del token, o null si no es válido o expiró. */
export function readToken(token) {
  const [body, mac] = String(token || '').split('.')
  if (!body || !mac) return null
  const want = sign(body)
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null
  try {
    const { uid, exp } = JSON.parse(Buffer.from(body, 'base64url').toString())
    return exp > Date.now() ? uid : null
  } catch { return null }
}
