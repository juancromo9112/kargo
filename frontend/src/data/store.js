// Almacén de datos de práctica. Todo vive en localStorage del navegador:
// no hay conexión con el sistema real. «Restablecer datos» vuelve al estado inicial.
import { useSyncExternalStore } from 'react'
import { seed, ALL_PRIVILEGES, LEGACY_PRIVILEGES, MIGRATION_PRIVILEGES } from './seed.js'

const KEY = 'kargo-sandbox-v1'
let state = load()
const listeners = new Set()

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw)
      // Datos guardados antes del vínculo con konnect
      if (!s.konnect) s.konnect = seed().konnect
      // Roles con los privilegios antiguos (uno por menú) → privilegios de kargo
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
      return s
    }
  } catch (e) { /* sin almacenamiento */ }
  return seed()
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch (e) { /* lleno o privado */ }
}

export function getState() { return state }

export function setState(updater, audit) {
  const next = typeof updater === 'function' ? updater(state) : updater
  state = { ...state, ...next }
  if (audit) {
    const u = state.session
    state.audit = [{
      id: uid(), user: u ? u.name : 'Sistema', at: new Date().toISOString(), ip: '127.0.0.1',
      module: audit.module, action: audit.action, record: audit.record || '-',
      before: audit.before || '-', after: audit.after || '-'
    }, ...state.audit].slice(0, 500)
  }
  persist()
  listeners.forEach((l) => l())
}

export function resetData() {
  const session = state.session
  state = { ...seed(), session }
  persist()
  listeners.forEach((l) => l())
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
  const row = series.find((x) => x.branchId === branchId && x.docType === docType && x.active)
  if (!row) return { series, number: null }
  const number = docType === 'Manifiesto'
    ? `${row.serie}-${String(row.next).padStart(10, '0')}`
    : `${row.serie}-${row.next}`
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
