import { useState } from 'react'
import { setState, getState, localYmd, uid, branchName, can, useStore, money } from '../data/store.js'
import { Modal, Field, Select, toast } from './ui.jsx'
import { ACCOUNT_DEFAULTS } from '../pages/Admin.jsx'

/*
  Apertura y cierre de caja (counter).
  - Las cajas se configuran en Configuración › Counter Configuration y cada una tiene un usuario asignado.
  - Al entrar, el usuario elige su caja y confirma: la caja arranca en cero desde esa hora.
  - Cuenta todo lo que el usuario hace hasta que la cierra (o hasta las 23:59 de ese día, si quedó abierta).
  Cada apertura se guarda en state.counterSessions.
*/

// Cajas activas asignadas al usuario
export const myCounters = (s, userId) => (s.counters || []).filter((c) => c.userId === userId && c.status === 'Activo')
// Caja abierta del usuario (sin cerrar)
export const openCounterOf = (s, userId) => (s.counterSessions || []).find((c) => c.userId === userId && !c.closedAt)
// Fin del día local de una fecha ISO (23:59:59.999)
export const endOfDay = (iso) => { const d = new Date(iso); d.setHours(23, 59, 59, 999); return d.toISOString() }

// Una caja que quedó abierta de un día anterior se cierra a las 23:59 de ese día
export function closeStaleCounters(userId) {
  const st = getState()
  const today = localYmd()
  const stale = (st.counterSessions || []).filter((c) => c.userId === userId && !c.closedAt && localYmd(c.openedAt) < today)
  if (!stale.length) return
  const ids = new Set(stale.map((c) => c.id))
  setState((s) => ({ counterSessions: s.counterSessions.map((c) => ids.has(c.id) ? { ...c, closedAt: endOfDay(c.openedAt), closedBy: 'Cierre automático' } : c) }),
    { module: 'Caja', action: 'Caja cerrada automáticamente', record: stale.map((c) => `Counter(${c.counterName})`).join(', '), after: 'Cierre al final del día' })
}

export function closeCounter(session, userName) {
  const at = new Date().toISOString()
  setState((s) => ({ counterSessions: (s.counterSessions || []).map((c) => c.id === session.id ? { ...c, closedAt: at, closedBy: userName } : c) }),
    { module: 'Caja', action: 'Caja cerrada', record: `Counter(${session.counterName})`, before: 'Abierta', after: 'Cerrada' })
  toast(`${session.counterName} cerrada`)
}

// ¿Hay que pedir abrir caja? Solo si tiene cajas asignadas (o su rol obliga a abrir caja) y no tiene una abierta hoy
export function needsCounter(s) {
  const me = s.session
  if (!me) return false
  const open = openCounterOf(s, me.id)
  if (open && localYmd(open.openedAt) === localYmd()) return false
  return myCounters(s, me.id).length > 0 || can(s, 'Force Counter Login')
}

export function OpenCounterModal({ onClose }) {
  const s = useStore()
  const me = s.session
  const list = myCounters(s, me.id)
  const [counterId, setCounterId] = useState(list.length === 1 ? list[0].id : '')
  const forced = can(s, 'Force Counter Login') && list.length > 0 // sin caja asignada no se bloquea
  const counter = list.find((c) => c.id === counterId)

  const confirm = () => {
    if (!counter) { toast('Selecciona tu caja', 'err'); return }
    closeStaleCounters(me.id)
    const session = {
      id: uid(), counterId: counter.id, counterName: counter.name, pos: counter.pos || '',
      userId: me.id, userName: me.name, branchId: counter.branchId || me.branchId,
      openedAt: new Date().toISOString(), closedAt: null, closedBy: null
    }
    setState((st) => ({ counterSessions: [...(st.counterSessions || []), session] }),
      { module: 'Caja', action: 'Caja abierta', record: `Counter(${counter.name})`, after: 'S/ 0.00' })
    toast(`${counter.name} abierta en S/ 0.00`)
    onClose()
  }

  return (
    <Modal title="Abrir caja" width={710} onClose={forced ? () => {} : onClose} footer={<>
      {!forced && <button className="btn ghost" onClick={onClose}>Más tarde</button>}
      <button className="btn red" onClick={confirm} disabled={!counter}>Confirmar apertura</button>
    </>}>
      {list.length === 0 ? (
        <p className="oc-empty">No tienes una caja asignada. Pide a un administrador que te asigne una en Configuración › Counter Configuration.</p>
      ) : (
        <>
          <p className="muted oc-intro">Selecciona la caja asignada a tu usuario. La caja empieza en cero y acumula lo que cobres hasta el cierre del día.</p>
          <Field label="Caja" required>
            <Select value={counterId} onChange={setCounterId} options={list.map((c) => ({ value: c.id, label: c.name }))} placeholder="Seleccionar" />
          </Field>
          {counter && (
            <dl className="oc-info">
              <dt>Sucursal</dt><dd>{branchName(s, counter.branchId)}</dd>
              <dt>Punto de venta</dt><dd>{counter.pos || '-'}</dd>
              <dt>Usuario</dt><dd>{me.name}</dd>
              <dt>Monto inicial</dt><dd>S/ 0.00</dd>
            </dl>
          )}
        </>
      )}
    </Modal>
  )
}

/* ---------- Comprobante de cierre de caja ---------- */
// Número de la apertura: correlativo global de 10 dígitos y n.º de apertura del usuario
const counterNumbers = (s, session) => {
  const all = [...(s.counterSessions || [])].sort((a, b) => a.openedAt.localeCompare(b.openedAt))
  const n = all.findIndex((c) => c.id === session.id) + 1
  const mine = all.filter((c) => c.userId === session.userId).findIndex((c) => c.id === session.id) + 1
  return { tx: String(n).padStart(10, '0'), user: mine }
}

// Lo que acumuló la caja entre la apertura y el cierre (o ahora, si sigue abierta)
export function counterSummary(s, session, until = session.closedAt || new Date().toISOString()) {
  const name = session.userName
  const inside = (iso) => !!iso && iso >= session.openedAt && iso <= until
  const created = (s.shipments || []).filter((x) => x.createdBy === name && inside(x.createdAt))
  const active = created.filter((x) => x.status !== 'Anulado')
  // Una «Por pagar» cobrada después ya cambió su tipo de pago: en origen sigue contando como «Por pagar»
  const originType = (x) => (x.collectedAt || x.paymentType === 'Por pagar') ? 'Por pagar' : x.paymentType
  const collected = (s.shipments || []).filter((x) => x.collectedAt && x.deliveredBy === name && inside(x.collectedAt))
  const delivered = (s.shipments || []).filter((x) => x.deliveredBy === name && inside(x.deliveredAt))
  const cancelled = (s.shipments || []).filter((x) => x.status === 'Anulado' && (x.cancelledBy || x.createdBy) === name && inside(x.cancelledAt || x.createdAt))
  // Gastos e ingresos guardan solo la fecha: cuentan los del usuario en el día de la apertura
  const txs = (s.transactions || []).filter((t) => t.user === name && t.status !== 'Anulado' && t.date === localYmd(session.openedAt))
  const PT = ['Efectivo', 'Tarjeta', 'Por pagar', 'Yape', 'Transferencia', 'Plin']
  const types = [...new Set([...PT, ...active.map(originType), ...collected.map((x) => x.paymentType)])]
  const sum = (l) => l.reduce((a, x) => a + (+x.total || +x.amount || 0), 0)
  const group = (list, typeOf) => Object.fromEntries(types.map((t) => { const l = list.filter((x) => typeOf(x) === t); return [t, { n: l.length, amount: sum(l) }] }))
  const A = group(active, originType)
  const B = group(collected, (x) => x.paymentType)
  const subA = types.filter((t) => t !== 'Por pagar').reduce((a, t) => a + A[t].amount, 0)
  const subB = types.reduce((a, t) => a + B[t].amount, 0)
  const gastos = txs.filter((t) => t.kind === 'Gasto'), ingresos = txs.filter((t) => t.kind === 'Ingreso')
  const D = Object.fromEntries(types.map((t) => [t, { n: A[t].n + B[t].n, amount: A[t].amount + B[t].amount }]))
  const cashMoves = sum(ingresos.filter((t) => t.paymentType === 'Efectivo')) - sum(gastos.filter((t) => t.paymentType === 'Efectivo'))
  return {
    types, A, B, D, subA, subB, processed: active.length, delivered: delivered.length,
    gastos: { n: gastos.length, amount: sum(gastos) }, ingresos: { n: ingresos.length, amount: sum(ingresos) },
    cancelled: { n: cancelled.length, amount: sum(cancelled) },
    totalTx: subA + subB, toDeposit: (D.Efectivo?.amount || 0) + cashMoves
  }
}

const fmtStamp = (iso) => {
  const d = new Date(iso)
  return `${d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}`
}

function RLine({ label, n, amount, strong, big }) {
  return (
    <p className={`row between${strong ? ' cr-strong' : ''}${big ? ' big' : ''}`}>
      <span>{label}</span>
      <span>{n !== undefined && <small className="cr-n">({n})</small>}{amount !== undefined && money(amount)}</span>
    </p>
  )
}

// Comprobante de cierre: al pulsar «Cerrar caja» se ve con Cierre «—»; al confirmar queda la hora de cierre y se puede imprimir
export function CounterCloseModal({ session, onClose }) {
  const s = useStore()
  const me = s.session
  const live = (s.counterSessions || []).find((c) => c.id === session.id) || session
  const closed = !!live.closedAt
  const r = counterSummary(s, live)
  const num = counterNumbers(s, live)
  const confirmClose = () => closeCounter(live, me.name)
  const co = { ...ACCOUNT_DEFAULTS, ...s.company }
  // Mismo formato que el ticket impreso de la encomienda (ticketera térmica de 80 mm)
  return (
    <Modal title={closed ? 'Caja cerrada' : 'Cerrar caja'} width={420} footerCenter onClose={onClose} footer={closed ? <>
      <button className="btn ghost" onClick={onClose}>Cerrar</button>
      <button className="btn orange" onClick={() => window.print()}>Imprimir</button>
    </> : <>
      <button className="btn ghost" onClick={onClose}>Cancelar</button>
      <button className="btn red" onClick={confirmClose}>Confirmar cierre</button>
    </>}>
      <style>{'@media print { @page { size: 80mm 297mm; margin: 3mm; } }'}</style>
      <div className="ticket mp print-area cr-ticket">
        <section className="mp-page tk-page">
          <h3>{co.operatorName || co.name}</h3>
          {co.ruc && <p className="c">RUC: {co.ruc}</p>}
          {co.address && <p className="c">Dirección: {co.address}</p>}
          <div className="tk-doc">
            <p>COMPROBANTE DE CIERRE DE CAJA</p>
            <p className="tk-doc-n">{num.tx}</p>
          </div>
          <p><b>Sucursal:</b> {branchName(s, live.branchId)}</p>
          <p><b>Usuario:</b> {live.userName}</p>
          <p><b>Caja:</b> {live.counterName}{live.pos ? ` · ${live.pos}` : ''}</p>
          <p><b>ID de transacción de caja:</b> {num.tx}</p>
          <p><b>ID de caja del usuario:</b> {num.user}</p>
          <p><b>Apertura:</b> {fmtStamp(live.openedAt)}</p>
          <p><b>Cierre:</b> {closed ? fmtStamp(live.closedAt) : '—'}</p>
          <hr />
          <p className="tk-sec">A. Ingresos por envíos creados (Pagados en Origen)</p>
          <RLine label="Envíos Procesados" n={r.processed} strong />
          {r.types.map((t) => <RLine key={t} label={t} n={r.A[t].n} amount={r.A[t].amount} />)}
          <RLine label="Sub Total" amount={r.subA} strong />
          <hr />
          <p className="tk-sec">B. Ingresos por entregas en destino</p>
          <RLine label="Envíos Entregados" n={r.delivered} strong />
          {r.types.filter((t) => t !== 'Por pagar').map((t) => <RLine key={t} label={t} n={r.B[t].n} amount={r.B[t].amount} />)}
          <RLine label="Sub Total" amount={r.subB} strong />
          <hr />
          <p className="tk-sec">C. Gastos e ingresos</p>
          <RLine label="Gastos" n={r.gastos.n} amount={r.gastos.amount} />
          <RLine label="Ingresos" n={r.ingresos.n} amount={r.ingresos.amount} />
          <RLine label="Total" amount={r.ingresos.amount - r.gastos.amount} strong />
          <hr />
          <p className="tk-sec">D. Totales consolidados del sistema</p>
          {r.types.map((t) => <RLine key={t} label={`Total esperado ${t}`} n={r.D[t].n} amount={r.D[t].amount} />)}
          <hr />
          <p className="tk-sec">E. Cancelaciones</p>
          <RLine label="Cancelación" n={r.cancelled.n} amount={r.cancelled.amount} />
          <hr />
          <RLine label="Monto total de transacciones" amount={r.totalTx} strong />
          <RLine label="Total a depositar (efectivo)" amount={r.toDeposit} big />
        </section>
      </div>
    </Modal>
  )
}
