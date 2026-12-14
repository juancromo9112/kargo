import { useMemo, useState } from 'react'
import { useStore, setState, getState, shipmentCode, split, money, branchName, takeCorrelative, uid, fmtDateTime, localYmd } from '../data/store.js'
import { ID_TYPES } from '../data/seed.js'
import { Card, Field, Select, Modal, toast } from '../components/ui.jsx'

/*
  Nuevo envío: mismo flujo que la lección «Crear encomiendas» de la Librería.
  1. Pago (tipo + Boleta/Factura; Factura → remitente con RUC y casilla «Información de cliente»)
  2. Remitente (documento, nombre, teléfono, dirección, código de seguridad ×2)
  3. Destinatario (+ ciudad y sucursal de destino; hasta 3 destinatarios opcionales)
  4. Artículos (precarga opcional) y, si está activo, Entrega a Domicilio como un artículo más
  5. Con «Allow new Manifest creation flow» activo: tipo de servicio + botón del bus para asignar el servicio
  6. Guardar → comprobante → (con servicio) Generar GRT → Encomienda creada
*/

const PRELOADS = [
  { name: 'Sobre Documentos', weight: 0.5, price: 15 },
  { name: 'Paquete Pequeño', weight: 1, price: 25 },
  { name: 'Bolsa Grande', weight: 1, price: 30 },
  { name: 'Caja Pequeña', weight: 2, price: 20 },
  { name: 'Caja Grande', weight: 5, price: 45 }
]
const DOC_LEN = { DNI: 8, RUC: 11 }
const emptyPerson = () => ({ idType: 'DNI', doc: '', name: '', phone: '' })
const emptyItem = () => ({ id: uid(), preload: '', desc: '', qty: 1, weight: '', comment: '', price: '' })
const initial = () => ({
  paymentType: 'Efectivo', docType: 'Boleta',
  sender: { ...emptyPerson(), address: '' }, code: '', code2: '',
  clientOn: false, client: emptyPerson(),
  receiver: emptyPerson(), destCityId: '', destBranchId: '',
  alt: false, extras: [emptyPerson()],
  home: false, homeAddress: '', homeCharge: '',
  items: [emptyItem()], serviceTypeId: '', serviceId: ''
})
const digits = (v) => v.replace(/\D/g, '')
const decimal = (v) => v.replace(/[^\d.]/g, '')

// Mismas validaciones de persona que la Librería: DNI 8, RUC 11, teléfono 9 dígitos
const personError = (p, label) => {
  if (!p.doc.trim()) return `Ingresa el N° de documento ${label}.`
  const len = DOC_LEN[p.idType]
  if (len && p.doc.length !== len) return `El ${p.idType} ${label} debe tener ${len} dígitos.`
  if (!p.name.trim()) return `Ingresa el nombre completo ${label}.`
  if (!p.phone.trim()) return `Ingresa el teléfono ${label}.`
  if (p.phone.length !== 9) return `El teléfono ${label} debe tener 9 dígitos.`
  return ''
}

// Busca en envíos anteriores a una persona por su documento, para autocompletar
const findPerson = (doc) => {
  if (!doc) return null
  for (const x of getState().shipments) {
    for (const p of [x.sender, x.receiver, x.client, ...(x.altReceivers || [])]) if (p?.doc === doc) return p
  }
  return null
}

// Íconos de línea de la sección, en el color del sistema (currentColor = rojo)
const SEC_PATHS = {
  card: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11ZM3 10h18M7 15h4',
  sender: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 11-5.7M17 15v6m-3-3h6',
  receiver: 'M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5v-9ZM12 12l8.5-4.5M12 12 3.5 7.5M12 12v9',
  pin: 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  bus: 'M6 17h12M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5V17H5zM5 11h14M8 20v-3M16 20v-3M8.5 14h.01M15.5 14h.01',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  check: 'm6 12.5 4 4L18 8.5'
}
const SecIcon = ({ name, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={SEC_PATHS[name]} /></svg>
)

/* ---------- Comprobante ---------- */
export function Ticket({ shipment, onClose, title = 'Detalle del envío', primary = 'Imprimir', onPrimary }) {
  const s = useStore()
  const t = split(shipment.total)
  const sv = shipment.serviceId && s.services.find((x) => x.id === shipment.serviceId)
  const extras = shipment.altReceivers || (shipment.altReceiver ? [shipment.altReceiver] : [])
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cerrar</button>
      <button className="btn red" onClick={() => { window.print(); onPrimary?.() }}>{primary}</button>
    </>}>
      <div className="ticket print-area">
        <h3>{s.company.operatorName || s.company.name}</h3>
        {s.company.ruc && <p className="c"><b>RUC:</b> {s.company.ruc}</p>}
        <p className="c">{branchName(s, shipment.originBranchId)}</p>
        <p className="c"><strong>{shipment.docNumber ? `${shipment.docType === 'Factura' ? 'FACTURA' : 'BOLETA'} ELECTRÓNICA ${shipment.docNumber}` : 'POR PAGAR · comprobante al entregar'}</strong></p>
        <hr />
        <p><b>N° OT:</b> {shipment.code}</p>
        <p><b>Tipo de pago:</b> {shipment.paymentType.toUpperCase()}</p>
        {!shipment.paid && <p><b>Cobro:</b> en destino, al entregar la encomienda</p>}
        <p><b>Fecha de emisión:</b> {fmtDateTime(shipment.createdAt)}</p>
        <hr />
        <p><b>Remitente:</b> {shipment.sender.name} ({shipment.sender.idType} {shipment.sender.doc})</p>
        {shipment.client && <p><b>Cliente:</b> {shipment.client.name} ({shipment.client.idType} {shipment.client.doc})</p>}
        <p><b>Destinatario:</b> {shipment.receiver.name} ({shipment.receiver.idType} {shipment.receiver.doc})</p>
        {extras.map((p) => <p key={p.doc}><b>También recibe:</b> {p.name} ({p.idType || 'Doc.'} {p.doc})</p>)}
        <p><b>Destino:</b> {branchName(s, shipment.destBranchId)}</p>
        {shipment.homeDelivery && <p><b>Entrega a domicilio:</b> {shipment.homeDelivery.address}</p>}
        {sv && <p><b>Servicio:</b> {sv.id} · {sv.time} · Bus {sv.bus}</p>}
        <hr />
        {shipment.items.map((i) => <p key={i.id} className="row between"><span>{i.qty} × {i.desc}{i.weight ? ` (${i.weight} kg)` : ''}</span><span>{money(i.price)}</span></p>)}
        {shipment.homeCharge > 0 && <p className="row between"><span>Domicilio</span><span>{money(shipment.homeCharge)}</span></p>}
        <hr />
        <p className="row between"><span>Op. gravada</span><span>{money(t.gravada)}</span></p>
        <p className="row between"><span>I.G.V (18%)</span><span>{money(t.igv)}</span></p>
        <p className="row between big"><span>Total</span><span>{money(t.total)}</span></p>
        {s.terms.qr && <div className="qr" title="QR de términos y condiciones" />}
        <small>{s.terms.text}</small>
        <p><b>Usuario:</b> {shipment.createdBy}</p>
      </div>
    </Modal>
  )
}

/* ---------- Guía de remisión del transportista ---------- */
function GrtDoc({ shipment, onClose }) {
  const s = useStore()
  const sv = s.services.find((x) => x.id === shipment.serviceId)
  const weight = shipment.items.reduce((a, i) => a + (+i.weight || 0) * (+i.qty || 1), 0)
  const origin = s.branches.find((b) => b.id === shipment.originBranchId)
  const dest = s.branches.find((b) => b.id === shipment.destBranchId)
  return (
    <Modal title="Imprimir GRT" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cerrar</button>
      <button className="btn red" onClick={() => { window.print(); onClose() }}>Imprimir</button>
    </>}>
      <div className="ticket print-area">
        <div className="grt-box">
          <b>RUC: {s.company.ruc || '-'}</b>
          <b>GUÍA DE REMISIÓN PARA TRANSPORTISTA</b>
          <b>N° {shipment.grtNumber}</b>
        </div>
        <p className="c"><b>{s.company.operatorName || s.company.name}</b></p>
        <p className="c"><b>Fecha de emisión:</b> {fmtDateTime(shipment.createdAt)}</p>
        <hr />
        <p><b>Cliente:</b> {shipment.sender.name} ({shipment.sender.idType} {shipment.sender.doc})</p>
        <p><b>Punto de partida:</b> {shipment.sender.address} · {origin?.name}</p>
        <p><b>Punto de llegada:</b> {dest?.name}</p>
        <p><b>Motivo:</b> VENTA · <b>U. de medida:</b> KGM · <b>Peso bruto:</b> {weight.toFixed(2)}</p>
        <hr />
        {shipment.items.map((i) => <p key={i.id} className="row between"><span>{i.qty} NIU · {i.desc}</span><span>{shipment.code}</span></p>)}
        <hr />
        <p><b>Conductor:</b> {sv?.crew[0]}</p>
        <p><b>Vehículo (placa):</b> {sv?.plate} · <b>Bus:</b> {sv?.bus}</p>
        <p><b>Manifiesto:</b> {shipment.manifestCode}</p>
      </div>
    </Modal>
  )
}

/* ---------- Fila de persona (Tipo ID, documento, nombre, teléfono) ---------- */
function PersonRow({ p, onChange, lockIdType, nameLabel = 'Nombre completo', bad = {}, onAdd, onRemove }) {
  const len = DOC_LEN[p.idType]
  const set = (patch) => onChange({ ...p, ...patch })
  const fill = () => {
    const found = findPerson(p.doc.trim())
    if (found && !p.name) { set({ name: found.name, phone: p.phone || found.phone || '', ...(found.address && 'address' in p && !p.address ? { address: found.address } : {}) }); toast('Cliente encontrado: datos completados') }
  }
  return (
    <div className="grid4">
      <Field label="Tipo ID" required>
        <Select value={p.idType} disabled={lockIdType} onChange={(v) => set({ idType: v, doc: '' })} options={ID_TYPES} placeholder={null} />
      </Field>
      <Field label="N° Documento" required>
        <input className={bad.doc ? 'invalid' : ''} inputMode={len ? 'numeric' : 'text'} maxLength={len || 12} value={p.doc}
          onChange={(e) => set({ doc: len ? digits(e.target.value) : e.target.value.toUpperCase() })} onBlur={fill} />
      </Field>
      <Field label={nameLabel} required>
        <input className={bad.name ? 'invalid' : ''} value={p.name} onChange={(e) => set({ name: e.target.value.toUpperCase() })} />
      </Field>
      <Field label="Teléfono" required>
        <div className="row gap">
          <input className={bad.phone ? 'invalid' : ''} inputMode="tel" maxLength={9} value={p.phone} onChange={(e) => set({ phone: digits(e.target.value) })} />
          {onAdd && <button type="button" className="round-btn add" onClick={onAdd} aria-label="Agregar otro destinatario" title="Agregar otro destinatario"><SecIcon name="plus" size={15} /></button>}
          {onRemove && <button type="button" className="round-btn" onClick={onRemove} aria-label="Quitar destinatario" title="Quitar destinatario"><SecIcon name="trash" size={15} /></button>}
        </div>
      </Field>
    </div>
  )
}

/* ---------- Modal de servicios (botón del bus) ---------- */
function ServiceModal({ services, typeName, current, onConfirm, onClose }) {
  const [picked, setPicked] = useState(current || (services.length === 1 ? services[0].id : ''))
  return (
    <Modal title="Asignar servicio" onClose={onClose} wide footer={<>
      <button className="btn ghost" onClick={onClose}>Cancelar</button>
      <button className="btn red" disabled={!picked} onClick={() => onConfirm(picked)}>Confirmar</button>
    </>}>
      <p className="muted small">Servicios de hoy ({localYmd().split('-').reverse().join('/')}) para la ruta y el tipo «{typeName}».</p>
      {services.length === 0
        ? <p className="muted">No hay servicios de ese tipo para esta ruta. Elige otro tipo de servicio.</p>
        : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>ID del servicio</th><th>Tipo de servicio</th><th>Hora</th><th>Tripulantes</th><th>N° de bus</th><th>Placa</th><th /></tr></thead>
              <tbody>
                {services.map((sv) => (
                  <tr key={sv.id} className={picked === sv.id ? 'row-on' : ''} onClick={() => setPicked(sv.id)} style={{ cursor: 'pointer' }}>
                    <td>{sv.id}</td><td>{typeName}</td><td>{sv.time}</td>
                    <td className="small">Conductor 1: {sv.crew[0]}<br />Conductor 2: {sv.crew[1]}</td>
                    <td>{sv.bus}</td><td>{sv.plate}</td>
                    <td><label className="check"><input type="radio" name="svc" checked={picked === sv.id} onChange={() => setPicked(sv.id)} /> {picked === sv.id ? 'Selected' : 'Select'}</label></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Modal>
  )
}

export default function Shipments() {
  const s = useStore()
  const me = s.session
  const [f, setF] = useState(initial)
  const [errors, setErrors] = useState({})
  const [stage, setStage] = useState('form') // form | receipt | grt-prompt | grt | done
  const [result, setResult] = useState(null)
  const [svcModal, setSvcModal] = useState(false)
  const set = (patch) => setF((x) => ({ ...x, ...patch }))

  const withGrt = !!s.config.newManifestFlow
  const myBranch = s.branches.find((b) => b.id === me.branchId)
  const payTypes = s.paymentByRole[me.roleId] || ['Efectivo']
  const cities = s.cities.filter((c) => c.status === 'Active' && c.id !== myBranch.cityId)
  const destBranches = s.branches.filter((b) => b.status === 'Active' && b.cityId === f.destCityId)
  const routeRate = s.rates.routes.find((r) => r.originCityId === myBranch.cityId && r.destCityId === f.destCityId)
  const autoPrice = !s.rates.freePrice && routeRate
  const invoice = f.docType === 'Factura'
  const serviceTypes = s.serviceTypes.filter((x) => x.status === 'Active')
  const routeServices = s.services.filter((sv) => sv.originCityId === myBranch.cityId && sv.destCityId === f.destCityId && sv.serviceTypeId === f.serviceTypeId)
  const service = f.serviceId && s.services.find((x) => x.id === f.serviceId)

  const items = useMemo(() => f.items.map((i) => autoPrice
    ? { ...i, price: +(Math.max(+i.weight || 0, s.rates.minWeight) * routeRate.perKg * (+i.qty || 1)).toFixed(2) }
    : i), [f.items, autoPrice, routeRate, s.rates.minWeight])
  const homeOn = s.config.homeDelivery && f.home
  const homeCharge = homeOn ? +f.homeCharge || 0 : 0
  const total = items.reduce((a, i) => a + (+i.price || 0), 0) + homeCharge
  const t = split(total)

  const setItem = (id, patch) => set({ items: f.items.map((i) => i.id === id ? { ...i, ...patch } : i) })
  // Factura → el remitente es una empresa con RUC; Boleta → DNI
  const changeDoc = (d) => set({ docType: d, sender: { ...f.sender, idType: d === 'Factura' ? 'RUC' : 'DNI', doc: '' }, ...(d === 'Boleta' ? { clientOn: false } : {}) })
  // Si cambia la ciudad o el tipo de servicio, el servicio elegido ya no vale
  const changeCity = (v) => set({ destCityId: v, destBranchId: '', serviceId: '' })
  const changeType = (v) => set({ serviceTypeId: v, serviceId: '' })

  // Devuelve { mensaje, campos con error } con el orden de revisión de la Librería
  const validate = () => {
    const bad = {}
    const fail = (msg, ...keys) => { keys.forEach((k) => { bad[k] = true }); return { msg, bad } }
    const person = (p, label, prefix) => {
      const m = personError(p, label)
      if (!m) return null
      const key = m.includes('documento') || m.includes(p.idType) ? 'doc' : m.includes('nombre') ? 'name' : 'phone'
      return fail(m, `${prefix}.${key}`)
    }
    if (!f.paymentType) return fail('Selecciona el tipo de pago.')
    let r = person(f.sender, 'del remitente', 's'); if (r) return r
    if (!f.sender.address.trim()) return fail('Ingresa la dirección del remitente.', 's.address')
    if (f.code.length < 4) return fail('El código de seguridad debe tener al menos 4 caracteres.', 'code')
    if (f.code !== f.code2) return fail('El código de seguridad y su confirmación no coinciden.', 'code2')
    if (invoice && f.clientOn) { r = person(f.client, 'del cliente', 'c'); if (r) return r }
    r = person(f.receiver, 'del destinatario', 'r'); if (r) return r
    if (!f.destCityId) return fail('Selecciona la ciudad de destino.', 'destCityId')
    if (!f.destBranchId) return fail('Selecciona la sucursal de destino.', 'destBranchId')
    if (f.alt) for (let n = 0; n < f.extras.length; n += 1) { r = person(f.extras[n], 'del destinatario opcional', `x${n}`); if (r) return r }
    for (let n = 0; n < items.length; n += 1) {
      if (!items[n].desc.trim()) return fail(`Ingresa la descripción del artículo ${n + 1}.`, `item${n}`)
      if (!(+items[n].qty > 0)) return fail(`Ingresa la cantidad del artículo ${n + 1}.`, `item${n}`)
      if (!(+items[n].price > 0)) return fail(`Ingresa el precio del artículo ${n + 1}.`, `item${n}`)
    }
    if (homeOn) {
      if (!f.homeAddress.trim()) return fail('Ingresa la dirección de entrega a domicilio.', 'homeAddress')
      if (!(+f.homeCharge > 0)) return fail('Ingresa el precio adicional de la entrega a domicilio.', 'homeCharge')
    }
    if (!f.serviceTypeId) return fail('Selecciona el tipo de servicio.', 'serviceTypeId')
    if (withGrt && !f.serviceId) return fail('Asigna el servicio con el botón del bus.', 'serviceId')
    return null
  }

  const openServices = () => {
    if (!f.destCityId) { toast('Primero selecciona la ciudad de destino.', 'err'); return }
    if (!f.serviceTypeId) { toast('Primero selecciona el tipo de servicio.', 'err'); return }
    setSvcModal(true)
  }

  const save = () => {
    const v = validate()
    if (v) { setErrors(v.bad); toast(v.msg, 'err'); return }
    setErrors({})
    const porPagar = f.paymentType === 'Por pagar'
    const st = getState()
    let docNumber = null
    let series = st.series
    if (!porPagar) ({ series, number: docNumber } = takeCorrelative(st, me.branchId, f.docType))
    const extras = f.alt ? f.extras.map((p) => ({ ...p })) : []
    const shipment = {
      code: shipmentCode(porPagar), docType: f.docType, docNumber, paymentType: f.paymentType, paid: !porPagar,
      sender: { ...f.sender }, client: invoice && f.clientOn ? { ...f.client } : null,
      receiver: { ...f.receiver }, securityCode: f.code,
      altReceivers: extras, altReceiver: extras[0] || null,
      homeDelivery: homeOn ? { address: f.homeAddress } : null, homeCharge,
      originBranchId: me.branchId, destBranchId: f.destBranchId,
      items: items.map((i) => ({ ...i, qty: +i.qty, weight: +i.weight || 0, price: +i.price })),
      serviceTypeId: f.serviceTypeId, serviceId: withGrt ? f.serviceId : null, grtNumber: null,
      total, status: 'Origen', manifestCode: null,
      createdAt: new Date().toISOString(), createdBy: me.name, receivedAt: null, deliveredAt: null
    }
    const payer = shipment.client || shipment.sender
    const accounting = docNumber && st.config.accountingPush
      ? [{ id: uid(), shipment: shipment.code, doc: `${f.docType} ${docNumber}`, kind: 'Venta', client: payer.name, clientDoc: payer.doc, amount: total, at: shipment.createdAt, status: 'Pendiente', retries: 0, error: '-' }, ...st.accounting]
      : st.accounting
    setState({ shipments: [shipment, ...st.shipments], series, accounting },
      { module: 'Envíos', action: 'Envío creado', record: `Shipment(${shipment.code})`, after: `total: ${total.toFixed(2)}, pago: ${f.paymentType}${shipment.serviceId ? `, servicio: ${shipment.serviceId}` : ''}` })
    setResult(shipment)
    setStage('receipt')
  }

  const afterReceipt = () => setStage(result?.serviceId ? 'grt-prompt' : 'done')

  // Genera la GRT y pone la encomienda en el manifiesto de su servicio (lo crea si aún no existe)
  const generateGrt = () => {
    const st = getState()
    const sv = st.services.find((x) => x.id === result.serviceId)
    const g = takeCorrelative(st, me.branchId, 'GRT')
    let series = g.series
    let manifests = st.manifests
    let m = manifests.find((x) => x.serviceId === sv.id && x.originBranchId === me.branchId && x.status === 'Creado' && localYmd(x.date) === localYmd())
    if (m) {
      manifests = manifests.map((x) => x.code === m.code ? { ...x, shipmentCodes: [...x.shipmentCodes, result.code] } : x)
    } else {
      const mc = takeCorrelative({ ...st, series }, me.branchId, 'Manifiesto')
      series = mc.series
      m = {
        code: mc.number || `ME-${sv.id}`, type: 'Bus', serviceId: sv.id, originBranchId: me.branchId, originCityId: sv.originCityId, destCityId: sv.destCityId,
        date: new Date().toISOString(), driver1: sv.crew[0], driver2: sv.crew[1], vehicle: sv.plate,
        shipmentCodes: [result.code], status: 'Creado', receivedAt: null, receivedCodes: []
      }
      manifests = [m, ...manifests]
    }
    const grtNumber = g.number || `GRT-${result.code}`
    const updated = { ...result, grtNumber, manifestCode: m.code }
    setState({
      series, manifests,
      shipments: st.shipments.map((x) => x.code === result.code ? updated : x),
      invoiceQueue: [{ id: uid(), type: 'GRT', ref: grtNumber, client: result.sender.name, status: 'Pendiente', attempts: 0, at: new Date().toISOString() }, ...st.invoiceQueue]
    }, { module: 'Envíos', action: 'GRT generada', record: `Shipment(${result.code})`, after: `GRT ${grtNumber}, manifiesto ${m.code}` })
    setResult(updated)
    setStage('grt')
  }

  const reset = () => { setF(initial()); setErrors({}); setStage('form'); setResult(null) }
  const bad = (prefix) => Object.fromEntries(Object.keys(errors).filter((k) => k.startsWith(`${prefix}.`)).map((k) => [k.slice(prefix.length + 1), true]))
  const err = (k) => errors[k] ? 'invalid' : ''

  if (stage === 'done' && result) {
    return (
      <div className="ship-done">
        <span className="ship-done-ico"><SecIcon name="check" size={30} /></span>
        <h2>Encomienda creada</h2>
        <p>
          Envío <strong>{result.code}</strong> de {myBranch.name} a {branchName(s, result.destBranchId)}
          {result.grtNumber ? <> con su GRT <strong>{result.grtNumber}</strong>, en el manifiesto <strong>{result.manifestCode}</strong> del servicio {result.serviceId}.</> : '.'}
        </p>
        <div className="row gap center">
          <button className="btn ghost" onClick={() => setStage('receipt-again')}>Ver comprobante</button>
          <button className="btn red" onClick={reset}>Registrar otra encomienda</button>
        </div>
      </div>
    )
  }

  return (
    <div className="ship-grid">
      <div>
        <div className="page-head">
          <div><h1>Nuevo envío</h1></div>
          <span className="chip"><SecIcon name="pin" size={14} /> {myBranch.name}</span>
        </div>

        <Card title="Pago" icon={<SecIcon name="card" />}>
          <div className="grid2">
            <Field label="Tipo de pago" required>
              <Select value={f.paymentType} onChange={(v) => set({ paymentType: v })} options={payTypes} placeholder={null} />
            </Field>
            <Field label="Documento Fiscal" required>
              <div className="seg" role="radiogroup" aria-label="Documento fiscal">
                {['Boleta', 'Factura'].map((d) => (
                  <button key={d} type="button" role="radio" aria-checked={f.docType === d} className={f.docType === d ? 'on' : ''} onClick={() => changeDoc(d)}>{d}</button>
                ))}
              </div>
            </Field>
          </div>
          {f.paymentType === 'Por pagar' && <p className="muted small">Por pagar: el comprobante se emite y se cobra en destino, al entregar la encomienda.</p>}
        </Card>

        <Card title="Datos Remitente" icon={<SecIcon name="sender" />}>
          <PersonRow p={f.sender} onChange={(p) => set({ sender: p })} lockIdType={invoice} nameLabel={invoice ? 'Razón social' : 'Nombre completo'} bad={bad('s')} />
          <Field label="Dirección" required><input className={err('s.address')} value={f.sender.address} onChange={(e) => set({ sender: { ...f.sender, address: e.target.value } })} /></Field>
          <div className="grid2">
            <Field label="Código de Seguridad" required><input className={err('code')} type="password" maxLength={6} value={f.code} onChange={(e) => set({ code: e.target.value })} placeholder="Mínimo 4 caracteres" /></Field>
            <Field label="Confirmar Código" required><input className={err('code2')} type="password" maxLength={6} value={f.code2} onChange={(e) => set({ code2: e.target.value })} /></Field>
          </div>
          {invoice && (
            <>
              <label className="check"><input type="checkbox" checked={f.clientOn} onChange={(e) => set({ clientOn: e.target.checked })} /> Información de cliente</label>
              {f.clientOn && <PersonRow p={f.client} onChange={(p) => set({ client: p })} bad={bad('c')} />}
            </>
          )}
        </Card>

        <Card title="Datos Destinatario" icon={<SecIcon name="receiver" />}>
          <PersonRow p={f.receiver} onChange={(p) => set({ receiver: p })} bad={bad('r')} />
          <div className="grid2">
            <Field label="Ciudad de Destino" required>
              <Select className={err('destCityId')} value={f.destCityId} onChange={changeCity} options={cities.map((c) => ({ value: c.id, label: c.name }))} />
            </Field>
            <Field label="Sucursal de destino" required>
              <Select className={err('destBranchId')} value={f.destBranchId} disabled={!f.destCityId} onChange={(v) => set({ destBranchId: v })} options={destBranches.map((b) => ({ value: b.id, label: b.name }))} />
            </Field>
          </div>
          <label className="check"><input type="checkbox" checked={f.alt} onChange={(e) => set({ alt: e.target.checked })} /> Destinatario opcional</label>
          {f.alt && f.extras.map((p, n) => (
            <PersonRow key={n} p={p} bad={bad(`x${n}`)}
              onChange={(np) => set({ extras: f.extras.map((x, j) => j === n ? np : x) })}
              onAdd={n === f.extras.length - 1 && f.extras.length < 3 ? () => set({ extras: [...f.extras, emptyPerson()] }) : null}
              onRemove={n > 0 ? () => set({ extras: f.extras.filter((_, j) => j !== n) }) : null} />
          ))}
        </Card>
      </div>

      <div className="sticky">
        <div className="page-head">
          <div><h1>Artículos</h1></div>
          <button className="btn red sm" onClick={() => set({ items: [...f.items, emptyItem()] })}>+ Agregar Artículos</button>
        </div>
        <Card>
          <div className="table-wrap">
            <table className="tbl items">
              <thead><tr><th>N.°</th><th>Precarga (opcional)</th><th>Descripción *</th><th>Cant. *</th><th>Peso (kg)</th><th>Comentarios</th><th>Precio (S/.) *</th><th /></tr></thead>
              <tbody>
                {items.map((i, n) => (
                  <tr key={i.id} className={errors[`item${n}`] ? 'row-err' : ''}>
                    <td>{n + 1}</td>
                    <td>
                      <select value={i.preload} aria-label={`Precarga del artículo ${n + 1}`} onChange={(e) => {
                        const p = PRELOADS.find((x) => x.name === e.target.value)
                        setItem(i.id, p ? { preload: p.name, desc: p.name, weight: p.weight, price: p.price } : { preload: '' })
                      }}>
                        <option value="" />
                        {PRELOADS.map((p) => <option key={p.name}>{p.name}</option>)}
                      </select>
                    </td>
                    <td><input aria-label={`Descripción del artículo ${n + 1}`} value={i.desc} onChange={(e) => setItem(i.id, { desc: e.target.value })} /></td>
                    <td><input className="num" inputMode="numeric" value={i.qty} onChange={(e) => setItem(i.id, { qty: digits(e.target.value) })} /></td>
                    <td><input className="num" inputMode="decimal" value={i.weight} onChange={(e) => setItem(i.id, { weight: decimal(e.target.value) })} /></td>
                    <td><input value={i.comment} onChange={(e) => setItem(i.id, { comment: e.target.value })} /></td>
                    <td><input className="num" inputMode="decimal" value={i.price} readOnly={!!autoPrice} title={autoPrice ? `Tarifa de ruta: S/ ${routeRate.perKg}/kg` : ''} onChange={(e) => setItem(i.id, { price: decimal(e.target.value) })} /></td>
                    <td>{f.items.length > 1 && <button type="button" className="icon-action del" aria-label={`Quitar artículo ${n + 1}`} title="Quitar" onClick={() => set({ items: f.items.filter((x) => x.id !== i.id) })}><SecIcon name="trash" /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {autoPrice && <p className="muted small">Precio calculado con la tarifa de ruta (S/ {routeRate.perKg}/kg, mínimo {s.rates.minWeight} kg).</p>}
          {s.config.homeDelivery && (
            <div className="home-delivery">
              <label className="check"><input type="checkbox" checked={f.home} onChange={(e) => set({ home: e.target.checked })} /> Entrega a Domicilio</label>
              {f.home && (
                <div className="grid2">
                  <Field label="Dirección de entrega" required><input className={err('homeAddress')} value={f.homeAddress} onChange={(e) => set({ homeAddress: e.target.value })} /></Field>
                  <Field label="Precio adicional (S/.)" required><input className={err('homeCharge')} inputMode="decimal" value={f.homeCharge} onChange={(e) => set({ homeCharge: decimal(e.target.value) })} /></Field>
                </div>
              )}
            </div>
          )}
        </Card>
        <Card>
          <div className="totals">
            <Field label="Tipo de Servico" required>
              <div className="row gap">
                <Select className={err('serviceTypeId')} value={f.serviceTypeId} onChange={changeType} options={serviceTypes.map((x) => ({ value: x.id, label: x.name }))} placeholder="Select..." />
                {withGrt && (
                  <button type="button" className={`bus-btn ${service ? 'set' : ''} ${errors.serviceId ? 'invalid' : ''}`} onClick={openServices} aria-label="Asignar servicio" title="Asignar servicio">
                    <SecIcon name="bus" size={18} />
                  </button>
                )}
              </div>
            </Field>
            <div className="tot"><small>Gravada:</small><strong>{money(t.gravada)}</strong></div>
            <div className="tot"><small>I.G.V (18%):</small><strong>{money(t.igv)}</strong></div>
            <div className="tot hl"><small>Total:</small><strong>{money(t.total)}</strong></div>
          </div>
          {withGrt && service && (
            <p className="service-info">
              <span><b>Servicio:</b> {service.id} · {service.time}</span>
              <span><b>Bus:</b> {service.bus} ({service.plate})</span>
              <span><b>Conductor:</b> {service.crew[0]}</span>
            </p>
          )}
        </Card>
        <div className="grid2">
          <button className="btn orange" onClick={reset}>Limpiar</button>
          <button className="btn red" onClick={save}><SecIcon name="save" /> Guardar</button>
        </div>
      </div>

      {svcModal && (
        <ServiceModal services={routeServices} typeName={s.serviceTypes.find((x) => x.id === f.serviceTypeId)?.name} current={f.serviceId}
          onClose={() => setSvcModal(false)} onConfirm={(id) => { set({ serviceId: id }); setSvcModal(false) }} />
      )}
      {stage === 'receipt' && result && <Ticket title="Imprimir comprobante" shipment={result} onClose={afterReceipt} onPrimary={afterReceipt} />}
      {stage === 'receipt-again' && result && <Ticket title="Comprobante" shipment={result} onClose={() => setStage('done')} />}
      {stage === 'grt-prompt' && result && (
        <Modal title="Generar GRT" onClose={generateGrt} footer={<button className="btn red" onClick={generateGrt}>Generar GRT</button>}>
          <p className="big-code">{result.code}</p>
          <p>El envío fue creado y su comprobante impreso. Genera la GRT para agregarlo al manifiesto de su servicio y finalizar.</p>
        </Modal>
      )}
      {stage === 'grt' && result && <GrtDoc shipment={result} onClose={() => setStage('done')} />}
    </div>
  )
}
