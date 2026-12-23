import { useState } from 'react'
import { useStore, money, fmtDate, branchName } from '../data/store.js'
import { SHIPMENT_STATES } from '../data/seed.js'
import { Card, DataTable, Field, Select, Badge, Tabs, PageHeader, DateInput } from '../components/ui.jsx'
import { Ticket } from './Shipments.jsx'
import { ManifestDetail } from './NewManifest.jsx'
import { inRange, matches } from './Inventory.jsx'

const empty = { q: '', status: '', branch: '', from: '', to: '' }

export default function ControlTower() {
  const s = useStore()
  const [tab, setTab] = useState('Envíos')
  const [f, setF] = useState(empty)
  const [applied, setApplied] = useState(empty)
  const [view, setView] = useState(null)
  const [mview, setMview] = useState(null)
  const city = (id) => s.cities.find((c) => c.id === id)?.name
  const cityOfBranch = (id) => city(s.branches.find((b) => b.id === id)?.cityId)

  const ships = s.shipments.filter((x) => matches(x, applied.q) && (!applied.status || x.status === applied.status) &&
    (!applied.branch || x.destBranchId === applied.branch) && inRange(x.createdAt, applied.from, applied.to))
  const mans = s.manifests.filter((m) => (!applied.q || m.code.toLowerCase().includes(applied.q.toLowerCase())) &&
    (!applied.status || m.status === applied.status) && inRange(m.date, applied.from, applied.to))
  const states = tab === 'Envíos' ? SHIPMENT_STATES : ['Creado', 'En ruta', 'Recibido parcial', 'Recibido', 'Anulado']

  return (
    <>
      {/* Pestañas Envíos / Manifiestos a la derecha del título */}
      <PageHeader title="Torre de control">
        <div className="ct-tabs"><Tabs tabs={['Envíos', 'Manifiestos']} value={tab} onChange={(t) => { setTab(t); setF(empty); setApplied(empty) }} /></div>
      </PageHeader>
      <Card title="Filtros" className="ct-filters" actions={<button className="btn ghost sm" onClick={() => { setF(empty); setApplied(empty) }}>Borrar filtros</button>}>
        <form className="filters" onSubmit={(e) => { e.preventDefault(); setApplied(f) }}>
          <Field label="Buscar"><input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Código, nombre o documento" /></Field>
          <Field label="Estado"><Select value={f.status} onChange={(v) => setF({ ...f, status: v })} options={states} placeholder="Todos" /></Field>
          {tab === 'Envíos' && <Field label="Sucursal de destino"><Select value={f.branch} onChange={(v) => setF({ ...f, branch: v })} options={s.branches.map((b) => ({ value: b.id, label: b.name }))} placeholder="Todas" /></Field>}
          <Field label="Desde la fecha"><DateInput value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
          <Field label="Hasta la fecha"><DateInput value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
          <button className="btn orange" type="submit">Buscar</button>
        </form>
      </Card>
      {tab === 'Envíos' ? (
        <Card title={`Envíos (${ships.length} Total)`} className="ct-list">
          <DataTable rows={ships} columns={[
            { label: 'Codigo', render: (x) => <button className="link" onClick={() => setView(x)}>{x.code}</button> },
            { label: 'Artículos', render: (x) => x.items.length },
            { label: 'Ruta', render: (x) => `${cityOfBranch(x.originBranchId)} → ${cityOfBranch(x.destBranchId)}` },
            { label: 'Estado', render: (x) => <Badge>{x.status}</Badge> },
            { label: 'Pago', render: (x) => x.paid ? x.paymentType.toUpperCase() : 'POR PAGAR' },
            { label: 'Precio', render: (x) => money(x.total) },
            { label: 'Sucursal De Destino', render: (x) => branchName(s, x.destBranchId) },
            { label: 'Fecha De Emisión', render: (x) => fmtDate(x.createdAt) },
            // Descripción de cada artículo del envío, una por línea
            { label: 'Descripción', render: (x) => x.items.map((i, n) => <span key={n} className="block">{i.qty > 1 ? `${i.qty} × ` : ''}{i.desc || i.description || '-'}</span>) }
          ]} />
        </Card>
      ) : (
        <Card title={`Manifiestos (${mans.length} Total)`} className="ct-list">
          <DataTable rows={mans} columns={[
            { label: 'Codigo', render: (m) => <button className="link" onClick={() => setMview(m)}>{m.code}</button> },
            { label: 'Ruta', render: (m) => `${city(m.originCityId)} → ${city(m.destCityId)}` },
            { label: 'Estado', render: (m) => <Badge>{m.status}</Badge> },
            { label: 'Vehículo', key: 'vehicle' },
            { label: 'Conductor', key: 'driver1' },
            { label: 'Encomiendas', render: (m) => `${(m.receivedCodes || []).length}/${m.shipmentCodes.length} recibidas` },
            { label: 'Fecha De Emisión', render: (m) => fmtDate(m.date) }
          ]} />
        </Card>
      )}
      {view && <Ticket shipment={view} onClose={() => setView(null)} />}
      {mview && <ManifestDetail manifest={mview} onClose={() => setMview(null)} />}
    </>
  )
}
