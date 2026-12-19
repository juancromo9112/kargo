import { useState } from 'react'
import { useStore, setState, money, fmtDateTime, branchName, localYmd } from '../data/store.js'
import { SHIPMENT_STATES } from '../data/seed.js'
import { Card, DataTable, Field, Select, Badge, Modal, toast } from '../components/ui.jsx'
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

export default function Inventory() {
  const s = useStore()
  const me = s.session
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [applied, setApplied] = useState({ q: '', status: '', from: '', to: '' })
  const [view, setView] = useState(null)
  const [cancel, setCancel] = useState(null)
  const [reason, setReason] = useState('')

  const rows = s.shipments.filter((x) => x.originBranchId === me.branchId &&
    matches(x, applied.q) && (!applied.status || x.status === applied.status) && inRange(x.createdAt, applied.from, applied.to))

  const doCancel = () => {
    if (!reason.trim()) { toast('Indica el motivo de la anulación', 'err'); return }
    setState((st) => ({ shipments: st.shipments.map((x) => x.code === cancel.code ? { ...x, status: 'Anulado', cancelReason: reason } : x) }),
      { module: 'Envíos', action: 'Envío anulado', record: `Shipment(${cancel.code})`, before: cancel.status, after: `Anulado: ${reason}` })
    toast(`Envío ${cancel.code} anulado`)
    setCancel(null); setReason('')
  }

  return (
    <>
      <h1 className="h-page">Inventario</h1>
      <Card>
        <form className="filters" onSubmit={(e) => { e.preventDefault(); setApplied({ q, status, from, to }) }}>
          <Field label="Buscar"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Código, nombre o documento" /></Field>
          <Field label="Estado"><Select value={status} onChange={setStatus} options={SHIPMENT_STATES} placeholder="Todos" /></Field>
          <Field label="Desde la fecha"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Hasta la fecha"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <button className="btn red" type="submit">Buscar</button>
        </form>
      </Card>
      <Card title="Paquetes confirmados">
        <DataTable rows={rows} initialSize={5} columns={[
          { label: 'Codigo', render: (x) => <button className="link" onClick={() => setView(x)}>{x.code}</button> },
          { label: 'Remitente', render: (x) => x.sender.name },
          { label: 'Destinatario', render: (x) => x.receiver.name },
          { label: 'Destino', render: (x) => branchName(s, x.destBranchId) },
          { label: 'Estado', render: (x) => <Badge>{x.status}</Badge> },
          { label: 'Tipo De Pago', render: (x) => x.paid ? 'Pagado' : 'Cobro A Destino' },
          { label: 'Total', render: (x) => money(x.total) },
          { label: 'Fecha', render: (x) => fmtDateTime(x.createdAt) },
          { label: 'Emitido Por', key: 'createdBy' },
          { label: 'Acciones', render: (x) => (
            <div className="row gap-s">
              <button className="btn ghost xs" onClick={() => setView(x)}>Ver</button>
              {x.status === 'Origen' && !x.manifestCode && <button className="btn ghost xs danger" onClick={() => setCancel(x)}>Anular</button>}
            </div>
          ) }
        ]} />
      </Card>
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
