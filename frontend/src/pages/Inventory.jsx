import { useState } from 'react'
import { useStore, setState, fmtDateTime, branchName, localYmd } from '../data/store.js'
import { SHIPMENT_STATES } from '../data/seed.js'
import { DataTable, Field, Select, Modal, toast } from '../components/ui.jsx'
import ShipmentDetail from '../components/ShipmentDetail.jsx'

export const inRange = (iso, from, to) => {
  const d = localYmd(iso)
  return (!from || d >= from) && (!to || d <= to)
}
export const matches = (x, q) => {
  if (!q) return true
  const t = q.toLowerCase()
  return [x.code, x.docNumber, x.sender.name, x.sender.doc, x.receiver.name, x.receiver.doc].some((v) => v && v.toLowerCase().includes(t))
}

const ICO = {
  search: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.6-4.6" /></svg>,
  pin: <svg width="11" height="13" viewBox="0 0 24 28" fill="currentColor"><path d="M12 0a10 10 0 0 0-10 10c0 7.5 10 18 10 18s10-10.5 10-18A10 10 0 0 0 12 0Zm0 14a4 4 0 1 1 0-8 4 4 0 0 1 0 8Z" /></svg>,
  cal: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
}
// "S/ 15" o "S/ 12.50", como en el sistema real
const soles = (n) => `S/ ${Number(n || 0) % 1 ? Number(n).toFixed(2) : Number(n || 0)}`

export default function Inventory() {
  const s = useStore()
  const me = s.session
  const today = localYmd()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [applied, setApplied] = useState({ q: '', status: '', from: today, to: today })
  const [view, setView] = useState(null)
  const [cancel, setCancel] = useState(null)
  const [reason, setReason] = useState('')

  const rows = s.shipments.filter((x) => x.originBranchId === me.branchId &&
    matches(x, applied.q) && (!applied.status || x.status === applied.status) && inRange(x.createdAt, applied.from, applied.to))

  const doCancel = () => {
    if (!reason.trim()) { toast('Indica el motivo de la anulación', 'err'); return }
    setState((st) => ({ shipments: st.shipments.map((x) => x.code === cancel.code ? { ...x, status: 'Anulado', cancelReason: reason, cancelledAt: new Date().toISOString(), cancelledBy: me.name } : x) }),
      { module: 'Envíos', action: 'Envío anulado', record: `Shipment(${cancel.code})`, before: cancel.status, after: `Anulado: ${reason}` })
    toast(`Envío ${cancel.code} anulado`)
    setCancel(null); setReason('')
  }
  const apply = (patch = {}) => setApplied({ q, status, from, to, ...patch })

  return (
    <>
      <h1 className="h-page">Inventario</h1>
      <div className="card inv">
        <form className="inv-filters" onSubmit={(e) => { e.preventDefault(); apply() }}>
          <div className="inv-search">
            <Field label="Buscar">
              <div className="inv-input">{ICO.search}<input value={q} onChange={(e) => setQ(e.target.value)} /></div>
            </Field>
            <button className="btn orange" type="submit">Buscar</button>
          </div>
          <div className="inv-right">
            <Field label="Estado"><Select value={status} onChange={(v) => { setStatus(v); apply({ status: v }) }} options={SHIPMENT_STATES} placeholder=" " /></Field>
            <Field label="Desde la fecha"><input type="date" value={from} onChange={(e) => { setFrom(e.target.value); apply({ from: e.target.value }) }} /></Field>
            <Field label="Hasta la fecha"><input type="date" value={to} onChange={(e) => { setTo(e.target.value); apply({ to: e.target.value }) }} /></Field>
          </div>
        </form>
        <div className="inv-title">Paquetes confirmados</div>
        <DataTable rows={rows} initialSize={5} columns={[
          { label: 'Codigo', render: (x) => <button className="link" onClick={() => setView(x)}>{x.code}</button> },
          { label: 'Remitente', render: (x) => <span className="up">{x.sender.name}</span> },
          { label: 'Destinatario', render: (x) => <span className="up">{x.receiver.name}</span> },
          { label: 'Destino', render: (x) => <span className="inv-ico">{ICO.pin}{branchName(s, x.destBranchId)}</span> },
          { label: 'Estado', key: 'status' },
          { label: 'Tipo De Pago', render: (x) => x.paid ? 'Pagado' : 'Cobro A Destino' },
          { label: 'Total', render: (x) => soles(x.total) },
          { label: 'Fecha', render: (x) => <span className="inv-ico">{ICO.cal}{fmtDateTime(x.createdAt)}</span> },
          { label: 'Emitido Por', key: 'createdBy' }
        ]} />
      </div>
      {view && <ShipmentDetail shipment={view} onClose={() => setView(null)} onCancel={(x) => setCancel(x)} />}
      {cancel && (
        <Modal title={`Anular ${cancel.code}`} onClose={() => setCancel(null)} footer={<>
          <button className="btn ghost" onClick={() => setCancel(null)}>Cancelar</button>
          <button className="btn red" onClick={doCancel}>Anular envío</button>
        </>}>
          <p>Solo se pueden anular envíos que siguen en origen y no están en un manifiesto.</p>
          <Field label="Motivo" required><textarea rows="3" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </Modal>
      )}
    </>
  )
}
