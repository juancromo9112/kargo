import { useState } from 'react'
import { useStore, setState, getState, takeCorrelative, fmtDateTime, branchName, uid, localYmd } from '../data/store.js'
import { Card, DataTable, Field, Select, Badge, Modal, toast } from '../components/ui.jsx'

export function ManifestDetail({ manifest, onClose }) {
  const s = useStore()
  const ships = s.shipments.filter((x) => manifest.shipmentCodes.includes(x.code))
  const city = (id) => s.cities.find((c) => c.id === id)?.name
  return (
    <Modal wide title={`Manifiesto ${manifest.code}`} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cerrar</button>
      <button className="btn red" onClick={() => window.print()}>Imprimir</button>
    </>}>
      <div className="print-area">
        <div className="detail-grid">
          <div><small>Ruta</small>{city(manifest.originCityId)} → {city(manifest.destCityId)}</div>
          <div><small>Servicio</small>{manifest.serviceId}</div>
          <div><small>Conductor 1</small>{manifest.driver1}</div>
          <div><small>Conductor 2</small>{manifest.driver2}</div>
          <div><small>Vehículo</small>{manifest.vehicle}</div>
          <div><small>Estado</small><Badge>{manifest.status}</Badge></div>
        </div>
        <table className="tbl">
          <thead><tr><th>Código</th><th>Remitente</th><th>Destinatario</th><th>Destino</th><th>Artículos</th><th>Estado</th></tr></thead>
          <tbody>{ships.map((x) => (
            <tr key={x.code}><td>{x.code}</td><td>{x.sender.name}</td><td>{x.receiver.name}</td><td>{branchName(s, x.destBranchId)}</td>
              <td>{x.items.map((i) => `${i.qty} ${i.desc}`).join(', ')}</td><td><Badge>{x.status}</Badge></td></tr>
          ))}</tbody>
        </table>
      </div>
    </Modal>
  )
}

export default function NewManifest() {
  const s = useStore()
  const me = s.session
  const myCity = s.branches.find((b) => b.id === me.branchId).cityId
  const [origin, setOrigin] = useState(myCity)
  const [dest, setDest] = useState('')
  const [date, setDate] = useState(localYmd())
  const [traveling, setTraveling] = useState(false)
  const [results, setResults] = useState(null)
  const [pick, setPick] = useState(null)
  const [selected, setSelected] = useState([])
  const [detail, setDetail] = useState(null)

  const cities = s.cities.filter((c) => c.status === 'Active').map((c) => ({ value: c.id, label: c.name }))
  const cityName = (id) => s.cities.find((c) => c.id === id)?.name

  const search = (e) => {
    e.preventDefault()
    if (!dest) { toast('Selecciona la ciudad de destino', 'err'); return }
    const now = new Date()
    const isToday = date === localYmd(now)
    setResults(s.services.filter((sv) => sv.originCityId === origin && sv.destCityId === dest &&
      (traveling || !isToday || sv.time >= now.toTimeString().slice(0, 5))))
  }

  const eligible = pick ? s.shipments.filter((x) => x.status === 'Origen' && !x.manifestCode && x.originBranchId === me.branchId &&
    s.branches.find((b) => b.id === x.destBranchId)?.cityId === pick.destCityId) : []

  const openPick = (sv) => {
    setPick(sv)
    setSelected(getState().shipments.filter((x) => x.status === 'Origen' && !x.manifestCode && x.originBranchId === me.branchId &&
      getState().branches.find((b) => b.id === x.destBranchId)?.cityId === sv.destCityId).map((x) => x.code))
  }

  const create = () => {
    if (!selected.length) { toast('Selecciona al menos una encomienda', 'err'); return }
    const st = getState()
    const { series, number } = takeCorrelative(st, me.branchId, 'Manifiesto')
    if (!number) { toast('La agencia no tiene serie de manifiesto activa (Series y Correlativos)', 'err'); return }
    const m = {
      code: number, type: 'Bus', serviceId: pick.id, originBranchId: me.branchId, originCityId: pick.originCityId, destCityId: pick.destCityId,
      date: new Date().toISOString(), driver1: pick.crew[0], driver2: pick.crew[1], vehicle: pick.plate,
      shipmentCodes: selected, status: 'Creado', receivedAt: null, receivedCodes: []
    }
    const invoiceQueue = st.config.skipGrt ? st.invoiceQueue
      : [{ id: uid(), type: 'GRT', ref: number, client: '', status: 'Pendiente', attempts: 0, at: m.date }, ...st.invoiceQueue]
    setState({
      series, invoiceQueue,
      manifests: [m, ...st.manifests],
      shipments: st.shipments.map((x) => selected.includes(x.code) ? { ...x, manifestCode: number } : x)
    }, { module: 'Manifiesto', action: 'Manifiesto creado', record: `Manifest(${number})`, after: `servicio: ${pick.id}, encomiendas: ${selected.length}` })
    toast(`Manifiesto ${number} creado`)
    setPick(null)
  }

  const dispatch = (m) => {
    setState((st) => ({
      manifests: st.manifests.map((x) => x.code === m.code ? { ...x, status: 'En ruta' } : x),
      shipments: st.shipments.map((x) => m.shipmentCodes.includes(x.code) ? { ...x, status: 'En ruta' } : x)
    }), { module: 'Manifiesto', action: 'Manifiesto despachado', record: `Manifest(${m.code})`, before: 'Creado', after: 'En ruta' })
    toast(`Manifiesto ${m.code} en ruta`)
  }
  const cancelManifest = (m) => {
    if (!confirm(`¿Anular el manifiesto ${m.code}? Sus encomiendas vuelven a quedar libres.`)) return
    setState((st) => ({
      manifests: st.manifests.map((x) => x.code === m.code ? { ...x, status: 'Anulado' } : x),
      shipments: st.shipments.map((x) => m.shipmentCodes.includes(x.code) ? { ...x, manifestCode: null } : x)
    }), { module: 'Manifiesto', action: 'Manifiesto anulado', record: `Manifest(${m.code})`, before: 'Creado', after: 'Anulado' })
  }

  const mine = s.manifests.filter((m) => m.originBranchId === me.branchId)

  return (
    <>
      <Card title="Tipo de Manifiesto">
        <div className="seg"><button className="on">Bus</button></div>
      </Card>
      <Card title="Servicio de Bus">
        <h4 className="sub-t">Datos manifiestos</h4>
        <form className="filters" onSubmit={search}>
          <Field label="Ciudad de Origen"><Select value={origin} onChange={setOrigin} options={cities} placeholder={null} /></Field>
          <Field label="Ciudad de Destino"><Select value={dest} onChange={setDest} options={cities.filter((c) => c.value !== origin)} /></Field>
          <Field label="Fecha"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <button className="btn red" type="submit">Buscar</button>
        </form>
        <label className="check"><input type="checkbox" checked={traveling} onChange={(e) => setTraveling(e.target.checked)} /> Mostrar servicios en viaje</label>
        <DataTable rows={results || []} empty={results ? (traveling ? 'No se encontraron datos' : 'No hay servicios por salir. Marca «Mostrar servicios en viaje» para ver los que ya partieron.') : 'Busca los servicios de la ruta'} columns={[
          { label: 'ID Del Servicio', key: 'id' },
          { label: 'Tipo De Servico', render: (x) => s.serviceTypes.find((t) => t.id === x.serviceTypeId)?.name },
          { label: 'Tiempo', key: 'time' },
          { label: 'Tripulantes', render: (x) => x.crew.filter((c) => c !== '-').join(', ') },
          { label: 'N° De Bus', key: 'bus' },
          { label: 'Placa', key: 'plate' },
          { label: '', render: (x) => <button className="btn red xs" onClick={() => openPick(x)}>Crear manifiesto</button> }
        ]} />
      </Card>
      <Card title="Manifiesto creado">
        <DataTable rows={mine} columns={[
          { label: 'Codigo', render: (m) => <button className="link" onClick={() => setDetail(m)}>{m.code}</button> },
          { label: 'Número De Servicio.', key: 'serviceId' },
          { label: 'Tipo', key: 'type' },
          { label: 'Ruta', render: (m) => `${cityName(m.originCityId)} → ${cityName(m.destCityId)}` },
          { label: 'Fecha De Creación', render: (m) => fmtDateTime(m.date) },
          { label: 'Estado', render: (m) => <Badge>{m.status}</Badge> },
          { label: 'Artículos', render: (m) => m.shipmentCodes.length },
          { label: 'Acciones', render: (m) => (
            <div className="row gap-s">
              {m.status === 'Creado' && <button className="btn red xs" onClick={() => dispatch(m)}>Despachar</button>}
              {m.status === 'Creado' && <button className="btn ghost xs danger" onClick={() => cancelManifest(m)}>Anular</button>}
              <button className="btn ghost xs" onClick={() => setDetail(m)}>Ver</button>
            </div>
          ) }
        ]} />
      </Card>

      {pick && (
        <Modal wide title={`Nuevo manifiesto · Servicio ${pick.id} (${cityName(pick.originCityId)} → ${cityName(pick.destCityId)}, ${pick.time})`} onClose={() => setPick(null)} footer={<>
          <button className="btn ghost" onClick={() => setPick(null)}>Cancelar</button>
          <button className="btn red" onClick={create}>Crear manifiesto ({selected.length})</button>
        </>}>
          <p className="muted">Encomiendas en origen de tu agencia que van a {cityName(pick.destCityId)} y aún no están en un manifiesto.</p>
          {eligible.length === 0 ? <p className="empty">No hay encomiendas pendientes para este destino.</p> : (
            <table className="tbl">
              <thead><tr>
                <th><input type="checkbox" aria-label="Seleccionar todo" checked={selected.length === eligible.length} onChange={(e) => setSelected(e.target.checked ? eligible.map((x) => x.code) : [])} /></th>
                <th>Código</th><th>Destinatario</th><th>Sucursal destino</th><th>Artículos</th><th>Pago</th>
              </tr></thead>
              <tbody>{eligible.map((x) => (
                <tr key={x.code}>
                  <td><input type="checkbox" checked={selected.includes(x.code)} onChange={(e) => setSelected(e.target.checked ? [...selected, x.code] : selected.filter((c) => c !== x.code))} /></td>
                  <td>{x.code}</td><td>{x.receiver.name}</td><td>{branchName(s, x.destBranchId)}</td>
                  <td>{x.items.reduce((a, i) => a + i.qty, 0)}</td><td>{x.paid ? 'Pagado' : 'Por pagar'}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Modal>
      )}
      {detail && <ManifestDetail manifest={detail} onClose={() => setDetail(null)} />}
    </>
  )
}
