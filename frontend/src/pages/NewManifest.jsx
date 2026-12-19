import { useState } from 'react'
import { useStore, setState, getState, takeCorrelative, fmtDateTime, branchName, uid, localYmd, can } from '../data/store.js'
import { Card, DataTable, Field, Select, Badge, Modal, PageHeader, toast } from '../components/ui.jsx'
import { konnectOn, konnectDestinations, servicesOn, loadDepartures, serves, serviceLabel } from '../data/konnect.js'

const CAR = 'Vehículo Particular'
const EMPTY_CAR = { plate: '', permit: '', driverDoc: '', driverName: '', driverLicense: '', driverLast: '' }
const TypeIcon = ({ d }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={d} /></svg>
const BUS_ICON = 'M4 16c0 .88.39 1.67 1 2.22V20a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h8v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10Zm3.5 1a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm9 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM18 11H6V6h12v5Z'
const CAR_ICON = 'M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h12v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-8l-2.08-5.99ZM6.5 16a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm11 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM5 11l1.5-4.5h11L19 11H5Z'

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
          {manifest.type === CAR ? <>
            <div><small>Tipo</small>{CAR}{manifest.travelDate ? ` · ${manifest.travelDate.split('-').reverse().join('/')}` : ''}</div>
            <div><small>Conductor</small>{manifest.driver1} (DNI {manifest.driverDoc || '-'})</div>
            <div><small>Licencia del conductor</small>{manifest.driverLicense || '-'}</div>
            <div><small>Matrícula</small>{manifest.vehicle}</div>
            <div><small>Permiso de circulación</small>{manifest.permit || '-'}</div>
          </> : <>
            <div><small>Servicio</small>{serviceLabel(s, manifest.service, manifest.serviceId)}{manifest.travelDate ? ` · ${manifest.travelDate.split('-').reverse().join('/')}` : ''}</div>
            <div><small>Conductor 1</small>{manifest.driver1}</div>
            <div><small>Conductor 2</small>{manifest.driver2}</div>
            <div><small>Vehículo</small>{manifest.vehicle}</div>
          </>}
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
  const [loading, setLoading] = useState(false)
  const [type, setType] = useState('Bus')         // 'Bus' | CAR
  const [carDest, setCarDest] = useState('')
  const [carDate, setCarDate] = useState(localYmd())
  const [car, setCar] = useState(EMPTY_CAR)
  const linked = konnectOn(s)

  const cities = s.cities.filter((c) => c.status === 'Active').map((c) => ({ value: c.id, label: c.name }))
  // Con konnect, los destinos son las ciudades con servicio desde el origen elegido
  const reachable = linked ? konnectDestinations(s, origin) : null
  const destCities = cities.filter((c) => c.value !== origin && (!reachable || reachable.has(c.value)))
  const cityName = (id) => s.cities.find((c) => c.id === id)?.name

  const search = async (e) => {
    e.preventDefault()
    if (!dest) { toast('Selecciona la ciudad de destino', 'err'); return }
    if (linked) {
      setLoading(true)
      try { await loadDepartures(date) } catch (err) { toast(err.message, 'err') } finally { setLoading(false) }
    }
    // El manifiesto va del origen al destino buscado, aunque el bus siga hasta otra ciudad
    setResults(servicesOn(getState(), date).filter((sv) => serves(sv, origin, dest))
      .sort((a, b) => String(a.time).localeCompare(String(b.time)))
      .map((sv) => ({ ...sv, originCityId: origin, finalDestCityId: sv.destCityId, destCityId: dest })))
  }

  const eligible = pick ? s.shipments.filter((x) => x.status === 'Origen' && !x.manifestCode && x.originBranchId === me.branchId &&
    s.branches.find((b) => b.id === x.destBranchId)?.cityId === pick.destCityId) : []

  // Salidas visibles en el popup: si la fecha es hoy, las que ya partieron solo con «Mostrar servicios en viaje»
  const nowHm = new Date().toTimeString().slice(0, 5)
  const shown = (results || []).filter((sv) => traveling || date !== localYmd() || sv.time >= nowHm)

  const openPick = (sv) => {
    setResults(null)
    if (linked && !sv.plate) { toast('konnect aún no despacha esta salida (sin bus ni conductor)', 'err'); return }
    setPick(sv)
    setSelected(getState().shipments.filter((x) => x.status === 'Origen' && !x.manifestCode && x.originBranchId === me.branchId &&
      getState().branches.find((b) => b.id === x.destBranchId)?.cityId === sv.destCityId).map((x) => x.code))
  }

  // Vehículo particular: valida los datos del vehículo y del conductor y abre la selección de encomiendas
  const openCar = (e) => {
    e.preventDefault()
    const c = Object.fromEntries(Object.entries(car).map(([k, v]) => [k, v.trim()]))
    if (!carDest) { toast('Selecciona la ciudad de destino', 'err'); return }
    if (!carDate) { toast('Indica la fecha', 'err'); return }
    if (!c.plate) { toast('Ingresa la matrícula del vehículo', 'err'); return }
    if (!/^\d{8}$/.test(c.driverDoc)) { toast('El DNI del conductor debe tener 8 dígitos', 'err'); return }
    if (!c.driverName || !c.driverLast) { toast('Ingresa el nombre y el apellido del conductor', 'err'); return }
    if (!c.driverLicense) { toast('Ingresa la licencia del conductor', 'err'); return }
    const p = { kind: CAR, originCityId: myCity, destCityId: carDest, date: carDate, ...c, plate: c.plate.toUpperCase(), driverLicense: c.driverLicense.toUpperCase() }
    setPick(p)
    setSelected(getState().shipments.filter((x) => x.status === 'Origen' && !x.manifestCode && x.originBranchId === me.branchId &&
      getState().branches.find((b) => b.id === x.destBranchId)?.cityId === carDest).map((x) => x.code))
  }

  const create = () => {
    if (!selected.length) { toast('Selecciona al menos una encomienda', 'err'); return }
    const sv = pick
    const st = getState()
    const { series, number } = takeCorrelative(st, me.branchId, 'Manifiesto')
    if (!number) { toast('La agencia no tiene serie de manifiesto activa (Series y Correlativos)', 'err'); return }
    const base = { code: number, createdBy: me.name, originBranchId: me.branchId, originCityId: sv.originCityId, destCityId: sv.destCityId, date: new Date().toISOString(),
      shipmentCodes: selected, status: 'Creado', receivedAt: null, receivedCodes: [] }
    const m = sv.kind === CAR
      ? { ...base, type: CAR, serviceId: null, service: null, travelDate: sv.date, vehicle: sv.plate, permit: sv.permit,
          driver1: `${sv.driverName} ${sv.driverLast}`.toUpperCase(), driver2: '-', driverDoc: sv.driverDoc, driverLicense: sv.driverLicense }
      : { ...base, type: 'Bus', serviceId: sv.id, service: sv, travelDate: sv.date,
          driver1: sv.crew?.[0] || '-', driver2: sv.crew?.[1] || '-', vehicle: sv.plate || '-' }
    const invoiceQueue = st.config.skipGrt ? st.invoiceQueue
      : [{ id: uid(), type: 'GRT', ref: number, client: '', status: 'Pendiente', attempts: 0, at: m.date }, ...st.invoiceQueue]
    setState({
      series, invoiceQueue,
      manifests: [m, ...st.manifests],
      shipments: st.shipments.map((x) => selected.includes(x.code) ? { ...x, manifestCode: number } : x)
    }, { module: 'Manifiesto', action: 'Manifiesto creado', record: `Manifest(${number})`, after: `${sv.kind === CAR ? `vehículo particular ${sv.plate}` : `servicio: ${sv.id}`}, encomiendas: ${selected.length}` })
    toast(`Manifiesto ${number} creado`)
    if (sv.kind === CAR) { setCar(EMPTY_CAR); setCarDest('') }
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
      <PageHeader title="Nuevo Manifiesto" />
      <Card>
        <div className="mtype">
          <button type="button" className={type === 'Bus' ? 'on' : ''} onClick={() => setType('Bus')} aria-pressed={type === 'Bus'}>
            <TypeIcon d={BUS_ICON} /><span><b>Bus</b><small>Servicio de Bus</small></span>
          </button>
          <button type="button" className={type === CAR ? 'on' : ''} onClick={() => setType(CAR)} aria-pressed={type === CAR}>
            <TypeIcon d={CAR_ICON} /><span><b>{CAR}</b></span>
          </button>
        </div>
      </Card>
      {type === CAR ? (
        <form onSubmit={openCar}>
          <Card title="Datos manifiestos">
            <div className="grid3">
              <Field label="Ciudad de Origen"><Select value={myCity} onChange={() => {}} options={cities} placeholder={null} disabled /></Field>
              <Field label="Ciudad de Destino"><Select value={carDest} onChange={setCarDest} options={cities.filter((c) => c.value !== myCity)} /></Field>
              <Field label="Fecha"><input type="date" value={carDate} onChange={(e) => setCarDate(e.target.value)} /></Field>
              <Field label="Matrícula"><input value={car.plate} onChange={(e) => setCar({ ...car, plate: e.target.value })} /></Field>
              <Field label="Permiso de Circulación"><input value={car.permit} onChange={(e) => setCar({ ...car, permit: e.target.value })} /></Field>
              <Field label="Licencia del conductor"><input value={car.driverLicense} onChange={(e) => setCar({ ...car, driverLicense: e.target.value })} /></Field>
              <Field label="DNI del conductor"><input inputMode="numeric" maxLength={8} value={car.driverDoc} onChange={(e) => setCar({ ...car, driverDoc: e.target.value.replace(/\D/g, '') })} /></Field>
              <Field label="Nombre del Conductor"><input value={car.driverName} onChange={(e) => setCar({ ...car, driverName: e.target.value })} /></Field>
              <Field label="Apellido del conductor"><input value={car.driverLast} onChange={(e) => setCar({ ...car, driverLast: e.target.value })} /></Field>
            </div>
            <div className="mtype-submit"><button className="btn red" type="submit">Creación de Manifiesto de Buses</button></div>
          </Card>
        </form>
      ) : (
      <Card title="Datos manifiestos">
        <form className="filters" onSubmit={search}>
          <Field label="Ciudad de Origen"><Select value={origin} onChange={(v) => { setOrigin(v); setDest('') }} options={cities} placeholder={null} /></Field>
          <Field label="Ciudad de Destino"><Select value={dest} onChange={setDest} options={destCities} /></Field>
          <Field label="Fecha"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <button className="btn red" type="submit" disabled={loading}>{loading ? 'Consultando konnect…' : 'Buscar'}</button>
        </form>
      </Card>
      )}
      <Card title="Manifiesto creado">
        <DataTable rows={mine} columns={[
          { label: 'Codigo', render: (m) => <button className="link" onClick={() => setDetail(m)}>{m.code}</button> },
          { label: 'Número De Servicio.', render: (m) => m.type === CAR ? '-' : serviceLabel(s, m.service, m.serviceId) },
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

      {results && (
        <Modal wide width={1250} title={`Servicios · ${cityName(origin)} → ${cityName(dest)} · ${date.split('-').reverse().join('/')}`} onClose={() => setResults(null)} footer={<button className="btn ghost" onClick={() => setResults(null)}>Cerrar</button>}>
            {can(s, 'Allow to show in journey services') && <button type="button" className="link coral" style={{ marginBottom: 8 }} onClick={() => setTraveling(!traveling)}>{traveling ? 'Ocultar servicios en viaje' : 'Mostrar servicios en viaje'}</button>}
            <DataTable rows={shown} empty={traveling || date !== localYmd() ? 'No hay salidas para esta ruta y fecha' : 'No hay servicios por salir. Pulsa «Mostrar servicios en viaje» para ver los que ya partieron.'} columns={[
              { label: 'ID Del Servicio', render: (x) => <>{serviceLabel(s, x)}{x.source === 'konnect' && <span className="konnect-tag">konnect</span>}</> },
              { label: 'Ruta', render: (x) => <span title={`Recorrido del bus: ${(x.stopCityIds || []).map(cityName).join(' → ')}`}>{cityName(x.originCityId)} → {cityName(x.destCityId)}</span> },
              { label: 'Tipo De Servico', render: (x) => s.serviceTypes.find((t) => t.id === x.serviceTypeId)?.name },
              { label: 'Tiempo', key: 'time' },
              { label: 'Tripulantes', render: (x) => (x.crew || []).filter((c) => c !== '-').join(', ') || (x.source === 'konnect' ? 'Sin despacho en konnect' : '-') },
              { label: 'N° De Bus', render: (x) => x.bus || '-' },
              { label: 'Placa', render: (x) => x.plate || '-' },
              { label: '', render: (x) => <button className="btn red xs" disabled={linked && !x.plate} title={linked && !x.plate ? 'konnect aún no despacha esta salida' : undefined} onClick={() => openPick(x)}>Crear manifiesto</button> }
            ]} />
    
        </Modal>
      )}
      {pick && (
        <Modal wide title={pick.kind === CAR
          ? `Nuevo manifiesto · ${CAR} ${pick.plate} (${cityName(pick.originCityId)} → ${cityName(pick.destCityId)}, ${pick.date.split('-').reverse().join('/')})`
          : `Nuevo manifiesto · Servicio ${serviceLabel(s, pick)} (${cityName(pick.originCityId)} → ${cityName(pick.destCityId)}, ${pick.time})`} onClose={() => setPick(null)} footer={<>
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
