// Persistencia del estado de kargo, igual que konnect:
// - Local / disco persistente: SQLite (tabla app_state, una fila con todo el estado).
// - Render sin disco: el estado vive en memoria y se respalda en Vercel Blob
//   (BLOB_READ_WRITE_TOKEN); al arrancar se recupera de ahí.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_SQLITE = path.join(HERE, '..', 'data', 'kargo.db')
const BLOB_PATHNAME = 'kargo-db-state/state.json'

const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN || ''
export const persistenceMode = () => (blobToken() ? 'blob' : 'sqlite')

// Documento guardado: { version, state }
let doc = null
let sqlite = null
let flushTimer = null

async function openSqlite() {
  const { default: Database } = await import('better-sqlite3')
  const file = process.env.KARGO_SQLITE_PATH || DEFAULT_SQLITE
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new Database(file)
  if (file !== ':memory:') db.pragma('journal_mode = WAL')
  db.exec('CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL)')
  return db
}

// El almacén de Blob es privado: se lee con get() y el token (sin caché, para traer lo último)
async function readBlob() {
  const { get } = await import('@vercel/blob')
  const r = await get(BLOB_PATHNAME, { access: 'private', useCache: false, token: blobToken() })
  if (!r || r.statusCode !== 200) return null
  return JSON.parse(await new Response(r.stream).text())
}

export async function flushBlob() {
  if (!blobToken() || !doc) return
  const { put } = await import('@vercel/blob')
  await put(BLOB_PATHNAME, JSON.stringify(doc), { access: 'private', addRandomSuffix: false, allowOverwrite: true, token: blobToken() })
}

function scheduleBlobFlush() {
  clearTimeout(flushTimer)
  flushTimer = setTimeout(() => flushBlob().catch((e) => console.error('[kargo] respaldo en Blob falló:', e.message)), 800)
}

/** Carga el estado guardado; si no hay ninguno, usa makeInitial(). */
export async function init(makeInitial) {
  if (blobToken()) {
    // Si la lectura falla, no se arranca: crear datos nuevos pisaría el respaldo existente
    try { doc = await readBlob() } catch (e) { throw new Error(`No se pudo leer el respaldo de Vercel Blob: ${e.message}`) }
    if (!doc) { doc = { version: 1, state: makeInitial() }; await flushBlob() }
    console.log(`[kargo] datos en memoria con respaldo en Vercel Blob (versión ${doc.version})`)
    return
  }
  sqlite = await openSqlite()
  const row = sqlite.prepare('SELECT payload FROM app_state WHERE id = 1').get()
  doc = row ? JSON.parse(row.payload) : { version: 1, state: makeInitial() }
  if (!row) sqlite.prepare('INSERT INTO app_state (id, payload) VALUES (1, ?)').run(JSON.stringify(doc))
  if (process.env.RENDER && !process.env.KARGO_SQLITE_PATH) {
    console.warn('[kargo] Render sin BLOB_READ_WRITE_TOKEN ni disco: la base SQLite se borra en cada despliegue o reinicio.')
  }
  console.log(`[kargo] datos en SQLite (versión ${doc.version})`)
}

export const current = () => doc

export function save(state) {
  doc = { version: doc.version + 1, state }
  if (sqlite) sqlite.prepare('INSERT OR REPLACE INTO app_state (id, payload) VALUES (1, ?)').run(JSON.stringify(doc))
  else scheduleBlobFlush()
  return doc
}
