import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore, setState, getState, shipmentCode, split, money, branchName, takeCorrelative, uid, fmtDateTime, localYmd, can, upsertCustomers, findCustomer } from '../data/store.js'
import { ID_TYPES } from '../data/seed.js'
import { Card, Field, Select, Modal, toast, DateInput, cleanDoc } from '../components/ui.jsx'
import { ACCOUNT_DEFAULTS } from './Admin.jsx'
import { Qr } from '../components/ManifestPrint.jsx'
import { konnectOn, konnectDestinations, servicesOn, loadDepartures, serves, serviceLabel, serviceMissing, serviceMissingMsg, manifestSent } from '../data/konnect.js'
import { BUS, CARGO, newFlowOn, serviceTypeOn } from '../data/grt.js'

/*
  Nuevo envío: mismo flujo que la lección «Crear encomiendas» de la Librería.
  1. Pago (tipo + Boleta/Factura; Factura → remitente con RUC y casilla «Información de cliente»)
  2. Remitente (documento, nombre, teléfono, dirección, código de seguridad ×2)
  3. Destinatario (+ ciudad y sucursal de destino; hasta 3 destinatarios opcionales)
  4. Artículos (precarga opcional) y, si está activo, Entrega a Domicilio como un artículo más
  5. Con «Allow new Manifest creation flow» activo: tipo de servicio + botón del bus para asignar el servicio
  6. Guardar → comprobante → (con servicio) Generar GRT → vuelve al formulario de Nuevo envío
  Con «Allow to use new Shipments generation flow»: en 5 solo se elige Buses o Carguero, y 6 termina en el comprobante
  (ver data/grt.js)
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
  items: [emptyItem()], serviceTypeId: '', service: null, transport: ''
})

// Tipos de servicio del nuevo flujo de generación de envíos
const TRANSPORTS = [
  { id: BUS, label: 'Buses', icon: 'M5 16V6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v10M5 16h14M5 16v3m14-3v3M5 10h14M8 13h.01M16 13h.01' },
  { id: CARGO, label: 'Carguero', icon: 'M2 5h12v11H2zM14 9h4l4 4v3h-8M6.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM17.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z' }
]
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
const findPerson = (doc, idType) => {
  if (!doc) return null
  const c = findCustomer(getState(), doc, idType)
  if (c) return c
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

/* ---------- Comprobante ----------
   Dos hojas, como en el sistema real: la 1.ª con el detalle completo (remitente, destinatario,
   términos y quién imprime) y la 2.ª con el resumen de artículos y total. */
const fmtNow = () => new Date().toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).replace(',', '').replace(/\s?([ap])\.?\s?m\.?/i, (_, x) => ` ${x.toUpperCase()}M`)

// children: datos que van entre el código y la Descripción (solo en la hoja 1)
const DOC_TITLE = { Boleta: 'BOLETA DE VENTA ELECTRÓNICA', Factura: 'FACTURA ELECTRÓNICA' }

function TicketHead({ co, shipment, children }) {
  const t = split(shipment.total)
  const rows = [...shipment.items.map((i) => ({ k: i.id, name: i.desc, qty: i.qty, rate: split(i.price).gravada })),
    ...(shipment.homeCharge > 0 ? [{ k: 'home', name: 'Entrega a domicilio', qty: 1, rate: split(shipment.homeCharge).gravada }] : [])]
  return <>
    <h3>{co.operatorName || co.name}</h3>
    {co.ruc && <p className="c">RUC: {co.ruc}</p>}
    {co.address && <p className="c">Dirección: {co.address}</p>}
    {/* Comprobante emitido con la serie del usuario (Series y Correlativos) y su correlativo, centrado arriba */}
    {shipment.docNumber && (
      <div className="tk-doc">
        <p>{DOC_TITLE[shipment.docType] || String(shipment.docType).toUpperCase()}</p>
        <p className="tk-doc-n">{shipment.docNumber}</p>
      </div>
    )}
    <p className="c tk-code">{shipment.code}</p>
    {children}
    <p className="tk-sec">Descripción</p>
    <table className="tk-items">
      <thead><tr><th>Producto</th><th>Cantidad</th><th>Tarifa</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.k}><td>{r.name}</td><td>{r.qty}</td><td>{money(r.rate)}</td></tr>)}</tbody>
    </table>
    <p className="row between"><span>I.G.V (18%)</span><span>{money(t.igv)}</span></p>
    <p className="row between big"><span>Total</span><span>{money(t.total)}</span></p>
  </>
}

const PersonBlock = ({ title, p, city, branch, address }) => (
  <>
    <p className="tk-sec">{title}</p>
    <p><b>Nombre:</b> {p.name}</p>
    <p><b>{p.idType || 'Doc.'}:</b> {p.doc}</p>
    {p.phone && <p><b>Teléfono:</b> {p.phone}</p>}
    <p><b>Ciudad:</b> {city || '-'}</p>
    <p><b>Agencia:</b> {branch?.name || '-'}</p>
    <p><b>Dirección:</b> {address || '-'}</p>
  </>
)

export function Ticket({ shipment, onClose, title = 'Detalle del envío', primary = 'Imprimir', onPrimary, width = 420 }) {
  const s = useStore()
  const co = { ...ACCOUNT_DEFAULTS, ...s.company }
  const sv = shipment.service || (shipment.serviceId && s.services.find((x) => x.id === shipment.serviceId))
  const extras = shipment.altReceivers || (shipment.altReceiver ? [shipment.altReceiver] : [])
  const origin = s.branches.find((b) => b.id === shipment.originBranchId)
  const dest = s.branches.find((b) => b.id === shipment.destBranchId)
  const cityOf = (b) => s.cities.find((c) => c.id === b?.cityId)?.name
  const me = s.session
  const terms = String(s.terms.text || '').split(/\n+/).map((x) => x.trim()).filter(Boolean)
  return (
    <Modal width={width} footerCenter title={title} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cerrar</button>
      <button className="btn orange" onClick={() => { window.print(); onPrimary?.() }}>{primary}</button>
    </>}>
      {/* Ticketera térmica de 80 mm: la hoja impresa mide 80 mm de ancho (solo mientras el ticket está abierto) */}
      <style>{'@media print { @page { size: 80mm 297mm; margin: 3mm; } }'}</style>
      <div className="ticket mp print-area">
        <section className="mp-page tk-page">
          <TicketHead co={co} shipment={shipment}>
            <p><b>N° OT:</b> {shipment.code}</p>
            {!shipment.docNumber && <p><b>Documento:</b> {shipment.paid ? shipment.docType : 'se emite al cobrar en destino'}</p>}
            <p><b>Tipo de pago:</b> {shipment.paymentType}</p>
            {!shipment.paid && <p><b>Cobro:</b> en destino, al entregar la encomienda</p>}
            {shipment.collectedAt && <p><b>Cobrado en destino:</b> {fmtDateTime(shipment.collectedAt)} · {dest?.name}</p>}
            {shipment.legacy && <p>Encomienda migrada de {shipment.legacy.operator || 'sistema anterior'}{shipment.legacy.issuedDoc && shipment.collectedAt ? ` · comprobante de origen ${shipment.legacy.issuedDoc}` : ''}</p>}
            {shipment.billing && <p><b>{shipment.docType === 'Factura' ? 'Razón social' : 'Cliente'}:</b> {shipment.billing.name} ({shipment.billing.idType} {shipment.billing.doc}){shipment.billing.address ? ` · ${shipment.billing.address}` : ''}</p>}
            <p><b>Fecha de emisión:</b> {fmtDateTime(shipment.collectedAt || shipment.createdAt)}</p>
            <p><b>Cajero:</b> {(shipment.collectedAt ? shipment.deliveredBy : shipment.createdBy) || '-'}</p>
            {sv && <p><b>Servicio:</b> {serviceLabel(s, sv)}{sv.date ? ` · ${sv.date.split('-').reverse().join('/')}` : ''} · {sv.time} · Bus {sv.bus || '-'} ({sv.plate || '-'})</p>}
            <hr />
          </TicketHead>
          <hr />
          <PersonBlock title="Datos del remitente:" p={shipment.sender} city={cityOf(origin) || shipment.originCity} branch={origin || (shipment.originLabel && { name: shipment.originLabel })} address={shipment.sender.address} />
          {shipment.client && <p>Cliente: {shipment.client.name} ({shipment.client.idType} {shipment.client.doc})</p>}
          <PersonBlock title="Datos del destinatario:" p={shipment.receiver} city={cityOf(dest)} branch={dest}
            address={shipment.homeDelivery ? `${shipment.homeDelivery.address} (entrega a domicilio)` : dest?.address} />
          {extras.map((p) => <p key={p.doc}>También recibe: {p.name} ({p.idType || 'Doc.'} {p.doc})</p>)}
          <hr />
          {terms.length > 0 && <>
            <p className="tk-sec c">TÉRMINOS Y CONDICIONES</p>
            <div className="tk-terms">{terms.map((x, n) => <p key={n}>{x}</p>)}</div>
            {s.terms.qr && <div className="tk-qr"><Qr text={shipment.code} size={96} /></div>}
            <hr />
          </>}
          <p>Usuario: {me?.name || '-'}</p>
          <p>Fecha de impresión: {fmtNow()}</p>
          <p>Agencia: {branchName(s, me?.branchId)}</p>
        </section>
        <section className="mp-page tk-page">
          <TicketHead co={co} shipment={shipment} />
        </section>
      </div>
    </Modal>
  )
}

/* ---------- Guía de remisión del transportista ---------- */
// Fecha «06-12-2026», como en la GRT electrónica
const dmy = (iso) => { if (!iso) return '-'; const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}` }
const REF_DOC = { Boleta: '03 - Boleta de venta', Factura: '01 - Factura' }

// Estructura de la GRT electrónica del sistema real (FACTO): recuadro con RUC y número, empresa,
// remitente, destinatario, detalle de la guía, artículos, documentos referenciados, conductor, vehículo y transportista
export function GrtDoc({ shipment, onClose }) {
  const s = useStore()
  const company = { ...ACCOUNT_DEFAULTS, ...s.company }
  const m = s.manifests.find((x) => x.code === shipment.manifestCode)
  const sv = shipment.service || m?.service || s.services.find((x) => x.id === shipment.serviceId) || {}
  const weight = shipment.items.reduce((a, i) => a + (+i.weight || 0) * (+i.qty || 1), 0)
  const origin = s.branches.find((b) => b.id === shipment.originBranchId)
  const dest = s.branches.find((b) => b.id === shipment.destBranchId)
  const cityOf = (b) => s.cities.find((c) => c.id === b?.cityId)?.name || ''
  const place = (b) => [b?.address, cityOf(b)].filter(Boolean).join(', ') || '-'
  const ubigeo = (b) => `${cityOf(b) || '-'} / ${cityOf(b) || '-'} /`
  const issued = shipment.grtAt || shipment.createdAt
  const driver = m?.driver1 && m.driver1 !== '-' ? m.driver1 : sv.crew?.[0] || '-'
  const plate = (m?.vehicle && m.vehicle !== '-' ? m.vehicle : sv.plate) || '-'
  const refs = [
    ...(shipment.docNumber ? [[REF_DOC[shipment.docType] || shipment.docType, shipment.docNumber]] : []),
    ['802 - Nota de pedido', shipment.grtNumber]
  ]
  const [serie, numero] = String(shipment.grtNumber || '').split('-')
  const qr = [company.ruc, '31', serie, numero, dmy(issued), plate, shipment.code].join('|')
  const carrier = String(company.operatorName || company.name || '').replace(/^EMPRESA DE TRANS(PORTES)?\s+/i, '')
  // Ticketera de 80 mm: la hoja mide lo que mide la guía, así sale en una sola página (no en A4)
  const ref = useRef(null)
  const [pageMm, setPageMm] = useState(297)
  useEffect(() => { const h = ref.current?.offsetHeight; if (h) setPageMm(Math.max(120, Math.ceil(h / 3.7795) + 10)) }, [shipment])
  return (
    <Modal footerCenter width={1300} title={`GRT ${shipment.grtNumber}`} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cerrar</button>
      <button className="btn red" onClick={() => window.print()}>Imprimir</button>
    </>}>
      <style>{`@media print { @page { size: 80mm ${pageMm}mm; margin: 3mm; } }`}</style>
      <div className="grt print-area" ref={ref}>
        <div className="grt-box">
          <b>GUIA DE REMISIÓN PARA TRANSPORTISTA</b>
          <b>N º {shipment.grtNumber}</b>
        </div>
        <div className="grt-co">
          <b>{company.operatorName || company.name}</b>
          <b>RUC: {company.ruc || '-'}</b>
          <span>Dirección: {company.address || '-'}</span>
          {company.phone && <span>Fono: {company.phone}</span>}
          <p><b>Fecha de emisión:</b> {dmy(issued)}</p>
        </div>
        <section className="grt-card">
          <h4>REMITENTE</h4>
          <p><b>Nombre:</b> {shipment.sender.name}</p>
          <p><b>{shipment.sender.idType || 'DOC'}:</b> {shipment.sender.doc}</p>
          <p><b>Punto de partida:</b> {place(origin)}</p>
          <p><b>Distrito</b> / <b>Provincia</b> / <b>Departamento:</b> {ubigeo(origin)}</p>
        </section>
        <section className="grt-card">
          <h4>DESTINATARIO</h4>
          <p><b>Nombre:</b> {shipment.receiver.name}</p>
          <p><b>{shipment.receiver.idType || 'DOC'}:</b> {shipment.receiver.doc}</p>
          <p><b>Punto de llegada:</b> {shipment.homeDelivery ? `${shipment.homeDelivery.address} (entrega a domicilio)` : place(dest)}</p>
          <p><b>Distrito</b> / <b>Provincia</b> / <b>Departamento:</b> {ubigeo(dest)}</p>
        </section>
        <section className="grt-card">
          <h4>DETALLE DE LA GUÍA</h4>
          <p><b>Tipo de Transportista:</b> PRIVADO</p>
          <p><b>F. entrega de bienes al transportista:</b> {dmy(shipment.createdAt)}</p>
          <p><b>MTC:</b> {company.mtc || '-'}</p>
          <p><b>U. de Medida:</b> KGM</p>
          <p><b>Peso Bruto:</b> {Math.max(weight, 1).toFixed(2)}</p>
          <p><b>Motivo:</b> OTROS</p>
          <p><b>Descripción:</b> TRANSPORTE DE ENCOMIENDA</p>
        </section>
        <table className="grt-tbl">
          <thead><tr><th>CANTIDAD</th><th>UNI.</th><th>CÓD.</th><th>DESCRIPCIÓN</th></tr></thead>
          <tbody>
            {shipment.items.map((i, n) => (
              <tr key={i.id || n}><td>{i.qty}</td><td>NIU</td><td>{shipment.docNumber || shipment.code}</td><td>{i.desc}</td></tr>
            ))}
          </tbody>
        </table>
        <table className="grt-tbl grt-refs">
          <thead>
            <tr><th colSpan={2}>Documentos referenciados</th></tr>
            <tr><th>Tipo</th><th>Numero</th></tr>
          </thead>
          <tbody>{refs.map(([t, n]) => <tr key={t}><td><b>{t}</b></td><td>{n}</td></tr>)}</tbody>
        </table>
        <section className="grt-card">
          <h4>DATOS DEL CONDUCTOR</h4>
          <p><b>N° de documento:</b> {m?.driverDoc || '-'}</p>
          <p><b>N° de licencia:</b> {m?.driverLicense || sv.driverLicense || '-'}</p>
          <p><b>Nombres y apellidos:</b> {driver}</p>
        </section>
        <section className="grt-card">
          <h4>DATOS DEL VEHÍCULO</h4>
          <p><b>Placa:</b> {plate}</p>
        </section>
        <section className="grt-card">
          <h4>DATOS DEL TRANSPORTISTA</h4>
          <p><b>RUC:</b> {company.ruc || '-'}</p>
          <p><b>Razón social:</b> {carrier || '-'}</p>
        </section>
        <div className="grt-qr"><Qr text={qr} size={96} /></div>
        <p className="grt-foot">Sistema de facturación {String(company.invoiceProvider || 'Facto').toUpperCase()}</p>
      </div>
    </Modal>
  )
}

/* ---------- Fila de persona (Tipo ID, documento, nombre, teléfono) ---------- */
// Con Boleta el remitente no puede identificarse con RUC (eso es Factura)
const NO_RUC = ID_TYPES.filter((x) => x !== 'RUC')
function PersonRow({ p, onChange, lockIdType, idTypes = ID_TYPES, nameLabel = 'Nombre completo', bad = {}, onAdd, onRemove }) {
  const len = DOC_LEN[p.idType]
  const set = (patch) => onChange({ ...p, ...patch })
  // Si el documento ya está en Clientes, se completan nombre, teléfono (y dirección del remitente)
  const fill = (doc = p.doc, base = p) => {
    const found = findPerson(doc.trim(), base.idType)
    // Sin cliente guardado (o con los mismos datos) solo se guarda el documento escrito
    if (!found || (found.name === base.name && (found.phone || '') === base.phone)) { if (base !== p) onChange(base); return }
    onChange({ ...base, doc, name: found.name, phone: found.phone || base.phone, ...(found.address && 'address' in base && !base.address ? { address: found.address } : {}) })
    toast('Cliente encontrado: datos completados')
  }
  return (
    <div className="grid4">
      <Field label="Tipo ID" required>
        <Select value={p.idType} disabled={lockIdType} onChange={(v) => set({ idType: v, doc: '' })} options={idTypes} placeholder={null} />
      </Field>
      <Field label="N° Documento" required>
        <input className={bad.doc ? 'invalid' : ''} inputMode={len ? 'numeric' : 'text'} maxLength={len || 12} value={p.doc}
          onChange={(e) => { const doc = cleanDoc(p.idType, e.target.value); if (len && doc.length === len && doc !== p.doc) fill(doc, { ...p, doc }); else set({ doc }) }} onBlur={() => fill()} />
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

/* ---------- Modal de servicios (botón del bus) ----------
   Con konnect: salidas reales del día que pasan por el origen y luego por el destino,
   con el bus y los conductores de su despacho. Si konnect aún no despachó la salida,
   el bus se elige aquí entre los buses de konnect. */
const SENT_MSG = 'El manifiesto de este servicio para esa ruta ya fue generado y está en ruta: elige otro servicio.'
function ServiceModal({ originCityId, destCityId, serviceTypeId, current, onConfirm, onClose }) {
  const s = useStore()
  const linked = konnectOn(s)
  const [date, setDate] = useState(current?.date || localYmd())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState(current?.id || '')
  const [traveling, setTraveling] = useState(false)
  const canTravel = can(s, 'Allow to show in journey services')
  const canPast = can(s, 'Allow to select past dates in the Shipment service selection')

  useEffect(() => {
    if (!linked) return
    let alive = true
    setLoading(true); setError('')
    loadDepartures(date).catch((e) => alive && setError(e.message)).finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [date, linked])

  const typeName = s.serviceTypes.find((x) => x.id === serviceTypeId)?.name
  const list = servicesOn(s, date)
    .filter((sv) => serves(sv, originCityId, destCityId))
    .filter((sv) => !sv.serviceTypeId || !serviceTypeId || sv.serviceTypeId === serviceTypeId)
    // Hoy, las salidas que ya partieron solo se ven con «Mostrar servicios en viaje»
    .filter((sv) => traveling || date !== localYmd() || String(sv.time) >= new Date().toTimeString().slice(0, 5) || sv.id === current?.id)
    .sort((x, y) => String(x.time).localeCompare(String(y.time)))
  // Bus y tripulación vienen del despacho de konnect; «Skip bus plate» / «Skip crew» saltan cada validación
  // Con el manifiesto de este tramo ya generado, la salida se ve «En ruta» y no admite más encomiendas
  const sent = (sv) => manifestSent(s, sv, originCityId, destCityId)
  const ready = (sv) => !sent(sv) && serviceMissing(s, sv).length === 0
  const whyNot = (sv) => ready(sv) ? undefined : sent(sv) ? SENT_MSG : serviceMissingMsg(serviceMissing(s, sv))
  const chosen = list.find((x) => x.id === picked && ready(x))
  const pick = (sv) => ready(sv) && setPicked(sv.id)

  const confirm = () => { if (chosen) onConfirm(chosen) }

  return (
    <Modal footerCenter width={1100} title={`Asignar servicio · ${s.cities.find((x) => x.id === originCityId)?.name} → ${s.cities.find((x) => x.id === destCityId)?.name}`} onClose={onClose} wide footer={<>
      <button className="btn ghost" onClick={onClose}>Cancelar</button>
      <button className="btn red" disabled={!chosen} onClick={confirm}>Confirmar</button>
    </>}>
      <div className="svc-head">
        {canTravel ? <button type="button" className="link coral" onClick={() => setTraveling(!traveling)}>{traveling ? 'Ocultar servicios en viaje' : 'Mostrar servicios en viaje'}</button> : <span />}
        <label className="inline-field"><span>Fecha Viaje</span><DateInput clearable={false} value={date} min={canPast ? undefined : localYmd()} onChange={(e) => { setDate(e.target.value); setPicked('') }} /></label>
      </div>
      {loading && <p className="muted">Consultando salidas en konnect…</p>}
      {error && <p className="konnect-error">{error}</p>}
      {!loading && list.length === 0 && <p className="muted">{!traveling && date === localYmd() ? `No hay servicios por salir hoy.${canTravel ? ' Pulsa «Mostrar servicios en viaje» para ver los que ya partieron, o elige otra fecha.' : ' Elige otra fecha.'}` : `No hay salidas para esta ruta y fecha${typeName ? ' con ese tipo de servicio' : ''}. Prueba otra fecha u otro tipo de servicio.`}</p>}
      {list.length > 0 && (
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Servicio</th><th>Ruta</th><th>Hora</th><th>Tipo</th><th>Bus</th><th>Conductores</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {list.map((sv) => (
                <tr key={sv.id} className={`${picked === sv.id ? 'row-on' : ''} ${ready(sv) ? '' : 'row-off'}`} onClick={() => pick(sv)} style={{ cursor: ready(sv) ? 'pointer' : 'not-allowed' }} title={whyNot(sv)}>
                  <td>{serviceLabel(s, sv)}</td>
                  <td title={`Recorrido del bus: ${(sv.stopCityIds || []).map((c) => s.cities.find((x) => x.id === c)?.name).join(' → ')}`}>{s.cities.find((x) => x.id === originCityId)?.name} → {s.cities.find((x) => x.id === destCityId)?.name}</td>
                  <td>{sv.time}{sv.delay ? <small className="muted"> ({sv.delay > 0 ? '+' : ''}{sv.delay} min)</small> : ''}</td>
                  <td>{s.serviceTypes.find((t) => t.id === sv.serviceTypeId)?.name || '-'}</td>
                  <td>{sv.plate ? <>{sv.bus} <small className="muted">({sv.plate})</small></> : <span className="muted small">Sin despacho</span>}</td>
                  <td className="small">{sv.crew?.length ? sv.crew.join(', ') : '-'}</td>
                  <td>{sent(sv) ? <span className="badge b-blue">EN RUTA</span> : ready(sv) ? <span className="badge b-green">Disponible</span> : '-'}</td>
                  <td><label className="check"><input type="radio" name="svc" disabled={!ready(sv)} checked={picked === sv.id} onChange={() => pick(sv)} /> {picked === sv.id ? 'Selected' : 'Select'}</label></td>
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
  // Privilegio del rol (Configuración › Roles): si está marcado, no se muestra la columna «Precarga (opcional)»
  const showPreload = !can(s, 'Hide Preload field in Shipment creation')
  const me = s.session
  const [f, setF] = useState(initial)
  const [errors, setErrors] = useState({})
  const [stage, setStage] = useState('form') // form | receipt | grt-prompt | grt | done
  const [result, setResult] = useState(null)
  const [svcModal, setSvcModal] = useState(false)
  const set = (patch) => setF((x) => ({ ...x, ...patch }))

  const withGrt = !!s.config.newManifestFlow
  const flow = newFlowOn(s)
  const typed = serviceTypeOn(s) // sin el permiso, el envío se crea genérico: sin Bus ni Carguero
  const myBranch = s.branches.find((b) => b.id === me.branchId)
  const payTypes = s.paymentByRole[me.roleId] || ['Efectivo']
  // Con konnect solo se vende hacia ciudades con servicio desde la ciudad de esta agencia
  const linked = konnectOn(s)
  const reachable = linked ? konnectDestinations(s, myBranch.cityId) : null
  const cities = s.cities.filter((c) => c.status === 'Active' && c.id !== myBranch.cityId && (!reachable || reachable.has(c.id)))
  const destBranches = s.branches.filter((b) => b.status === 'Active' && b.cityId === f.destCityId)
  const routeRate = s.rates.routes.find((r) => r.originCityId === myBranch.cityId && r.destCityId === f.destCityId)
  const autoPrice = !s.rates.freePrice && routeRate
  const invoice = f.docType === 'Factura'
  const serviceTypes = s.serviceTypes.filter((x) => x.status === 'Active' && (!linked || x.source))
  const service = f.service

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
  const changeCity = (v) => set({ destCityId: v, destBranchId: '', service: null })
  const changeType = (v) => set({ serviceTypeId: v, service: null })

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
    if (flow) return !typed || f.transport ? null : fail('Elige el tipo de servicio: Buses o Carguero.', 'transport')
    if (!f.serviceTypeId) return fail('Selecciona el tipo de servicio.', 'serviceTypeId')
    if (withGrt && !f.service) return fail('Asigna el servicio con el botón del bus.', 'serviceId')
    return null
  }

  // Series que exige la GRT: la de GRT y, si aún no hay manifiesto abierto para ese servicio y destino, la de Manifiesto.
  // Devuelve el mensaje de error, o null si están configuradas (sin ellas no se inventan códigos como «ME-<servicio>»)
  const grtSeriesMissing = (st, sv, destBranchId = f.destBranchId) => {
    if (!sv) return null
    const destCityId = st.branches.find((b) => b.id === destBranchId)?.cityId
    const open = st.manifests.some((x) => x.serviceId === sv.id && x.destCityId === destCityId && x.originBranchId === me.branchId && x.status === 'Creado')
    const missing = [!takeCorrelative(st, me.branchId, 'GRT').number && 'GRT', !open && !takeCorrelative(st, me.branchId, 'Manifiesto').number && 'Manifiesto'].filter(Boolean)
    if (!missing.length) return null
    return `Tu agencia no tiene una serie ${missing.join(' ni de ')} activa asignada a tu usuario o a su grupo de impresoras. Configúrala en Configuración › Series y Correlativos.`
  }

  const openServices = () => {
    if (!f.destCityId) { toast('Primero selecciona la ciudad de destino.', 'err'); return }
    setSvcModal(true)
  }

  const save = () => {
    const v = validate()
    if (v) { setErrors(v.bad); toast(v.msg, 'err'); return }
    // Con servicio se genera la GRT y se crea (o usa) el manifiesto: sin sus series no se crea el envío
    if (withGrt) {
      // Pudo generarse mientras se llenaba el formulario
      if (manifestSent(getState(), f.service, myBranch.cityId, f.destCityId)) { setErrors({ serviceId: true }); toast(SENT_MSG, 'err'); return }
      const miss = grtSeriesMissing(getState(), f.service)
      if (miss) { toast(miss, 'err'); return }
    }
    setErrors({})
    const porPagar = f.paymentType === 'Por pagar'
    const st = getState()
    let docNumber = null
    let series = st.series
    // «Allow to use printer group for CE/CP»: el código CP (pagado) o CE (por pagar) sale de la serie del
    // grupo de impresoras del usuario (Series y Correlativos), con el siguiente correlativo
    let code = shipmentCode(porPagar)
    if (st.config.printerGroup) {
      const kind = porPagar ? 'CE' : 'CP'
      const c = takeCorrelative(st, me.branchId, kind)
      if (!c.number) { toast(`La agencia no tiene una serie ${kind} activa para tu grupo de impresoras (Configuración › Series and Correlatives).`, 'err'); return }
      if (st.shipments.some((x) => x.code === c.number)) { toast(`El correlativo ${c.number} ya fue usado. Revisa el «Siguiente número» de la serie ${kind}.`, 'err'); return }
      code = c.number
      series = c.series
    }
    if (!porPagar) ({ series, number: docNumber } = takeCorrelative({ ...st, series }, me.branchId, f.docType))
    const extras = f.alt ? f.extras.map((p) => ({ ...p })) : []
    const shipment = {
      code, docType: f.docType, docNumber, paymentType: f.paymentType, paid: !porPagar,
      sender: { ...f.sender }, client: invoice && f.clientOn ? { ...f.client } : null,
      receiver: { ...f.receiver }, securityCode: f.code,
      altReceivers: extras, altReceiver: extras[0] || null,
      homeDelivery: homeOn ? { address: f.homeAddress } : null, homeCharge,
      originBranchId: me.branchId, destBranchId: f.destBranchId,
      items: items.map((i) => ({ ...i, qty: +i.qty, weight: +i.weight || 0, price: +i.price })),
      serviceTypeId: f.serviceTypeId, serviceId: withGrt ? f.service.id : null, service: withGrt ? f.service : null, grtNumber: null,
      transport: typed ? f.transport : null,
      total, status: 'Origen', manifestCode: null,
      createdAt: new Date().toISOString(), createdBy: me.name, receivedAt: null, deliveredAt: null
    }
    const payer = shipment.client || shipment.sender
    const accounting = docNumber && st.config.accountingPush
      ? [{ id: uid(), shipment: shipment.code, doc: `${f.docType} ${docNumber}`, kind: 'Venta', client: payer.name, clientDoc: payer.doc, amount: total, at: shipment.createdAt, status: 'Pendiente', retries: 0, error: '-' }, ...st.accounting]
      : st.accounting
    setState({ shipments: [shipment, ...st.shipments], series, accounting, customers: upsertCustomers(st.customers, [shipment.sender, shipment.receiver, shipment.client, ...(shipment.altReceivers || [])], shipment.createdAt) },
      { module: 'Envíos', action: 'Envío creado', record: `Shipment(${shipment.code})`, after: `total: ${total.toFixed(2)}, pago: ${f.paymentType}${shipment.serviceId ? `, servicio: ${shipment.serviceId}` : ''}${shipment.transport ? `, tipo: ${shipment.transport}` : ''}` })
    setResult(shipment)
    setStage('receipt')
  }

  // Sin servicio no hay GRT: se vuelve directo al formulario de Nuevo envío
  const afterReceipt = () => result?.serviceId ? setStage('grt-prompt') : reset()

  // Genera la GRT y pone la encomienda en el manifiesto de su servicio (lo crea si aún no existe)
  const generateGrt = () => {
    const st = getState()
    const sv = result.service
    const miss = grtSeriesMissing(st, sv, result.destBranchId)
    if (miss) { toast(miss, 'err'); return }
    const destCityId = st.branches.find((b) => b.id === result.destBranchId)?.cityId
    const g = takeCorrelative(st, me.branchId, 'GRT')
    let series = g.series
    let manifests = st.manifests
    let m = manifests.find((x) => x.serviceId === sv.id && x.destCityId === destCityId && x.originBranchId === me.branchId && x.status === 'Creado')
    if (m) {
      manifests = manifests.map((x) => x.code === m.code ? { ...x, shipmentCodes: [...x.shipmentCodes, result.code] } : x)
    } else {
      const mc = takeCorrelative({ ...st, series }, me.branchId, 'Manifiesto')
      series = mc.series
      m = {
        code: mc.number || `ME-${sv.id}`, createdBy: me.name, type: 'Bus', serviceId: sv.id, service: sv, originBranchId: me.branchId, originCityId: myBranch.cityId, destCityId,
        date: new Date().toISOString(), travelDate: sv.date, driver1: sv.crew?.[0] || '-', driver2: sv.crew?.[1] || '-', vehicle: sv.plate || '-',
        shipmentCodes: [result.code], status: 'Creado', receivedAt: null, receivedCodes: []
      }
      manifests = [m, ...manifests]
    }
    const grtNumber = g.number || `GRT-${result.code}`
    const updated = { ...result, grtNumber, grtAt: new Date().toISOString(), manifestCode: m.code }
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

  return (
    // Contenedor global del formulario, como las tarjetas de konnect
    <div className="ship-box">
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
          <PersonRow p={f.sender} onChange={(p) => set({ sender: p })} lockIdType={invoice} idTypes={invoice ? ID_TYPES : NO_RUC} nameLabel={invoice ? 'Razón social' : 'Nombre completo'} bad={bad('s')} />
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

          {/* Remitente y destinatario en un mismo contenedor */}
          <div className="card-sub-h"><span className="card-ico"><SecIcon name="receiver" /></span><h3>Datos Destinatario</h3></div>
          <PersonRow p={f.receiver} onChange={(p) => set({ receiver: p })} bad={bad('r')} />
          <div className="grid2">
            <Field label="Ciudad de Destino" required>
              <Select className={err('destCityId')} value={f.destCityId} onChange={changeCity} options={cities.map((c) => ({ value: c.id, label: c.name }))} />
            </Field>
            <Field label="Sucursal de destino" required>
              <Select className={err('destBranchId')} value={f.destBranchId} disabled={!f.destCityId} onChange={(v) => set({ destBranchId: v })} options={destBranches.map((b) => ({ value: b.id, label: b.name }))} />
            </Field>
          </div>
          {linked && cities.length === 0 && (
            <p className="konnect-error">konnect no tiene servicios que salgan de {s.cities.find((c) => c.id === myBranch.cityId)?.name}. {s.konnect?.syncedAt ? 'Revisa los servicios programados en konnect.' : 'Sincroniza en Configuración › Configuración de Cuenta › Integración con konnect.'}</p>
          )}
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
              <thead><tr><th>N.°</th>{showPreload && <th>Precarga (opcional)</th>}<th>Descripción *</th><th>Cant. *</th><th>Peso (kg)</th><th>Comentarios</th><th>Precio (S/.) *</th><th /></tr></thead>
              <tbody>
                {items.map((i, n) => (
                  <tr key={i.id} className={errors[`item${n}`] ? 'row-err' : ''}>
                    <td>{n + 1}</td>
                    {showPreload && <td>
                      <Select value={i.preload} aria-label={`Precarga del artículo ${n + 1}`} placeholder="" options={PRELOADS.map((p) => p.name)} onChange={(v) => {
                        const p = PRELOADS.find((x) => x.name === v)
                        setItem(i.id, p ? { preload: p.name, desc: p.name, weight: p.weight, price: p.price } : { preload: '' })
                      }} />
                    </td>}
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
          <div className={`totals ${flow && !typed ? 'three' : ''}`}>
            {flow ? typed && (
              <div className="field">
                <span>Tipo de servicio <b className="req">*</b></span>
                <div className={`tr-pick ${err('transport')}`} role="radiogroup" aria-label="Tipo de servicio">
                  {TRANSPORTS.map((x) => (
                    <button key={x.id} type="button" role="radio" aria-checked={f.transport === x.id} className={f.transport === x.id ? 'on' : ''} onClick={() => set({ transport: x.id })}>
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={x.icon} /></svg>
                      <b>{x.label}</b>
                    </button>
                  ))}
                </div>
              </div>
            ) : <Field label="Tipo de Servico" required>
              <div className="row gap">
                <Select className={err('serviceTypeId')} value={f.serviceTypeId} onChange={changeType} options={serviceTypes.map((x) => ({ value: x.id, label: x.name }))} placeholder="Select..." />
                {withGrt && (
                  <button type="button" className={`bus-btn ${service ? 'set' : ''} ${errors.serviceId ? 'invalid' : ''}`} onClick={openServices} aria-label="Asignar servicio" title="Asignar servicio">
                    <SecIcon name="bus" size={20} />
                  </button>
                )}
              </div>
            </Field>}
            <div className="tot"><small>Gravada:</small><strong>{money(t.gravada)}</strong></div>
            <div className="tot"><small>I.G.V (18%):</small><strong>{money(t.igv)}</strong></div>
            <div className="tot hl"><small>Total:</small><strong>{money(t.total)}</strong></div>
          </div>
          {withGrt && service && (
            <p className="service-info">
              <span><b>Servicio:</b> {serviceLabel(s, service)} · {service.date ? `${service.date.split('-').reverse().join('/')} ` : ''}{service.time}</span>
              <span><b>Bus:</b> {service.bus || '-'} ({service.plate || 'sin patente'})</span>
              <span><b>Conductor:</b> {service.crew?.[0] || '-'}</span>
            </p>
          )}
        </Card>
        <div className="grid2">
          <button className="btn orange" onClick={reset}>Limpiar</button>
          <button className="btn red" onClick={save}><SecIcon name="save" /> Guardar</button>
        </div>
      </div>

      {svcModal && (
        <ServiceModal originCityId={myBranch.cityId} destCityId={f.destCityId} serviceTypeId={f.serviceTypeId} current={f.service}
          onClose={() => setSvcModal(false)} onConfirm={(sv) => { set({ service: sv, serviceTypeId: f.serviceTypeId || sv.serviceTypeId || '' }); setSvcModal(false) }} />
      )}
      {stage === 'receipt' && result && <Ticket title="Imprimir comprobante" width={1300} shipment={result} onClose={afterReceipt} onPrimary={afterReceipt} />}
      {stage === 'grt-prompt' && result && (
        <Modal footerCenter width={710} title="Generar GRT" onClose={generateGrt} footer={<button className="btn red" onClick={generateGrt}>Generar GRT</button>}>
          <p className="big-code">{result.code}</p>
          <p>El envío fue creado y su comprobante impreso. Genera la GRT para agregarlo al manifiesto de su servicio y finalizar.</p>
        </Modal>
      )}
      {stage === 'grt' && result && <GrtDoc shipment={result} onClose={reset} />}
    </div>
    </div>
  )
}
