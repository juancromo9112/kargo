// API de kargo: login y estado compartido (envíos, manifiestos, usuarios, configuración…).
// Mismo enfoque que konnect: Express + SQLite, con respaldo en Vercel Blob en Render.
import express from 'express'
import cors from 'cors'
import * as db from './db.js'
import { checkPassword, makeToken, readToken } from './auth.js'
import { initialState, publicState, mergeIncoming } from './state.js'

const PORT = Number(process.env.PORT) || 3003
const origins = (process.env.KARGO_CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)

await db.init(initialState)

const app = express()
app.use(cors({ origin: origins.length ? origins : '*' }))
app.use(express.json({ limit: '15mb' }))

app.get('/api/health', (req, res) => {
  res.json({ ok: true, version: db.current().version, persistence: db.persistenceMode() })
})

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {}
  const user = db.current().state.users.find((u) => u.username === String(username || '').trim().toLowerCase())
  if (!user || !checkPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' })
  }
  const { passwordHash, ...safe } = user
  res.json({ token: makeToken(user.id), user: safe })
})

// Todo lo demás requiere sesión
function auth(req, res, next) {
  const uid = readToken(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''))
  const user = uid && db.current().state.users.find((u) => u.id === uid)
  if (!user) return res.status(401).json({ error: 'Sesión vencida. Vuelve a iniciar sesión.' })
  req.user = user
  next()
}

app.get('/api/state', auth, (req, res) => {
  const { version, state } = db.current()
  res.json({ version, state: publicState(state) })
})

// Guarda el estado completo. baseVersion evita pisar cambios de otro usuario:
// si alguien guardó antes, responde 409 con el estado actual.
app.put('/api/state', auth, (req, res) => {
  const { baseVersion, state } = req.body || {}
  if (!state || !Array.isArray(state.users)) return res.status(400).json({ error: 'Estado inválido.' })
  const cur = db.current()
  if (baseVersion !== cur.version) {
    return res.status(409).json({ error: 'Otro usuario guardó cambios antes.', version: cur.version, state: publicState(cur.state) })
  }
  const next = mergeIncoming(state, cur.state)
  if (!next.users.some((u) => u.id === req.user.id)) return res.status(400).json({ error: 'No puedes eliminar tu propio usuario.' })
  const saved = db.save(next)
  res.json({ version: saved.version })
})

app.use((err, req, res, next) => {
  console.error('[kargo]', err)
  res.status(err.status || 500).json({ error: err.type === 'entity.too.large' ? 'Datos demasiado grandes.' : 'Error del servidor.' })
})

const server = app.listen(PORT, () => console.log(`[kargo] API en http://localhost:${PORT}`))

// Render detiene el servicio con SIGTERM: guardar el respaldo antes de salir
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.close()
    db.flushBlob().catch((e) => console.error('[kargo] respaldo final falló:', e.message)).finally(() => process.exit(0))
  })
}
