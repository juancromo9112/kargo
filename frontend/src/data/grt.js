/*
  Nuevo flujo de generación de envíos. Funciona si, y solo si, están deshabilitados los dos permisos de System Configuration:
  «Allow new Manifest creation flow while creating shipment» y «Allow to skip GRT Generation».
  Cada envío se crea para un tipo de servicio:
  - Bus: sin GRT. El servicio se asigna después, en Nuevo Manifiesto.
  - Carguero: la GRT tampoco se crea con el comprobante. Al dar clic en «Generar Manifiesto», sus GRT se generan de a
    pocas y se van enviando al facturador; con todas generadas, el manifiesto queda En ruta.
  Lo pendiente se lee siempre de los datos guardados: si se recarga la página, continúa donde quedó.
*/
import { getState, setState, takeCorrelative, uid } from './store.js'

export const BUS = 'Bus'
export const CARGO = 'Carguero'
const MAX_ATTEMPTS = 3
const TICK_MS = 1000
const STEPS = 5 // cada manifiesto se procesa en unas 5 tandas: con servidor, cada tanda es un guardado del estado

/** El flujo no tiene permiso propio: es lo que queda con los dos permisos de manifiesto y GRT deshabilitados. */
export const newFlowOn = (s) => !s.config.newManifestFlow && !s.config.skipGrt
/** «Allow to assign service type during shipment registration»: con el nuevo flujo, el envío se clasifica como Bus o Carguero al crearlo. */
export const serviceTypeOn = (s) => newFlowOn(s) && !!s.config.assignServiceType

const withoutGrt = (st, m) => st.shipments.filter((x) => m.shipmentCodes.includes(x.code) && !x.grtNumber)
const batchOf = (m) => Math.max(1, Math.ceil((m?.shipmentCodes.length || 1) / STEPS))

/** ¿Alcanza la serie GRT de la agencia para n guías? */
export function grtSeriesEnough(st, branchId, n) {
  let series = st.series
  for (let i = 0; i < n; i += 1) {
    const r = takeCorrelative({ ...st, series }, branchId, 'GRT')
    if (!r.number) return false
    series = r.series
  }
  return true
}
export const GRT_SERIES_MSG = 'La agencia no tiene una serie GRT activa con correlativos suficientes. Configúrala en Configuración › Series y Correlativos.'

/** Genera hasta `limit` GRT pendientes del manifiesto y las pone en la cola del facturador. false si faltó la serie. */
export function issueGrts(code, limit = Infinity) {
  const st = getState()
  const m = st.manifests.find((x) => x.code === code)
  if (!m?.grtAuto) return true
  const todo = withoutGrt(st, m).slice(0, limit)
  if (!todo.length) return true
  const at = new Date().toISOString()
  const numbers = {}
  let series = st.series
  for (const x of todo) {
    const r = takeCorrelative({ ...st, series }, m.originBranchId, 'GRT')
    if (!r.number) break
    series = r.series
    numbers[x.code] = r.number
  }
  const done = todo.filter((x) => numbers[x.code])
  const failed = done.length < todo.length
  setState({
    series,
    manifests: st.manifests.map((x) => x.code === code ? { ...x, grtError: failed, ...(failed ? { grtRun: false } : {}) } : x),
    shipments: st.shipments.map((x) => numbers[x.code] ? { ...x, grtNumber: numbers[x.code], grtAt: at } : x),
    invoiceQueue: [...done.map((x) => ({ id: uid(), type: 'GRT', ref: numbers[x.code], client: x.sender.name, status: 'Pendiente', attempts: 0, at, manifest: code, by: m.grtBy })), ...st.invoiceQueue]
  }, done.length ? { module: 'Manifiesto', action: 'GRT generadas', record: `Manifest(${code})`, after: done.map((x) => numbers[x.code]).join(', ') } : undefined)
  return !failed
}

/** Despacha el manifiesto: queda En ruta con sus encomiendas. */
export function dispatchManifest(code) {
  setState((st) => {
    const m = st.manifests.find((x) => x.code === code)
    return {
      manifests: st.manifests.map((x) => x.code === code ? { ...x, status: 'En ruta', dispatchedAt: new Date().toISOString() } : x),
      shipments: st.shipments.map((x) => m.shipmentCodes.includes(x.code) ? { ...x, status: 'En ruta' } : x)
    }
  }, { module: 'Manifiesto', action: 'Manifiesto generado y despachado', record: `Manifest(${code})`, before: 'Creado', after: 'En ruta' })
}

/** «Generar Manifiesto» en Carguero: arranca sus GRT, que trabaja el equipo de quien dio el clic. false si no alcanza la serie. */
export function startGrts(code) {
  const st = getState()
  const m = st.manifests.find((x) => x.code === code)
  if (!grtSeriesEnough(st, m.originBranchId, withoutGrt(st, m).length)) return false
  setState({ manifests: st.manifests.map((x) => x.code === code ? { ...x, grtRun: true, grtBy: st.session.id, grtError: false } : x) })
  return true
}

/** Encomiendas que salen de un manifiesto Carguero: su GRT (vehículo y conductor de ese viaje) ya no vale. */
export function dropGrts(st, m, codes) {
  if (!m.grtAuto) return { patch: {}, invoiceQueue: st.invoiceQueue }
  const refs = new Set(st.shipments.filter((x) => codes.includes(x.code) && x.grtNumber).map((x) => x.grtNumber))
  return {
    patch: { grtNumber: null, grtAt: null },
    invoiceQueue: st.invoiceQueue.map((q) => q.type === 'GRT' && q.manifest === m.code && refs.has(q.ref) ? { ...q, status: 'Anulada' } : q)
  }
}

/** Avance de las GRT de un manifiesto Carguero. */
export function grtProgress(s, m) {
  const refs = new Set(s.shipments.filter((x) => m.shipmentCodes.includes(x.code) && x.grtNumber).map((x) => x.grtNumber))
  const rows = s.invoiceQueue.filter((q) => q.type === 'GRT' && q.manifest === m.code && refs.has(q.ref))
  const n = (st) => rows.filter((q) => q.status === st).length
  return { total: m.shipmentCodes.length, issued: refs.size, sent: n('Aceptado'), failed: n('Error') }
}

// Envío al facturador SIMULADO, igual que en Control de Facturación Electrónica: kargo aún no está conectado a
// FACTO. Al integrarlo, la llamada real va aquí.
const sendToInvoicer = () => Math.random() < 0.8

// Envía una tanda de GRT pendientes. Si una falla se reintenta; al tercer intento queda en Error para
// reenviarla desde Control de Facturación Electrónica.
function sendBatch(me) {
  const st = getState()
  const waiting = st.invoiceQueue.filter((q) => q.manifest && q.by === me.id && q.status === 'Pendiente')
  if (!waiting.length) return
  const first = waiting[waiting.length - 1]
  const ids = new Set(waiting.filter((q) => q.manifest === first.manifest).slice(-batchOf(st.manifests.find((m) => m.code === first.manifest))).map((q) => q.id))
  setState({ invoiceQueue: st.invoiceQueue.map((q) => {
    if (!ids.has(q.id)) return q
    const attempts = q.attempts + 1
    return { ...q, attempts, at: new Date().toISOString(), status: sendToInvoicer(q) ? 'Aceptado' : attempts >= MAX_ATTEMPTS ? 'Error' : 'Pendiente' }
  }) })
}

function tick() {
  const st = getState()
  const me = st.session
  if (!me || (st.remote && st.remote.status !== 'ready')) return
  sendBatch(me)
  // Solo trabaja quien lo generó, para que dos equipos no generen las mismas guías. Ya En ruta, sigue con lo que se agregue
  const m = st.manifests.find((x) => x.grtAuto && !x.grtError && x.grtBy === me.id && x.shipmentCodes.length &&
    (x.status === 'Creado' ? x.grtRun : x.status !== 'Anulado' && withoutGrt(st, x).length))
  if (!m) return
  if (issueGrts(m.code, batchOf(m)) && m.status === 'Creado' && !withoutGrt(getState(), m).length) dispatchManifest(m.code)
}

/** Arranca el trabajo por detrás; devuelve la función que lo detiene. */
export function startGrtWorker() {
  const t = setInterval(tick, TICK_MS)
  return () => clearInterval(t)
}
