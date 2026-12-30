import { useEffect, useState } from 'react'
import { useStore, setState, getState, takeCorrelative, fmtDateTime, branchName, uid, localYmd, can } from '../data/store.js'
import { Card, DataTable, Field, Select, Badge, Modal, PageHeader, toast, DateInput } from '../components/ui.jsx'
import ManifestPrint from '../components/ManifestPrint.jsx'
import ShipmentDetail from '../components/ShipmentDetail.jsx'
import { GrtDoc } from './Shipments.jsx'
import { konnectOn, konnectDestinations, servicesOn, loadDepartures, refreshFleet, refreshManifestService, manifestMissing, serves, serviceLabel, serviceMissing, serviceMissingMsg } from '../data/konnect.js'
import { BUS, CARGO, GRT_SERIES_MSG, dropGrts, grtProgress, grtSeriesEnough, issueGrts, newFlowOn } from '../data/grt.js'

const CAR = 'Vehículo Particular'
const SHOW_CAR = false   // oculto a pedido; en true vuelve el botón. Los manifiestos ya creados se siguen viendo
// Pasos del wizard de Bus, con la misma barra de «Crear nuevo servicio» de konnect. Sin onPrev / onNext, ese botón va deshabilitado
function Steps({ now, onPrev, onNext }) {
  const step = (n, label, go) => (
    <button type="button" className={n === now ? 'on' : ''} aria-current={n === now ? 'step' : undefined} disabled={n !== now && !go} onClick={n === now ? undefined : go}>{n}.&nbsp;&nbsp;&nbsp;{label}</button>
  )
  return (
    <div className="wiz">
      <nav aria-label="Pasos para crear el manifiesto">{step(1, 'Servicio', onPrev)}{step(2, 'Encomiendas', onNext)}</nav>
      <div className="wiz-nav">
        <button type="button" disabled={!onPrev} onClick={onPrev}>Anterior</button>
        <button type="button" disabled={!onNext} onClick={onNext}>Siguiente</button>
      </div>
    </div>
  )
}

const EMPTY_TRIP = { time: '', driver1: '', driver2: '', plate: '' }
const EMPTY_CAR = { plate: '', permit: '', driverDoc: '', driverName: '', driverLicense: '', driverLast: '' }
const TypeIcon = ({ d }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={d} /></svg>
const BUS_ICON = 'M4 16c0 .88.39 1.67 1 2.22V20a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h8v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10Zm3.5 1a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm9 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM18 11H6V6h12v5Z'
const TRUCK_ICON = 'M20 8h-3V4H3c-1.1 0-2 .9-2 2v11h2a3 3 0 0 0 6 0h6a3 3 0 0 0 6 0h2v-5l-3-4ZM6 18.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm13.5-9 1.96 2.5H17V9.5h2.5ZM18 18.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z'
const CAR_ICON = 'M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h12v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-8l-2.08-5.99ZM6.5 16a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm11 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM5 11l1.5-4.5h11L19 11H5Z'

// Encomiendas de la agencia, en origen, hacia una ciudad (y agencia, si se indica), sin importar cuándo se crearon
const inOrigin = (st, branchId, destCityId, destBranchId) => st.shipments.filter((x) => x.status === 'Origen' && x.originBranchId === branchId &&
  (!destBranchId || x.destBranchId === destBranchId) && st.branches.find((b) => b.id === x.destBranchId)?.cityId === destCityId)
// Las que pueden ir en un manifiesto: sin manifiesto y, con el nuevo flujo, del mismo tipo (Buses o Carguero).
// Las que no tienen tipo (creadas antes del flujo) sirven para los dos. Con anyType entran también las del otro tipo
const eligibleFor = (st, branchId, destCityId, type, destBranchId, anyType) => inOrigin(st, branchId, destCityId, destBranchId).filter((x) => !x.manifestCode &&
  (anyType || !x.transport || !(newFlowOn(st) || type === CARGO) || x.transport === (type === CARGO ? CARGO : BUS)))

// Hora «22:00» → «10:00 PM», como en el detalle del sistema real
const hour12 = (t) => {
  if (!t) return '-'
  const [h, m] = String(t).split(':').map(Number)
  if (Number.isNaN(h)) return '-'
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const PDF_ICON = 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M8.5 17v-4h1a1 1 0 0 1 0 2h-1m4 2v-4h.8a1.6 1.6 0 0 1 0 4h-.8m4-4h-1.5v4m0-2h1.2'
const PRINT_ICON = 'M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z'
const BOX_ICON ='M21 8 12 3 3 8v8l9 5 9-5V8Zm-9 5L3.6 8.3M12 13l8.4-4.7M12 13v8'

/* Detalles del manifiesto (como en el sistema real): datos del servicio y del bus,
   artículos con su documento y GRT, y acciones para agregar o quitar encomiendas,
   eliminar el manifiesto o generar su impresión. */
export function ManifestDetail({ manifest, onClose }) {
  const s = useStore()
  const m = s.manifests.find((x) => x.code === manifest.code) || manifest
  const ships = s.shipments.filter((x) => m.shipmentCodes.includes(x.code))
  const city = (id) => s.cities.find((c) => c.id === id)?.name || '-'
  const sv = m.service || {}
  const originBranch = s.branches.find((b) => b.id === m.originBranchId)
  const typeName = s.serviceTypes.find((t) => t.id === sv.serviceTypeId)?.name
  const isCar = m.type !== BUS   // vehículo particular o carguero: sin servicio de konnect
  const grt = m.grtAuto ? grtProgress(s, m) : null
  // Se edita mientras está creado o ya generado (En ruta); recibido o anulado ya no
  const generated = m.status === 'En ruta'
  const editable = m.status === 'Creado' || generated
  const canEdit = editable && can(s, 'Allow to edit Manifest')
  const canDelete = editable && can(s, 'Allow to Delete Manifest')
  const [sel, setSel] = useState([])
  const [adding, setAdding] = useState(false)
  const [addSel, setAddSel] = useState([])
  const [printing, setPrinting] = useState(false)
  const [viewing, setViewing] = useState(null)
  const [grtOf, setGrtOf] = useState(null)      // encomienda cuya GRT se muestra (ícono PDF)

  // Encomiendas que se pueden sumar: en origen, sin manifiesto, de la agencia y con destino en la ciudad del manifiesto
  const addable = eligibleFor(s, m.originBranchId, m.destCityId, m.type, m.destBranchId)

  const addItems = () => {
    if (!addSel.length) { toast('Selecciona al menos una encomienda', 'err'); return }
    if (m.grtAuto && !grtSeriesEnough(s, m.originBranchId, addSel.length)) { toast(GRT_SERIES_MSG, 'err'); return }
    setState((st) => ({
      // Carguero: las GRT de lo agregado se generan por detrás, en el equipo de quien lo agrega
      manifests: st.manifests.map((x) => x.code === m.code ? { ...x, shipmentCodes: [...x.shipmentCodes, ...addSel], ...(x.grtAuto ? { grtBy: st.session.id, grtError: false } : {}) } : x),
      // En un manifiesto ya generado, lo que se suma sale también en ruta
      shipments: st.shipments.map((x) => addSel.includes(x.code) ? { ...x, manifestCode: m.code, ...(generated ? { status: 'En ruta' } : {}) } : x)
    }), { module: 'Manifiesto', action: 'Artículos agregados', record: `Manifest(${m.code})`, after: addSel.join(', ') })
    toast(`${addSel.length} encomienda(s) agregada(s)`)
    setAdding(false); setAddSel([])
  }
  const removeItems = () => {
    if (!sel.length || !confirm(`¿Quitar ${sel.length} encomienda(s) del manifiesto ${m.code}?`)) return
    setState((st) => {
      const { patch, invoiceQueue } = dropGrts(st, m, sel)
      return {
        invoiceQueue,
        manifests: st.manifests.map((x) => x.code === m.code ? { ...x, shipmentCodes: x.shipmentCodes.filter((c) => !sel.includes(c)) } : x),
        // Lo que se quita vuelve a quedar en origen
        shipments: st.shipments.map((x) => sel.includes(x.code) ? { ...x, ...patch, manifestCode: null, ...(x.status === 'En ruta' ? { status: 'Origen' } : {}) } : x)
      }
    }, { module: 'Manifiesto', action: 'Artículos eliminados', record: `Manifest(${m.code})`, before: sel.join(', ') })
    toast('Artículos eliminados del manifiesto')
    setSel([])
  }
  // Bus y conductores se asignan en konnect muchas veces después de crear el manifiesto: se traen al abrirlo
  const missing = manifestMissing(m)
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    if (m.status !== 'Creado' && !(generated && missing.length)) return
    refreshManifestService(m.code).catch(() => {})
  }, [m.code])

  // Generar Manifiesto: si aún está «Creado», queda despachado (En ruta) con sus encomiendas y se abre la impresión
  const generate = async () => {
    if (m.status === 'Creado') {
      setChecking(true)
      let offline = ''
      try { await refreshManifestService(m.code) } catch (e) { offline = e.message }
      setChecking(false)
      const now = getState().manifests.find((x) => x.code === m.code)
      if (now?.status !== 'Creado') return
      const miss = manifestMissing(now)
      if (miss.length) {
        toast(`No se puede generar el manifiesto: falta ${miss.join(' y ')}. ${offline ? `No se pudo consultar konnect (${offline}).` : 'Asígnalo en konnect y vuelve a intentarlo.'}`, 'err')
        return
      }
      // Carguero: la hoja lleva el número de cada guía, así que se completan las que falten (el envío sigue por detrás)
      if (!issueGrts(m.code)) { toast(GRT_SERIES_MSG, 'err'); return }
      setState((st) => ({
        manifests: st.manifests.map((x) => x.code === m.code ? { ...x, status: 'En ruta', dispatchedAt: new Date().toISOString() } : x),
        shipments: st.shipments.map((x) => m.shipmentCodes.includes(x.code) ? { ...x, status: 'En ruta' } : x)
      }), { module: 'Manifiesto', action: 'Manifiesto generado y despachado', record: `Manifest(${m.code})`, before: 'Creado', after: 'En ruta' })
      toast(`Manifiesto ${m.code} en ruta`)
    }
    setPrinting(true)
  }
  const removeManifest = () => {
    if (!confirm(`¿Eliminar el manifiesto ${m.code}? Sus encomiendas vuelven a quedar libres.`)) return
    setState((st) => {
      const { patch, invoiceQueue } = dropGrts(st, m, m.shipmentCodes)
      return {
        invoiceQueue,
        manifests: st.manifests.filter((x) => x.code !== m.code),
        shipments: st.shipments.map((x) => m.shipmentCodes.includes(x.code) ? { ...x, ...patch, manifestCode: null, ...(x.status === 'En ruta' ? { status: 'Origen' } : {}) } : x)
      }
    }, { module: 'Manifiesto', action: 'Manifiesto eliminado', record: `Manifest(${m.code})`, before: m.status })
    toast(`Manifiesto ${m.code} eliminado`)
    onClose()
  }

  const travelDate = sv.date || m.travelDate || localYmd(new Date(m.date))
  // Tres columnas: vehículo, tripulación y viaje
  const cols = [[
    ['Codigo del Manifiesto', m.code],
    isCar ? ['Tipo', m.type] : ['Servicio', `${serviceLabel(s, m.service, m.serviceId)}${typeName ? ` (${typeName})` : ''}`],
    ['N° Bus', (isCar ? m.busNumber : sv.bus) || '-'],
    ['Permiso de Circulación N°', m.permit || '-'],
    ['N° Matrícula', m.vehicle || sv.plate || '-']
  ], [
    ['Conductor1', m.driver1 || '-'],
    ['Conductor2', m.driver2 || '-'],
    ['Auxiliar', sv.aux || m.aux || '-'],
    ['Licencia del conductor', m.driverLicense || sv.driverLicense || '-']
  ], [
    ['Origen', [city(m.originCityId), originBranch?.address].filter(Boolean).join(', ')],
    ['Destino', [city(m.destCityId), m.destBranchId && branchName(s, m.destBranchId)].filter(Boolean).join(', ')],
    ['Fecha de salida', travelDate],
    ['Hora de salida', hour12(isCar ? m.departTime : sv.time)]
  ]]
  const allSel = ships.length > 0 && sel.length === ships.length

  return (
    <>
      <Modal width={1240} title={`Detalles del manifiesto ${m.code}`} onClose={onClose}
        headerExtra={m.status !== 'Creado' && m.shipmentCodes.length > 0 && (
          <button className="icon-btn mp-print" onClick={() => setPrinting(true)} title="Imprimir manifiesto" aria-label="Imprimir manifiesto">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PRINT_ICON} /></svg>
          </button>
        )}
        footer={
        <div className="md-actions">
          <div className="row gap-s">
            {canEdit && <button className="btn red" onClick={() => { setAddSel([]); setAdding(true) }}>Agregar Artículos</button>}
            {canEdit && <button className="btn red" disabled={!sel.length} onClick={removeItems}>Eliminar Artículos</button>}
            {canDelete && <button className="btn red" onClick={removeManifest}>Eliminar manifiesto</button>}
          </div>
          {m.status === 'Creado' && <button className="btn orange" onClick={generate} disabled={checking || !m.shipmentCodes.length} title="Genera el manifiesto y lo pone En ruta">{checking ? 'Consultando konnect…' : 'Generar Manifiesto'}</button>}
        </div>
      }>
        <div className="md-info">
          {cols.map((c, i) => <div key={i}>{c.map(([k, v]) => <p key={k}><b>{k}:</b> {v}</p>)}</div>)}
        </div>
        {m.status === 'Creado' && missing.length > 0 && (
          <p className="md-miss" role="status">Falta {missing.join(' y ')}. Asígnalo en konnect para poder generar el manifiesto.</p>
        )}
        <section className="md-items">
          <h3><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d={BOX_ICON} /></svg> Artículos</h3>
          {grt && grt.total > 0 && (
            <div className="grt-prog" role="status">
              <p><b>GRT:</b> {grt.issued} de {grt.total} generadas · {grt.sent} enviadas al facturador{grt.failed > 0 && <span className="txt-red"> · {grt.failed} con error (reenvíalas en Control de Facturación Electrónica)</span>}</p>
              <progress max={grt.total * 2} value={grt.issued + grt.sent} aria-label="Avance de las GRT" />
              {m.grtError && <p className="txt-red">{GRT_SERIES_MSG}</p>}
            </div>
          )}
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr>
                <th>{canEdit && <input type="checkbox" className="md-check" aria-label="Seleccionar todo" checked={allSel} onChange={(e) => setSel(e.target.checked ? ships.map((x) => x.code) : [])} />}</th>
                <th>Codigo</th><th>Descripción</th><th>Comentarios</th><th>Número De Documento</th><th>Número De GRT</th><th>Estado</th><th />
              </tr></thead>
              <tbody>
                {ships.length === 0 && <tr><td colSpan={8} className="empty">Este manifiesto no tiene artículos.</td></tr>}
                {ships.map((x) => (
                  <tr key={x.code}>
                    <td>{canEdit && <input type="checkbox" className="md-check" aria-label={`Seleccionar ${x.code}`} checked={sel.includes(x.code)} onChange={(e) => setSel(e.target.checked ? [...sel, x.code] : sel.filter((c) => c !== x.code))} />}</td>
                    <td>{x.code}</td>
                    <td>{x.items.map((i) => `${i.qty} ${i.desc}`).join(', ').toUpperCase()}</td>
                    <td>{x.items.map((i) => i.comment).filter(Boolean).join(', ').toUpperCase()}</td>
                    <td>{x.docNumber || '-'}</td>
                    <td>{x.grtNumber || (m.grtAuto ? <span className="muted">Pendiente</span> : '-')}</td>
                    <td><Badge>{x.status}</Badge></td>
                    <td><button type="button" className="md-pdf" disabled={!x.grtNumber} title={x.grtNumber ? `Ver GRT ${x.grtNumber}` : 'La encomienda aún no tiene GRT'} aria-label={x.grtNumber ? `Ver GRT ${x.grtNumber}` : `${x.code} sin GRT`} onClick={() => setGrtOf(x)}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PDF_ICON} /></svg>
                    </button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </Modal>

      {adding && (
        <Modal wide title={`Agregar artículos · ${m.code}`} onClose={() => setAdding(false)} footer={<>
          <button className="btn ghost" onClick={() => setAdding(false)}>Cancelar</button>
          <button className="btn red" onClick={addItems}>Agregar ({addSel.length})</button>
        </>}>
          <p className="muted">Encomiendas en origen de {branchName(s, m.originBranchId)} que van a {m.destBranchId ? branchName(s, m.destBranchId) : city(m.destCityId)} y aún no están en un manifiesto.</p>
          {addable.length === 0 ? <p className="empty">No hay encomiendas pendientes para este destino.</p> : (
            <table className="tbl">
              <thead><tr><th className="ck-col"><input type="checkbox" className="md-check" aria-label="Seleccionar todo" checked={addSel.length === addable.length} onChange={(e) => setAddSel(e.target.checked ? addable.map((x) => x.code) : [])} /></th>
                <th>Código</th><th>Descripción</th><th>Comentarios</th><th>Destinatario</th><th>Sucursal destino</th></tr></thead>
              <tbody>{addable.map((x) => (
                <tr key={x.code}>
                  <td className="ck-col"><input type="checkbox" className="md-check" aria-label={`Seleccionar ${x.code}`} checked={addSel.includes(x.code)} onChange={(e) => setAddSel(e.target.checked ? [...addSel, x.code] : addSel.filter((c) => c !== x.code))} /></td>
                  <td>{x.code}</td><td>{x.items.map((i) => `${i.qty} ${i.desc}`).join(', ').toUpperCase()}</td><td>{x.items.map((i) => i.comment).filter(Boolean).join(', ').toUpperCase() || '-'}</td><td>{x.receiver.name}</td><td>{branchName(s, x.destBranchId)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Modal>
      )}
      {printing && <ManifestPrint manifest={m} onClose={() => setPrinting(false)} />}
      {viewing && <ShipmentDetail shipment={viewing} onClose={() => setViewing(null)} />}
      {grtOf && <GrtDoc shipment={s.shipments.find((v) => v.code === grtOf.code) || grtOf} onClose={() => setGrtOf(null)} />}
    </>
  )
}

export default function NewManifest() {
  const s = useStore()
  const me = s.session
  const myCity = s.branches.find((b) => b.id === me.branchId).cityId
  const origin = myCity   // siempre la ciudad de la agencia del usuario
  const [dest, setDest] = useState('')
  const [date, setDate] = useState(localYmd())
  const [traveling, setTraveling] = useState(false)
  const [results, setResults] = useState(null)
  const [pick, setPick] = useState(null)
  const [pickHeight, setPickHeight] = useState(0)  // alto del modal de servicios, para que el de encomiendas mida igual
  const [selected, setSelected] = useState([])
  const [chosen, setChosen] = useState(null)      // servicio elegido en el paso 1, para volver sin perderlo
  const [anyType, setAnyType] = useState(false)    // mostrar también las marcadas con el otro tipo de servicio
  const closeWizard = () => { setAnyType(false); setPick(null); setResults(null); setChosen(null); setSelected([]) }
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(false)
  const [picked, setType] = useState(BUS)         // BUS | CARGO | CAR
  const [carDest, setCarDest] = useState('')
  const [carDate, setCarDate] = useState(localYmd())
  const [carBranch, setCarBranch] = useState('')    // Carguero: agencia de destino
  const [trip, setTrip] = useState(EMPTY_TRIP)      // Carguero: hora, conductores y placa (modal). Con konnect, conductores y placa guardan su id
  const [fleet, setFleet] = useState({ loading: false, error: '' })
  const kOn = konnectOn(s)
  const loadFleet = async () => {
    if (!konnectOn(getState())) return
    setFleet({ loading: true, error: '' })
    try { await refreshFleet(); setFleet({ loading: false, error: '' }) } catch (e) { setFleet({ loading: false, error: e.message }) }
  }
  const drivers = [...(s.konnectDrivers || [])].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const driverOpts = (except) => drivers.filter((d) => String(d.konnectId) !== except)
    .map((d) => ({ value: d.konnectId, label: `${d.name}${d.license ? '' : ' (sin licencia)'}` }))
  const busOpts = (s.konnect?.buses || []).filter((b) => b.patente)
    .map((b) => ({ value: b.id, label: `${b.patente}${b.numeracion && b.numeracion !== b.patente ? ` · Bus ${b.numeracion}` : ''}` }))
  const [car, setCar] = useState(EMPTY_CAR)
  const linked = konnectOn(s)
  const flow = newFlowOn(s)
  const type = picked === CARGO && !flow ? BUS : picked // Carguero solo existe con el nuevo flujo

  const cities = s.cities.filter((c) => c.status === 'Active').map((c) => ({ value: c.id, label: c.name }))
  // Con konnect, los destinos son las ciudades con servicio desde el origen elegido
  const reachable = linked ? konnectDestinations(s, origin) : null
  const destCities = cities.filter((c) => c.value !== origin && (!reachable || reachable.has(c.value)))
  const cityName = (id) => s.cities.find((c) => c.id === id)?.name

  const search = (e) => {
    e.preventDefault()
    if (!dest) { toast('Selecciona la ciudad de destino', 'err'); return }
    runSearch(date)
  }
  // Trae las salidas de konnect del día d (también desde el calendario del popup)
  const runSearch = async (d) => {
    if (linked) {
      setLoading(true)
      try { await loadDepartures(d) } catch (err) { toast(err.message, 'err') } finally { setLoading(false) }
    }
    // El manifiesto va del origen al destino buscado, aunque el bus siga hasta otra ciudad
    setResults(servicesOn(getState(), d).filter((sv) => serves(sv, origin, dest))
      .sort((a, b) => String(a.time).localeCompare(String(b.time)))
      .map((sv) => ({ ...sv, originCityId: origin, finalDestCityId: sv.destCityId, destCityId: dest })))
  }

  const eligible = pick ? eligibleFor(s, me.branchId, pick.destCityId, pick.kind || BUS, pick.destBranchId, anyType) : []
  // Por qué no sale una encomienda que sí está en el inventario: es del otro tipo o ya está en un manifiesto
  const otherType = pick && !anyType ? eligibleFor(s, me.branchId, pick.destCityId, pick.kind || BUS, pick.destBranchId, true).length - eligible.length : 0
  const taken = pick ? inOrigin(s, me.branchId, pick.destCityId, pick.destBranchId).filter((x) => x.manifestCode) : []

  // Salidas visibles en el popup: si la fecha es hoy, las que ya partieron solo con «Mostrar servicios en viaje»
  const nowHm = new Date().toTimeString().slice(0, 5)
  const shown = (results || []).filter((sv) => traveling || date !== localYmd() || sv.time >= nowHm)

  // Al elegir un servicio se abre (encima) el modal de encomiendas que van a ese destino; se marcan las necesarias
  const openPick = (sv) => {
    const miss = serviceMissing(s, sv)   // «Skip bus plate» / «Skip crew» saltan cada validación
    if (miss.length) { toast(serviceMissingMsg(miss), 'err'); return }
    setPickHeight(document.querySelector('.sv-modal')?.closest('.modal')?.offsetHeight || 0)
    // Al volver al paso 1 y avanzar otra vez se conserva lo marcado que siga disponible
    const free = eligibleFor(getState(), me.branchId, sv.destCityId, BUS, undefined, anyType).map((x) => x.code)
    setSelected((list) => list.filter((c) => free.includes(c)))
    setChosen(sv)
    setPick(sv)
  }

  // Carguero: con el destino y la agencia se abre el modal de los datos del viaje y sus encomiendas
  const cargoBranches = s.branches.filter((b) => b.status === 'Active' && b.cityId === carDest)
  const changeCarDest = (v) => {
    const list = s.branches.filter((b) => b.status === 'Active' && b.cityId === v)
    setCarDest(v); setCarBranch(list.length === 1 ? list[0].id : '')
  }
  const openCargo = (e) => {
    e.preventDefault()
    if (!carDest) { toast('Selecciona la ciudad de destino', 'err'); return }
    if (!carBranch) { toast('Selecciona la agencia de destino', 'err'); return }
    if (!carDate) { toast('Indica la fecha', 'err'); return }
    setTrip(EMPTY_TRIP); setSelected([]); loadFleet()
    setPick({ kind: CARGO, originCityId: myCity, destCityId: carDest, destBranchId: carBranch, date: carDate })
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
    const p = { kind: type, originCityId: myCity, destCityId: carDest, date: carDate, ...c, plate: c.plate.toUpperCase(), driverLicense: c.driverLicense.toUpperCase() }
    setPick(p)
    setSelected(eligibleFor(getState(), me.branchId, carDest, type).map((x) => x.code))
  }

  const create = () => {
    const sv = pick
    const cargo = sv.kind === CARGO
    // Con konnect se toma el conductor (y su licencia) y el bus elegidos de las listas
    const byId = (id) => (getState().konnectDrivers || []).find((d) => String(d.konnectId) === id)
    const d1 = kOn ? byId(trip.driver1) : null
    const d2 = kOn ? byId(trip.driver2) : null
    const bus = kOn ? (getState().konnect?.buses || []).find((b) => String(b.id) === trip.plate) : null
    const clean = (v) => String(v || '').trim().toUpperCase()
    const t = { time: trip.time, driver1: clean(kOn ? d1?.name : trip.driver1), driver2: clean(kOn ? d2?.name : trip.driver2), plate: clean(kOn ? bus?.patente : trip.plate) }
    if (cargo) {
      if (!t.time) { toast('Ingresa la hora de salida', 'err'); return }
      if (!t.driver1) { toast('Selecciona el Conductor 1', 'err'); return }
      if (kOn ? trip.driver1 === trip.driver2 : t.driver1 === t.driver2) { toast('El Conductor 2 debe ser distinto del Conductor 1', 'err'); return }
      if (!t.plate) { toast('Selecciona la placa del bus', 'err'); return }
    }
    if (!selected.length) { toast('Selecciona al menos una encomienda', 'err'); return }
    const st = getState()
    if (cargo && !grtSeriesEnough(st, me.branchId, selected.length)) { toast(GRT_SERIES_MSG, 'err'); return }
    const { series, number } = takeCorrelative(st, me.branchId, 'Manifiesto')
    if (!number) { toast('La agencia no tiene serie de manifiesto activa (Series y Correlativos)', 'err'); return }
    const base = { code: number, createdBy: me.name, originBranchId: me.branchId, originCityId: sv.originCityId, destCityId: sv.destCityId, date: new Date().toISOString(),
      shipmentCodes: selected, status: 'Creado', receivedAt: null, receivedCodes: [] }
    const m = cargo
      ? { ...base, type: CARGO, grtAuto: true, grtBy: me.id, destBranchId: sv.destBranchId, serviceId: null, service: null, travelDate: sv.date, departTime: t.time,
          vehicle: t.plate, busId: bus?.id ?? null, busNumber: bus?.numeracion || '', busBrand: bus?.marca || '',
          driver1: t.driver1, driver2: t.driver2 || '-', driverLicense: d1?.license || '', driver2License: d2?.license || '' }
      : sv.kind
      ? { ...base, type: sv.kind, serviceId: null, service: null, travelDate: sv.date, vehicle: sv.plate, permit: sv.permit,
          driver1: `${sv.driverName} ${sv.driverLast}`.toUpperCase(), driver2: '-', driverDoc: sv.driverDoc, driverLicense: sv.driverLicense }
      : { ...base, type: 'Bus', serviceId: sv.id, service: sv, travelDate: sv.date,
          driver1: sv.crew?.[0] || '-', driver2: sv.crew?.[1] || '-', vehicle: sv.plate || '-' }
    // Nuevo flujo: Buses y vehículo particular van sin GRT; las de Carguero las genera data/grt.js por detrás
    const invoiceQueue = flow || cargo || st.config.skipGrt ? st.invoiceQueue
      : [{ id: uid(), type: 'GRT', ref: number, client: '', status: 'Pendiente', attempts: 0, at: m.date }, ...st.invoiceQueue]
    setState({
      series, invoiceQueue,
      manifests: [m, ...st.manifests],
      shipments: st.shipments.map((x) => selected.includes(x.code) ? { ...x, manifestCode: number, ...(flow && sv.kind !== CAR ? { transport: cargo ? CARGO : BUS } : {}) } : x)
    }, { module: 'Manifiesto', action: 'Manifiesto creado', record: `Manifest(${number})`, after: `${sv.kind ? `${sv.kind.toLowerCase()} ${cargo ? t.plate : sv.plate}` : `servicio: ${sv.id}`}, encomiendas: ${selected.length}` })
    toast(`Manifiesto ${number} creado${cargo ? ': sus GRT se están generando' : ''}`)
    if (cargo) setDetail(m) // Carguero sigue directo hasta imprimir; en Bus el detalle se abre desde el N° de manifiesto
    if (sv.kind) { setCar(EMPTY_CAR); setCarDest(''); setCarBranch('') }
    closeWizard()
  }

  const cancelManifest = (m) => {
    if (!confirm(`¿Anular el manifiesto ${m.code}? Sus encomiendas vuelven a quedar libres.`)) return
    setState((st) => {
      const { patch, invoiceQueue } = dropGrts(st, m, m.shipmentCodes)
      return {
        invoiceQueue,
        manifests: st.manifests.map((x) => x.code === m.code ? { ...x, status: 'Anulado' } : x),
        shipments: st.shipments.map((x) => m.shipmentCodes.includes(x.code) ? { ...x, ...patch, manifestCode: null } : x)
      }
    }, { module: 'Manifiesto', action: 'Manifiesto anulado', record: `Manifest(${m.code})`, before: 'Creado', after: 'Anulado' })
  }

  // El elegido solo vale si sigue en la lista (se puede cambiar la fecha en el paso 1)
  const next = chosen && (results || []).find((x) => x.id === chosen.id)
  const mine = s.manifests.filter((m) => m.originBranchId === me.branchId)

  return (
    <>
      <PageHeader title="Nuevo Manifiesto" />
      <Card>
      <div className="mtype-row">
        {(flow || SHOW_CAR) && <div className="field">
          <span>Tipo</span>
          <div className={`mtype compact${flow && SHOW_CAR ? ' three' : ''}`} role="group" aria-label="Tipo de manifiesto">
            <button type="button" className={type === 'Bus' ? 'on' : ''} onClick={() => setType('Bus')} aria-pressed={type === 'Bus'} title="Servicio de Bus">
              <TypeIcon d={BUS_ICON} /><b>Bus</b>
            </button>
            {flow && <button type="button" className={type === CARGO ? 'on' : ''} onClick={() => setType(CARGO)} aria-pressed={type === CARGO}>
              <TypeIcon d={TRUCK_ICON} /><b>{CARGO}</b>
            </button>}
            {SHOW_CAR && <button type="button" className={type === CAR ? 'on' : ''} onClick={() => setType(CAR)} aria-pressed={type === CAR}>
              <TypeIcon d={CAR_ICON} /><b>{CAR}</b>
            </button>}
          </div>
        </div>}
      {type === CARGO ? (
        <form className="filters mtype-form" onSubmit={openCargo}>
          <Field label="Ciudad de Destino" required><Select value={carDest} onChange={changeCarDest} options={cities.filter((c) => c.value !== myCity)} /></Field>
          <Field label="Agencia destino" required><Select value={carBranch} disabled={!carDest} onChange={setCarBranch} options={cargoBranches.map((b) => ({ value: b.id, label: b.name }))} /></Field>
          <Field label="Fecha"><DateInput clearable={false} value={carDate} onChange={(e) => setCarDate(e.target.value)} /></Field>
          <button className="btn orange" type="submit">Buscar</button>
        </form>
      ) : type === CAR ? (
        <form className="mtype-form" onSubmit={openCar}>
            <div className="grid3">
              <Field label="Ciudad de Origen"><Select value={myCity} onChange={() => {}} options={cities} placeholder={null} disabled /></Field>
              <Field label="Ciudad de Destino"><Select value={carDest} onChange={setCarDest} options={cities.filter((c) => c.value !== myCity)} /></Field>
              <Field label="Fecha"><DateInput clearable={false} value={carDate} onChange={(e) => setCarDate(e.target.value)} /></Field>
              <Field label="Matrícula"><input value={car.plate} onChange={(e) => setCar({ ...car, plate: e.target.value })} /></Field>
              <Field label="Permiso de Circulación"><input value={car.permit} onChange={(e) => setCar({ ...car, permit: e.target.value })} /></Field>
              <Field label="Licencia del conductor"><input value={car.driverLicense} onChange={(e) => setCar({ ...car, driverLicense: e.target.value })} /></Field>
              <Field label="DNI del conductor"><input inputMode="numeric" maxLength={8} value={car.driverDoc} onChange={(e) => setCar({ ...car, driverDoc: e.target.value.replace(/\D/g, '').slice(0, 8) })} /></Field>
              <Field label="Nombre del Conductor"><input value={car.driverName} onChange={(e) => setCar({ ...car, driverName: e.target.value })} /></Field>
              <Field label="Apellido del conductor"><input value={car.driverLast} onChange={(e) => setCar({ ...car, driverLast: e.target.value })} /></Field>
            </div>
            <div className="mtype-submit"><button className="btn red" type="submit">Creación de Manifiesto de Buses</button></div>
        </form>
      ) : (
        <form className="filters mtype-form" onSubmit={search}>
          <Field label="Ciudad de Destino"><Select value={dest} onChange={setDest} options={destCities} /></Field>
          <Field label="Fecha"><DateInput clearable={false} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <button className="btn orange" type="submit" disabled={loading}>{loading ? 'Consultando konnect…' : 'Buscar'}</button>
        </form>
      )}
      </div>
      </Card>
      <Card title="Manifiesto creado" className="ct-list">
        <DataTable rows={mine} columns={[
          { label: 'Codigo', render: (m) => <button className="link" onClick={() => setDetail(m)}>{m.code}</button> },
          { label: 'Número De Servicio.', render: (m) => m.type !== BUS ? '-' : serviceLabel(s, m.service, m.serviceId) },
          { label: 'Tipo', key: 'type' },
          { label: 'Ruta', render: (m) => `${cityName(m.originCityId)} → ${cityName(m.destCityId)}` },
          { label: 'Fecha De Creación', render: (m) => fmtDateTime(m.date) },
          { label: 'Estado', render: (m) => <Badge>{m.status}</Badge> },
          { label: 'Artículos', render: (m) => m.shipmentCodes.length },
          { label: 'Acciones', render: (m) => (
            <div className="row gap-s">
              {m.status === 'Creado' && <button className="btn ghost xs danger" onClick={() => cancelManifest(m)}>Anular</button>}
              <button className="btn ghost xs" onClick={() => setDetail(m)}>Ver</button>
            </div>
          ) }
        ]} />
      </Card>

      {/* Mientras se eligen las encomiendas, el de servicios se oculta; al cancelar vuelve a aparecer */}
      {results && !pick && (
        <Modal wide width={1250} footerCenter title={`Nuevo manifiesto · ${cityName(origin)} → ${cityName(dest)} · ${date.split('-').reverse().join('/')}`} onClose={closeWizard} footer={<>
          <button className="btn ghost" onClick={closeWizard}>Cancelar</button>
        </>}>
            <Steps now={1} onNext={next ? () => openPick(next) : undefined} />
            <div className="wiz-box">
            <div className="sv-bar sv-modal">
              {can(s, 'Allow to show in journey services') && <button type="button" className="link coral" onClick={() => setTraveling(!traveling)}>{traveling ? 'Ocultar servicios en viaje' : 'Mostrar servicios en viaje'}</button>}
              <label className="sv-day">{loading ? 'Consultando konnect…' : 'Fecha'}
                <DateInput clearable={false} value={date} disabled={loading} onChange={(e) => { const d = e.target.value; if (!d) return; setDate(d); runSearch(d) }} />
              </label>
            </div>
            <p className="muted sv-hint">Elige un servicio para seleccionar las encomiendas del manifiesto.</p>
            <DataTable rowClass={(x) => `sv-row ${serviceMissing(s, x).length ? 'off' : ''} ${next?.id === x.id ? 'on' : ''}`} onRowClick={(x) => openPick(x)} rows={shown} empty={traveling || date !== localYmd() ? 'No hay salidas para esta ruta y fecha' : 'No hay servicios por salir. Pulsa «Mostrar servicios en viaje» para ver los que ya partieron.'} columns={[
              { label: 'ID Del Servicio', render: (x) => serviceLabel(s, x) },
              { label: 'Ruta', render: (x) => <span title={`Recorrido del bus: ${(x.stopCityIds || []).map(cityName).join(' → ')}`}>{cityName(x.originCityId)} → {cityName(x.destCityId)}</span> },
              { label: 'Tipo De Servico', render: (x) => s.serviceTypes.find((t) => t.id === x.serviceTypeId)?.name },
              { label: 'Tiempo', key: 'time' },
              { label: 'Tripulantes', render: (x) => (x.crew || []).filter((c) => c !== '-').join(', ') || (x.source === 'konnect' ? 'Sin despacho' : '-') },
              { label: 'N° De Bus', render: (x) => x.bus || '-' },
              { label: 'Placa', render: (x) => x.plate || '-' },
              { label: '', render: (x) => <span className="sv-radio" title={serviceMissing(s, x).length ? serviceMissingMsg(serviceMissing(s, x)) : 'Elegir este servicio'} /> }
            ]} />
            </div>
        </Modal>
      )}
      {pick && (
        <Modal wide width={1250} height={pick.kind ? undefined : pickHeight || undefined} footerCenter title={pick.kind === CARGO
          ? `Nuevo manifiesto · Carguero (${cityName(pick.originCityId)} → ${cityName(pick.destCityId)}, ${branchName(s, pick.destBranchId)}, ${pick.date.split('-').reverse().join('/')})`
          : pick.kind
          ? `Nuevo manifiesto · ${pick.kind} ${pick.plate} (${cityName(pick.originCityId)} → ${cityName(pick.destCityId)}, ${pick.date.split('-').reverse().join('/')})`
          : `Nuevo manifiesto · Servicio ${serviceLabel(s, pick)} (${cityName(pick.originCityId)} → ${cityName(pick.destCityId)}, ${pick.time})`} onClose={closeWizard} footer={<>
          <button className="btn ghost" onClick={closeWizard}>Cancelar</button>
          <button className="btn orange" disabled={!selected.length} onClick={create}>{pick.kind === CARGO ? 'Crear' : flow ? 'Crear Manifiesto' : 'Aceptar'} ({selected.length})</button>
        </>}>
          {!pick.kind && <Steps now={2} onPrev={() => setPick(null)} />}
          {pick.kind === CARGO && (
            <div className="grid4 cargo-trip">
              <Field label="Hora de salida" required><input type="time" value={trip.time} onChange={(e) => setTrip({ ...trip, time: e.target.value })} /></Field>
              <Field label="Conductor 1" required>{kOn
                ? <Select value={trip.driver1} onChange={(v) => setTrip({ ...trip, driver1: v })} options={driverOpts(trip.driver2)} />
                : <input value={trip.driver1} onChange={(e) => setTrip({ ...trip, driver1: e.target.value })} />}</Field>
              <Field label="Conductor 2">{kOn
                ? <Select value={trip.driver2} onChange={(v) => setTrip({ ...trip, driver2: v })} options={driverOpts(trip.driver1)} />
                : <input value={trip.driver2} onChange={(e) => setTrip({ ...trip, driver2: e.target.value })} />}</Field>
              <Field label="Placa del Bus" required>{kOn
                ? <Select value={trip.plate} onChange={(v) => setTrip({ ...trip, plate: v })} options={busOpts} />
                : <input value={trip.plate} maxLength={10} onChange={(e) => setTrip({ ...trip, plate: e.target.value.toUpperCase() })} />}</Field>
            </div>
          )}
          {pick.kind === CARGO && kOn && fleet.loading && (!drivers.length || !busOpts.length) && <p className="muted small">Cargando conductores y placas de konnect…</p>}
          {pick.kind === CARGO && kOn && fleet.error && <p className="muted small">No se pudo actualizar la lista de konnect: {fleet.error}. <button type="button" className="link coral" onClick={loadFleet}>Reintentar</button></p>}
          <div className={pick.kind ? undefined : 'wiz-box'}>
          <p className="muted">Encomiendas{flow ? ` de ${pick.kind === CARGO ? 'Carguero' : 'Buses'}` : ''} en origen de tu agencia que van a {pick.destBranchId ? branchName(s, pick.destBranchId) : cityName(pick.destCityId)} y aún no están en un manifiesto.{pick.kind === CARGO && ' Al crearlo, sus GRT se generan y se envían al facturador por detrás.'}</p>
          {otherType > 0 && <p className="small pick-note">Hay {otherType} más hacia este destino marcada{otherType > 1 ? 's' : ''} como {pick.kind === CARGO ? 'Buses' : 'Carguero'}. <button type="button" className="link coral" onClick={() => setAnyType(true)}>Mostrarla{otherType > 1 ? 's' : ''} también</button></p>}
          {taken.length > 0 && <p className="small pick-note">{taken.length} ya está{taken.length > 1 ? 'n' : ''} en un manifiesto sin generar: {[...new Set(taken.map((x) => x.manifestCode))].join(', ')}.</p>}
          {eligible.length === 0 ? <p className="empty">No hay encomiendas pendientes para este destino.</p> : (
            <table className="tbl">
              <thead><tr>
                <th className="ck-col"><input type="checkbox" className="md-check" aria-label="Seleccionar todo" checked={eligible.length > 0 && selected.length === eligible.length} onChange={(e) => setSelected(e.target.checked ? eligible.map((x) => x.code) : [])} /></th>
                <th>Código</th><th>Descripción</th><th>Comentarios</th><th>Destinatario</th><th>Sucursal destino</th><th>Artículos</th><th>Pago</th>
              </tr></thead>
              <tbody>{eligible.map((x) => (
                <tr key={x.code} className="sv-ship" onClick={(e) => { if (e.target.tagName !== 'INPUT') setSelected(selected.includes(x.code) ? selected.filter((c) => c !== x.code) : [...selected, x.code]) }}>
                  <td className="ck-col"><input type="checkbox" className="md-check" aria-label={`Seleccionar ${x.code}`} checked={selected.includes(x.code)} onChange={(e) => setSelected(e.target.checked ? [...selected, x.code] : selected.filter((c) => c !== x.code))} /></td>
                  <td>{x.code}</td><td>{x.items.map((i) => `${i.qty} ${i.desc}`).join(', ').toUpperCase()}</td><td>{x.items.map((i) => i.comment).filter(Boolean).join(', ').toUpperCase() || '-'}</td><td>{x.receiver.name}</td><td>{branchName(s, x.destBranchId)}</td>
                  <td>{x.items.reduce((a, i) => a + i.qty, 0)}</td><td>{x.paid ? 'Pagado' : 'Por pagar'}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          </div>
        </Modal>
      )}
      {detail && <ManifestDetail manifest={detail} onClose={() => setDetail(null)} />}
    </>
  )
}
