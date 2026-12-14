import { useState } from 'react'
import { useStore, setState, getState, fmtDate, branchName } from '../data/store.js'
import { Card, DataTable, Field, Badge, Modal, PageHeader, toast } from '../components/ui.jsx'
import { ManifestDetail } from './NewManifest.jsx'

export default function ReceiptManifest() {
  const s = useStore()
  const me = s.session
  const isAdmin = s.roles.find((r) => r.id === me.roleId)?.name === 'Admin'
  const myCity = s.branches.find((b) => b.id === me.branchId).cityId
  const [q, setQ] = useState('')
  const [applied, setApplied] = useState('')
  const [open, setOpen] = useState(null)
  const [checked, setChecked] = useState([])
  const [detail, setDetail] = useState(null)
  const city = (id) => s.cities.find((c) => c.id === id)?.name

  const rows = s.manifests.filter((m) => m.status !== 'Anulado' && (isAdmin || m.destCityId === myCity) &&
    (!applied || m.code.toLowerCase().includes(applied.toLowerCase())))

  const pending = open ? open.shipmentCodes.filter((c) => !(open.receivedCodes || []).includes(c)) : []

  const start = (m) => {
    if (m.status === 'Creado') { toast('El manifiesto aún no fue despachado desde origen', 'err'); return }
    setOpen(m)
    setChecked([])
  }

  const receive = () => {
    if (!checked.length) { toast('Marca las encomiendas que llegaron físicamente', 'err'); return }
    const st = getState()
    const received = [...(open.receivedCodes || []), ...checked]
    const complete = received.length === open.shipmentCodes.length
    const now = new Date().toISOString()
    setState({
      manifests: st.manifests.map((m) => m.code === open.code ? { ...m, receivedCodes: received, receivedAt: now, status: complete ? 'Recibido' : 'Recibido parcial' } : m),
      shipments: st.shipments.map((x) => checked.includes(x.code) ? { ...x, status: 'Destino', receivedAt: now } : x)
    }, { module: 'Recepción', action: complete ? 'Manifiesto recibido' : 'Manifiesto recibido parcialmente', record: `Manifest(${open.code})`, after: `recibidas: ${received.length}/${open.shipmentCodes.length}` })
    toast(complete ? `Manifiesto ${open.code} recibido completo` : `Recepción parcial: faltan ${open.shipmentCodes.length - received.length}`)
    setOpen(null)
  }

  return (
    <>
      <PageHeader title="Recepción de Envíos" subtitle="Recibir manifiestos y marcar los artículos que han llegado físicamente" />
      <Card title="Buscar Manifiesto">
        <form className="filters" onSubmit={(e) => { e.preventDefault(); setApplied(q) }}>
          <Field label="Codigo del Manifiesto"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ME001-0000000001" /></Field>
          <button className="btn red" type="submit">Buscar</button>
        </form>
      </Card>
      <Card>
        <DataTable rows={rows} columns={[
          { label: 'Codigo', render: (m) => <button className="link" onClick={() => setDetail(m)}>{m.code}</button> },
          { label: 'Sucursal De Origen', render: (m) => branchName(s, m.originBranchId) },
          { label: 'Origen', render: (m) => city(m.originCityId) },
          { label: 'Fecha De Emisión', render: (m) => fmtDate(m.date) },
          { label: 'Conductor1', key: 'driver1' },
          { label: 'Conductor2', key: 'driver2' },
          { label: 'Vehículo', key: 'vehicle' },
          { label: 'Cant', render: (m) => m.shipmentCodes.length },
          { label: 'Estado', render: (m) => <Badge>{m.status}</Badge> },
          { label: 'Destino', render: (m) => city(m.destCityId) },
          { label: 'Fecha De Entrega', render: (m) => fmtDate(m.receivedAt) },
          { label: 'Acciones', render: (m) => (m.status === 'En ruta' || m.status === 'Recibido parcial' || m.status === 'Creado')
            ? <button className="btn red xs" onClick={() => start(m)}>Recepcionar</button>
            : <button className="btn ghost xs" onClick={() => setDetail(m)}>Ver</button> }
        ]} />
      </Card>

      {open && (
        <Modal wide title={`Recepcionar ${open.code}`} onClose={() => setOpen(null)} footer={<>
          <button className="btn ghost" onClick={() => setOpen(null)}>Cancelar</button>
          <button className="btn red" onClick={receive}>Confirmar recepción ({checked.length}/{pending.length})</button>
        </>}>
          <p className="muted">Marca solo lo que llegó físicamente. Lo que no marques queda pendiente y el manifiesto pasa a «Recibido parcial».</p>
          <table className="tbl">
            <thead><tr>
              <th><input type="checkbox" aria-label="Marcar todo" checked={checked.length === pending.length && pending.length > 0} onChange={(e) => setChecked(e.target.checked ? pending : [])} /></th>
              <th>Código</th><th>Artículos</th><th>Destinatario</th><th>Sucursal destino</th><th>Pago</th>
            </tr></thead>
            <tbody>{s.shipments.filter((x) => pending.includes(x.code)).map((x) => (
              <tr key={x.code}>
                <td><input type="checkbox" checked={checked.includes(x.code)} onChange={(e) => setChecked(e.target.checked ? [...checked, x.code] : checked.filter((c) => c !== x.code))} /></td>
                <td>{x.code}</td><td>{x.items.map((i) => `${i.qty} ${i.desc}`).join(', ')}</td><td>{x.receiver.name}</td>
                <td>{branchName(s, x.destBranchId)}</td><td>{x.paid ? 'Pagado' : 'Por pagar'}</td>
              </tr>
            ))}</tbody>
          </table>
        </Modal>
      )}
      {detail && <ManifestDetail manifest={detail} onClose={() => setDetail(null)} />}
    </>
  )
}
