// Almacén de datos de kargo.
// - Sin VITE_API_URL: todo vive en el localStorage del navegador (modo práctica local).
// - Con VITE_API_URL: los datos son compartidos y viven en el backend de kargo
//   (backend/). El navegador guarda solo su sesión; cada cambio se envía a la API.
import { useSyncExternalStore } from 'react'
import { seed, ALL_PRIVILEGES, LEGACY_PRIVILEGES, MIGRATION_PRIVILEGES } from './seed.js'

const KEY = 'kargo-sandbox-v1'
const SESSION_KEY = 'kargo-session'
export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')
export const remote = !!API_URL

let version = 0          // versión del estado en el servidor
let saveTimer = null
let saving = null        // guardado en curso
let dirty = false        // cambios locales aún no enviados
const listeners = new Set()
let state = load()

/** Ajustes a datos guardados con versiones anteriores de kargo. */
/*
  Clientes: una ficha por documento (tipo + número) con nombre, teléfono y dirección.
  Se alimenta sola con cada encomienda (remitente, destinatario, cliente de factura) y se edita en Configuración › Clientes.
*/
export function customerKey(p) { return `${p.idType || 'DNI'}|${String(p.doc || '').trim()}` }
export function upsertCustomers(list = [], people = [], at = new Date().toISOString()) {
  const map = new Map(list.map((c) => [customerKey(c), c]))
  for (const p of people) {
    if (!p || !String(p.doc || '').trim() || !String(p.name || '').trim()) continue
    const k = customerKey(p)
    const old = map.get(k)
    map.set(k, {
      id: old?.id || `cu-${Math.random().toString(36).slice(2, 10)}`,
      idType: p.idType || 'DNI', doc: String(p.doc).trim(), name: p.name.trim(),
      phone: p.phone || old?.phone || '', address: p.address || old?.address || '',
      shipments: (old?.shipments || 0) + 1, lastAt: !old?.lastAt || at > old.lastAt ? at : old.lastAt, createdAt: old?.createdAt || at
    })
  }
  return [...map.values()]
}
export function findCustomer(s, doc, idType) {
  const d = String(doc || '').trim()
  if (!d) return null
  return (s.customers || []).find((c) => c.doc === d && (!idType || c.idType === idType)) || (s.customers || []).find((c) => c.doc === d) || null
}

function migrate(s) {
  if (!s.konnect) s.konnect = seed().konnect
  // «Sincronizando» es de la sesión, no un dato: si quedó guardado (recarga o conflicto a mitad), se limpia
  if (s.konnect.syncing) s.konnect = { ...s.konnect, syncing: false }
  // La empresa de práctica se llama KUPOS PERU SAC: datos guardados con el nombre demo anterior se actualizan
  const OLD_CO = /^empresa demo de transportes( sac)?$/i
  if (s.company && (OLD_CO.test(s.company.operatorName || '') || OLD_CO.test(s.company.name || ''))) {
    s.company = { ...s.company, name: OLD_CO.test(s.company.name || '') ? 'KUPOS PERU SAC' : s.company.name, ...(OLD_CO.test(s.company.operatorName || '') ? { operatorName: 'KUPOS PERU SAC' } : {}) }
  }
  s.roles = (s.roles || []).map((r) => r.privileges.some((p) => LEGACY_PRIVILEGES[p])
    ? { ...r, privileges: r.id === 'r1' ? [...ALL_PRIVILEGES] : [...new Set(r.privileges.flatMap((p) => LEGACY_PRIVILEGES[p] || (ALL_PRIVILEGES.includes(p) ? [p] : [])))] }
    : r)
  // Datos guardados antes de la sección Migración: una sola vez, se dan sus privilegios
  // (Admin: ver e importar; Vendedor y Branch Manager: ver y entregar)
  if (!s.migrated) {
    s.migrated = []
    s.migrationBatches = []
    const add = { r1: MIGRATION_PRIVILEGES, r2: ['Show Migration Tab'], r3: ['Show Migration Tab'] }
    s.roles = s.roles.map((r) => add[r.id] ? { ...r, privileges: [...new Set([...r.privileges, ...add[r.id]])] } : r)
  }
  // Sección kargo app (una sola vez): el Admin recibe su privilegio
  if (!(s.flags || {}).kargoApp) {
    s.roles = (s.roles || []).map((r) => r.id === 'r1' ? { ...r, privileges: [...new Set([...r.privileges, 'Show kargo app Tab'])] } : r)
    s.flags = { ...(s.flags || {}), kargoApp: true }
  }
  // El nuevo flujo de envíos ya no tiene interruptor propio (ver newFlowOn en data/grt.js)
  if (s.config && 'shipmentFlow' in s.config) { const { shipmentFlow, ...config } = s.config; s.config = config }
  // Elegir Bus o Carguero al crear el envío: habilitado mientras no se decida lo contrario
  if (s.config && s.config.assignServiceType === undefined) s.config = { ...s.config, assignServiceType: true }
  // Conductores y Vehículos Cargueros (una sola vez): el Admin recibe sus privilegios
  s.drivers ||= []
  s.cargoVehicles ||= []
  if (!(s.flags || {}).fleet) {
    s.roles = (s.roles || []).map((r) => r.id === 'r1' ? { ...r, privileges: [...new Set([...r.privileges, 'Show Drivers Tab', 'Show Cargo Vehicles Tab'])] } : r)
    s.flags = { ...(s.flags || {}), fleet: true }
  }
  // Rol por defecto «Kargo Officer»: solo la sección kargo app (una sola vez, por si se borra después)
  if (!(s.flags || {}).kargoOfficer) {
    if (!s.roles.some((r) => r.name === 'Kargo Officer')) {
      const id = s.roles.some((r) => r.id === 'r6') ? `r-${Math.random().toString(36).slice(2, 8)}` : 'r6'
      s.roles = [...s.roles, { id, name: 'Kargo Officer', privileges: ['Show kargo app Tab'] }]
    }
    s.flags = { ...(s.flags || {}), kargoOfficer: true }
  }
  // Práctica local: un usuario Kargo Officer que es conductor de los manifiestos de ejemplo
  if (!remote && !(s.flags || {}).kargoDriverUser) {
    const role = s.roles.find((r) => r.name === 'Kargo Officer')
    if (role && !s.users.some((u) => u.username === 'conductor')) {
      s.users = [...s.users, { id: 'u-conductor', name: 'Jorge Huamán (demo)', username: 'conductor', password: 'conductor123', email: '', phone: '-', roleId: role.id, branchId: 'b1' }]
    }
    s.flags = { ...(s.flags || {}), kargoDriverUser: true }
  }
  // Antes de la sección Clientes: se arma la lista con los envíos guardados y se da el privilegio al Admin
  if (!s.customers) {
    s.customers = [...(s.shipments || [])].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .reduce((list, x) => upsertCustomers(list, [x.sender, x.receiver, x.client, ...(x.altReceivers || [])], x.createdAt), [])
    s.roles = (s.roles || []).map((r) => r.id === 'r1' ? { ...r, privileges: [...new Set([...r.privileges, 'Show Customers Tab'])] } : r)
  }
  // Puntos de venta (POS) como lista propia: la primera vez se arman con los POS que ya usan las cajas
  if (!s.posList) {
    const seen = new Map()
    for (const c of s.counters || []) if (c.pos && !seen.has(c.pos)) seen.set(c.pos, { id: `pos-${seen.size + 1}`, name: c.pos, branchId: c.branchId || '', status: 'Activo' })
    s.posList = [...seen.values()]
  }
  return s
}

function load() {
  if (remote) {
    // Hasta cargar del servidor se usa la estructura vacía de los datos de ejemplo
    const base = { ...seed(), users: [], shipments: [], manifests: [], audit: [] }
    const saved = readSession()
    return { ...base, session: saved?.user || null, remote: { status: saved ? 'loading' : 'idle', error: null } }
  }
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return migrate(JSON.parse(raw))
  } catch (e) { /* sin almacenamiento */ }
  return seed()
}

function readSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } catch { return null }
}

const emit = () => listeners.forEach((l) => l())
const notify = (msg, kind = 'err') => import('../components/ui.jsx').then((m) => m.toast(msg, kind))

async function api(path, opts = {}) {
  const token = readSession()?.token
  const r = await fetch(API_URL + path, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...opts.headers }
  })
  const body = await r.json().catch(() => ({}))
  if (r.status === 401 && path !== '/api/auth/login') {
    localStorage.removeItem(SESSION_KEY)
    state = { ...state, session: null, remote: { status: 'idle', error: null } }
    emit()
  }
  if (!r.ok) throw Object.assign(new Error(body.error || `Error ${r.status}`), { status: r.status, body })
  return body
}

/** Lo que se envía al servidor: sin la sesión ni el estado de conexión. */
const forServer = ({ session, remote: _r, ...rest }) => rest

function applyServer(serverState, v) {
  version = v
  state = { ...migrate(serverState), session: state.session, remote: { status: 'ready', error: null } }
  emit()
}

/** Descarga el estado compartido del servidor. */
export async function loadRemote() {
  if (!remote || !readSession()) return
  state = { ...state, remote: { status: 'loading', error: null } }
  emit()
  try {
    const { version: v, state: s } = await api('/api/state')
    applyServer(s, v)
  } catch (e) {
    if (e.status !== 401) { state = { ...state, remote: { status: 'error', error: e.message } }; emit() }
  }
}

/**
  Trae los cambios de otros usuarios sin tapar la pantalla: el estado sigue en «ready», así que no se pierde
  la pestaña abierta ni lo que se esté escribiendo. Si hubo cambios locales mientras se descargaba, se
  descarta la respuesta (ya es vieja) para no pisarlos. Devuelve false si se descartó.
*/
async function refreshRemote() {
  const before = state
  const { version: v, state: s } = await api('/api/state')
  if (state !== before || saving || saveTimer) return false
  if (v !== version) applyServer(s, v)
  return true
}

/** Vuelve a traer los datos (kargo app: deslizar hacia abajo para actualizar).
    Con servidor los descarga de nuevo; en práctica local los relee del almacenamiento. */
export async function reloadData() {
  if (remote) {
    if (state.remote?.status !== 'ready') {
      await loadRemote()
      if (state.remote?.status === 'error') throw new Error(state.remote.error || 'No se pudo actualizar')
      return
    }
    for (let i = 0; i < 3; i++) {
      // Primero se envía lo pendiente, para no perderlo al traer los datos
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; await pushRemote() }
      if (saving) await saving.catch(() => {})
      if (await refreshRemote()) return
    }
    throw new Error('No se pudo actualizar. Inténtalo de nuevo.')
  }
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) { state = migrate(JSON.parse(raw)); emit() }
  } catch (e) { /* sin almacenamiento */ }
}

async function pushRemote() {
  if (saving) { dirty = true; return }
  dirty = false
  const sent = state
  try {
    saving = api('/api/state', { method: 'PUT', body: JSON.stringify({ baseVersion: version, state: forServer(sent) }) })
    const { version: v } = await saving
    version = v
    // Las contraseñas nuevas ya quedaron como hash en el servidor: no se guardan aquí
    if (state.users.some((u) => u.password)) { state = { ...state, users: state.users.map(({ password, ...u }) => u) }; emit() }
  } catch (e) {
    if (e.status === 409) {
      applyServer(e.body.state, e.body.version)
      notify('Otro usuario guardó cambios al mismo tiempo: se cargaron sus datos. Repite tu último cambio.')
    } else if (e.status !== 401) {
      notify(`No se pudo guardar en el servidor: ${e.message}`)
    }
  } finally {
    saving = null
    if (dirty) pushRemote()
  }
}

function persist() {
  if (remote) {
    if (!state.session || state.remote?.status !== 'ready') return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => { saveTimer = null; pushRemote() }, 400)
    return
  }
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch (e) { /* lleno o privado */ }
}

// Al volver a la pestaña se traen los cambios de otros usuarios, por detrás; si falla, se sigue con lo que hay
if (remote && typeof window !== 'undefined') {
  window.addEventListener('focus', () => { if (!saving && !saveTimer && state.remote?.status === 'ready') refreshRemote().catch(() => {}) })
  if (readSession()) loadRemote()
}

export function getState() { return state }

export function setState(updater, audit) {
  const next = typeof updater === 'function' ? updater(state) : updater
  state = { ...state, ...next }
  if (audit) {
    const u = state.session
    state.audit = [{
      id: uid(), user: u ? u.name : 'Sistema', at: new Date().toISOString(), ip: remote ? '-' : '127.0.0.1',
      module: audit.module, action: audit.action, record: audit.record || '-',
      before: audit.before || '-', after: audit.after || '-'
    }, ...state.audit].slice(0, 500)
  }
  persist()
  emit()
}

/** Inicia sesión: contra la API si hay backend, si no con los usuarios locales. */
export async function login(username, password) {
  if (remote) {
    const { token, user } = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: username.trim(), password }) })
    const session = { id: user.id, name: user.name, roleId: user.roleId, branchId: user.branchId }
    localStorage.setItem(SESSION_KEY, JSON.stringify({ token, user: session }))
    state = { ...state, session }
    await loadRemote()
    if (state.remote.status !== 'ready') throw new Error(state.remote.error || 'No se pudo cargar los datos del servidor.')
    return session
  }
  const u = state.users.find((x) => x.username === username.trim() && x.password === password)
  if (!u) throw new Error('Usuario o contraseña incorrectos.')
  return { id: u.id, name: u.name, roleId: u.roleId, branchId: u.branchId }
}

/** Valida usuario y contraseña sin cambiar la sesión abierta (lo usa kargo app). */
export async function checkCredentials(username, password) {
  if (remote) {
    const { user } = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: username.trim(), password }) })
    return { id: user.id, name: user.name, username: user.username, roleId: user.roleId, branchId: user.branchId }
  }
  const u = state.users.find((x) => x.username === username.trim() && x.password === password)
  if (!u) throw new Error('Usuario o contraseña incorrectos.')
  return { id: u.id, name: u.name, username: u.username, roleId: u.roleId, branchId: u.branchId }
}

export async function logout() {
  if (remote) {
    // Enviar lo pendiente (p. ej. el registro de cierre de sesión) antes de borrar el token
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; await pushRemote() }
    if (saving) await saving.catch(() => {})
    localStorage.removeItem(SESSION_KEY)
    state = { ...state, session: null, remote: { status: 'idle', error: null } }
    emit()
    return
  }
  setState({ session: null })
}

/** Vuelve a los datos de ejemplo. Con backend se conservan usuarios y roles. */
export function resetData() {
  const fresh = seed()
  state = remote
    ? { ...fresh, users: state.users, roles: state.roles, session: state.session, remote: state.remote }
    : { ...fresh, session: state.session }
  if (remote) { clearTimeout(saveTimer); saveTimer = null; pushRemote() } else persist()
  emit()
}

export function useStore(selector = (s) => s) {
  return selector(useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, () => state))
}

// ---------- utilidades ----------
export const uid = () => Math.random().toString(36).slice(2, 10)

const hex = (n) => Array.from({ length: n }, () => '0123456789ABCDEF'[Math.floor(Math.random() * 16)]).join('')
const letter = () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]

// CP = pagado en origen, CE = cobro en destino (por pagar)
export const shipmentCode = (porPagar) => `${porPagar ? 'CE' : 'CP'}-${hex(8)}-${letter()}`

export const money = (n) => `S/ ${Number(n || 0).toFixed(2)}`

export const fmtDate = (iso) => {
  if (!iso) return '-'
  const d = new Date(iso)
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
export const fmtDateTime = (iso) => {
  if (!iso) return '-'
  const d = new Date(iso)
  return `${fmtDate(iso)} ${d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })}`
}

export const IGV = 0.18
export const split = (total) => {
  const gravada = total / (1 + IGV)
  return { gravada, igv: total - gravada, total }
}

export const branchById = (s, id) => s.branches.find((b) => b.id === id)
export const branchName = (s, id) => branchById(s, id)?.name || '-'

// Siguiente correlativo de una serie: { serie: 'BB01', next: 15 } → 'BB01-15'
export function takeCorrelative(s, branchId, docType) {
  const series = s.series.map((x) => ({ ...x }))
  // Series del grupo de impresoras del usuario conectado; si no está en ninguno, la de un grupo sin usuarios
  const me = s.session?.id
  const ok = series.filter((x) => x.branchId === branchId && x.docType === docType && x.active && !(x.end && x.next > x.end))
  const row = ok.find((x) => me && (x.userIds || []).includes(me)) || ok.find((x) => !(x.userIds || []).length) || ok[0]
  if (!row) return { series, number: null }
  // Manifiesto: 10 dígitos; CP/CE (código de la encomienda con grupo de impresoras): 8 dígitos
  const pad = { Manifiesto: 10, CP: 8, CE: 8 }[docType]
  const number = pad ? `${row.serie}-${String(row.next).padStart(pad, '0')}` : `${row.serie}-${row.next}`
  row.next += 1
  return { series, number }
}

export const statusClass = (st) => ({
  Origen: 'b-gray', 'En ruta': 'b-blue', Destino: 'b-amber', Entregado: 'b-green', Anulado: 'b-red',
  Creado: 'b-gray', Recibido: 'b-green', 'Recibido parcial': 'b-amber',
  Active: 'b-green', Inactive: 'b-red', Activo: 'b-green', Inactivo: 'b-red',
  Pendiente: 'b-amber', Enviado: 'b-green', Error: 'b-red', Aceptado: 'b-green', Anulada: 'b-red',
  Pending: 'b-amber', Sent: 'b-green'
}[st] || 'b-gray')

// Fecha local AAAA-MM-DD (no UTC: en Lima de noche toISOString ya marca el día siguiente)
export const localYmd = (d = new Date()) => {
  const x = typeof d === 'string' ? new Date(d) : d
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

/** ¿El rol del usuario conectado tiene este privilegio? */
export function can(s, priv) {
  const role = s.session && s.roles.find((r) => r.id === s.session.roleId)
  return !!role && role.privileges.includes(priv)
}
