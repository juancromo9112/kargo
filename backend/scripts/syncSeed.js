// Copia los datos iniciales del frontend (frontend/src/data/seed.js) al backend.
// El servidor los usa solo la primera vez, cuando la base está vacía.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const from = fileURLToPath(new URL('../../frontend/src/data/seed.js', import.meta.url))
const to = fileURLToPath(new URL('../server/seed.js', import.meta.url))
writeFileSync(to, '// Copia de frontend/src/data/seed.js (npm run sync-seed). No editar aquí.\n' + readFileSync(from, 'utf8'))
console.log('seed.js copiado a backend/server/seed.js')
