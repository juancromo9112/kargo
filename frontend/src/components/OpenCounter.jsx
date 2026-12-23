import { useState } from 'react'
import { setState, getState, localYmd, uid, branchName, can, useStore } from '../data/store.js'
import { Modal, Field, Select, toast } from './ui.jsx'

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
    <Modal title="Abrir caja" width={460} onClose={forced ? () => {} : onClose} footer={<>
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
