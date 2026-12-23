/*
  Mesa de entrega: buscar, «Detalles del artículo» y «Procesar Pago», según
  LearningEssentials › kargo › Entregar encomiendas. La usan Depósito (envíos de kargo)
  y Migración (encomiendas importadas del sistema anterior de un operador).
  - Pagada: clic en el código → detalle → código de seguridad (o «Omitir», que entrega sin pedir más datos y queda en el historial) → «Entregar encomienda».
  El detalle se abre con el enlace del código; imprimir desde su cabecera. Con rowActions (Migración) cada fila
  por entregar lleva además su acción: «Cobrar» si es por pagar, «Entregar» si ya se cobró en origen.
  - Por pagar: «POR PAGAR» → 1) validar el documento de quien retira, 2) importe, Boleta/Factura,
    datos del cliente, código de seguridad y tipo de pago → se cobra, se emite el comprobante y se entrega.
  Con allBranches (Migración, quien importa) se ven las de todas las agencias, con su destino y un filtro,
  y se pueden cobrar y entregar todas; el comprobante lleva la serie de la agencia de destino de la encomienda.
  Si la encomienda no tiene código de seguridad (migradas sin él), se valida escribiendo
  el documento de quien retira.
*/
import { useState } from 'react'
import { useStore, setState, getState, money, fmtDate, fmtDateTime, takeCorrelative, uid, split, branchName } from '../data/store.js'
import { ID_TYPES } from '../data/seed.js'
import { Card, DataTable, Field, Select, Modal, toast, cleanDoc, docProps } from './ui.jsx'
import { Ticket } from '../pages/Shipments.jsx'
import { matches } from '../pages/Inventory.jsx'

// Íconos (trazos 24x24)
const ICO_PRINT = 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z'
const ICO_CHECK = 'M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14.01l-3-3'
const ICO_CASH = 'M3 6.5h18v11H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6 12h.01M18 12h.01' // billete: cobrar
const ICO_HANDOVER = 'M20 11.5V7.5L12 3 4 7.5v9l8 4.5 1.5-.8M4 7.5l8 4.5 8-4.5M12 12v9M15 17.5l2.2 2.2L21.5 15' // paquete con visto: entregar
const ICO_EYE = 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'
const ICO_EYE_OFF = 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22M14.12 14.12a3 3 0 1 1-4.24-4.24'
function DdIco({ d, size = 16 }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
}

const digits = (v) => v.replace(/\D/g, '')
export const extrasOf = (x) => (x.altReceivers?.length ? x.altReceivers : x.altReceiver ? [x.altReceiver] : [])
// Personas registradas para retirar: el destinatario y sus destinatarios opcionales
const pickupPeople = (x) => [x.receiver, ...extrasOf(x)].filter(Boolean)
export const describe = (x) => x.items.map((i) => `${i.qty} ${i.desc}`).join(', ')
// Código del artículo: los de kargo llevan «-01»; las migradas conservan su código anterior
export const articleCode = (x) => (x.legacy ? x.code : `${x.code}-01`)
const sameDoc = (a, b) => String(a || '').trim().toUpperCase() === String(b || '').trim().toUpperCase()

// Busca a una persona por su documento en los envíos (para autocompletar el comprobante)
const findPerson = (doc) => {
  if (!doc) return null
  const st = getState()
  for (const x of [...st.shipments, ...(st.migrated || [])]) {
    for (const p of [x.sender, x.receiver, x.client, ...extrasOf(x)]) if (p?.doc === doc) return p
  }
  return null
}

export default function DeliveryDesk({ collection = 'shipments', module = 'Depósito', title = 'Artículos almacenados', extraColumns = [], placeholder = 'Código o DNI del consignado', searchActions = null, rowActions = false, allBranches = false }) {
  const s = useStore()
  const me = s.session
  const list = s[collection] || []
  const [q, setQ] = useState('')
  const [applied, setApplied] = useState('')
  const [tab, setTab] = useState('Por entregar')
  const [branch, setBranch] = useState('')     // agencia de destino elegida (allBranches); vacío = todas
  const [detail, setDetail] = useState(null)   // «Detalles del artículo»
  const [secret, setSecret] = useState('')
  const [pickupDoc, setPickupDoc] = useState('') // documento escrito, si no hay código de seguridad
  const [omit, setOmit] = useState(false)       // «Omitir Código de Seguridad»: se entrega solo confirmando
  const [showSecret, setShowSecret] = useState(false)
  const [payFor, setPayFor] = useState(null)   // «Procesar Pago»
  const [step, setStep] = useState(1)
  const [idCheck, setIdCheck] = useState({ idType: 'DNI', doc: '' })
  const [pay, setPay] = useState({})
  const [error, setError] = useState('')
  const [printed, setPrinted] = useState(null)

  const base = list.filter((x) => (allBranches ? !branch || x.destBranchId === branch : x.destBranchId === me.branchId) && matches(x, applied))
  const rows = tab === 'Por entregar' ? base.filter((x) => x.status === 'Destino') : base.filter((x) => x.status === 'Entregado')
  const payTypes = (s.paymentByRole[me.roleId] || ['Efectivo']).filter((p) => p !== 'Por pagar')
  const cityOf = (branchId) => s.cities.find((c) => c.id === s.branches.find((b) => b.id === branchId)?.cityId)?.name || '-'
  const originName = (x) => x.originLabel || branchName(s, x.originBranchId)
  const originCity = (x) => x.originCity || cityOf(x.originBranchId)
  const live = (x) => x && list.find((y) => y.code === x.code) // estado actual del envío abierto

  const branchAddress = (branchId) => s.branches.find((b) => b.id === branchId)?.address || ''
  const weightOf = (x) => x.items.reduce((a, i) => a + (+i.weight || 0) * (+i.qty || 1), 0)
  // «Entregar encomienda» se habilita cuando hay código (o documento, si no existe) o si se omite
  const ready = (x) => (x.securityCode ? omit || !!secret.trim() : !!pickupDoc.trim())
  const openDetail = (x) => { setError(''); setSecret(''); setPickupDoc(''); setOmit(false); setShowSecret(false); setPayFor(null); setDetail(x) }
  const openPay = (x) => {
    if (x.status === 'Entregado') { toast(`${x.code} ya fue entregada`); return }
    setError(''); setDetail(null); setStep(1); setIdCheck({ idType: 'DNI', doc: '' }); setPayFor(x)
  }

  // Comprobante que se emitirá al cobrar: siguiente número de la serie de Boleta o Factura de la agencia de destino
  const nextDoc = (st, x, fiscal) => takeCorrelative(st, x.destBranchId, fiscal).number
  const noSeries = (x, fiscal) => `La agencia ${branchName(s, x.destBranchId)} no tiene una serie de ${fiscal} activa. Configúrala en Configuración › Series y Correlativos para poder cobrar.`

  // Graba la entrega (y el cobro si era por pagar) y abre el comprobante
  const commit = (x, picked, charge, skipped = false) => {
    const st = getState()
    let series = st.series
    let accounting = st.accounting
    let patch = {}
    if (charge) {
      const r = takeCorrelative(st, x.destBranchId, charge.fiscal)
      series = r.series
      patch = {
        paid: true, paymentType: charge.payType, docType: charge.fiscal, docNumber: r.number, collectedAt: new Date().toISOString(),
        billing: { idType: charge.idType, doc: charge.doc, name: charge.name, address: charge.address || '' }
      }
      if (st.config.accountingPush && r.number) {
        accounting = [{ id: uid(), shipment: x.code, doc: `${charge.fiscal} ${r.number}`, kind: 'Venta', client: charge.name, clientDoc: charge.doc, amount: x.total, at: patch.collectedAt, status: 'Pendiente', retries: 0, error: '-' }, ...accounting]
      }
    }
    const updated = { ...x, ...patch, status: 'Entregado', deliveredAt: new Date().toISOString(), deliveredBy: me.name, deliveredTo: picked.name }
    setState({ series, accounting, [collection]: (st[collection] || []).map((y) => y.code === x.code ? updated : y) },
      { module, action: 'Encomienda entregada', record: `Shipment(${x.code})`, before: 'Destino', after: charge ? `Entregado, cobrado ${money(x.total)} (${charge.payType})` : skipped ? 'Entregado, código de seguridad omitido' : 'Entregado' })
    if (st.config.printOnDelivery || charge) setPrinted(updated)
    return updated
  }

  /* ---- Pagada en origen ---- */
  const deliverPaid = () => {
    const x = live(detail)
    if (!x.paid) { setError('Esta encomienda es «Por pagar»: primero procesa el pago desde «POR PAGAR».'); return }
    // Con código: recoge el destinatario. Sin código: quien recoge es la persona
    // registrada (destinatario o autorizado) cuyo documento se escribió.
    let picked = x.receiver
    const skipped = !!x.securityCode && omit
    if (skipped) {
      // Omitido: se entrega al destinatario sin más datos
    } else if (x.securityCode) {
      if (!secret) { setError('Ingresa el código de seguridad que te da el destinatario.'); return }
      if (secret !== x.securityCode) { setError('El código de seguridad no coincide. Pídeselo de nuevo al destinatario.'); return }
    } else {
      picked = pickupPeople(x).find((pp) => sameDoc(pickupDoc, pp.doc))
      if (!picked) { setError('El documento no corresponde al destinatario ni a una persona autorizada.'); return }
    }
    commit(x, picked, null, skipped)
    toast(`Encomienda ${x.code} entregada a ${picked.name}`)
    setDetail(null)
  }

  /* ---- Por pagar ---- */
  const validateId = () => {
    const doc = idCheck.doc.trim()
    if (!doc) { setError('Ingresa el número de documento de quien retira.'); return }
    if (idCheck.idType === 'DNI' && !/^\d{8}$/.test(doc)) { setError('El DNI debe tener 8 dígitos.'); return }
    const person = pickupPeople(payFor).find((p) => (p.idType || 'DNI') === idCheck.idType && sameDoc(p.doc, doc))
    if (!person) { setError('El documento no corresponde a ningún destinatario registrado. No es posible continuar.'); return }
    setError('')
    setPay({ fiscal: 'Boleta', idType: person.idType || idCheck.idType, doc: person.doc, name: person.name, address: '', secret: '', payType: payTypes[0], picked: person })
    setStep(2)
  }

  const setP = (patch) => { setPay((p) => ({ ...p, ...patch })); setError('') }
  const setFiscal = (fiscal) => {
    const person = pay.picked
    setP(fiscal === 'Factura'
      ? { fiscal, idType: 'RUC', doc: '', name: '', address: '' }
      : { fiscal, idType: person.idType || 'DNI', doc: person.doc, name: person.name, address: '' })
  }
  const setPayDoc = (raw) => {
    const doc = cleanDoc(pay.fiscal === 'Factura' ? 'RUC' : pay.idType, raw)
    const found = (pay.fiscal === 'Factura' ? doc.length === 11 : doc.length >= 8) ? findPerson(doc) : null
    setP({ doc, ...(found && { name: found.name, ...(pay.fiscal === 'Factura' && found.address ? { address: found.address } : {}) }) })
  }

  const processPayment = () => {
    const x = live(payFor)
    const invoice = pay.fiscal === 'Factura'
    if (invoice) {
      if (pay.doc.length !== 11) { setError('Para factura ingresa un RUC de 11 dígitos.'); return }
      if (!pay.name.trim()) { setError('Ingresa la razón social de la empresa.'); return }
      if (!pay.address.trim()) { setError('Ingresa la dirección fiscal de la empresa.'); return }
    } else {
      if (!pay.doc.trim()) { setError('Ingresa el número de documento del cliente.'); return }
      if (pay.idType === 'DNI' && !/^\d{8}$/.test(pay.doc.trim())) { setError('El DNI debe tener 8 dígitos.'); return }
      if (!pay.name.trim()) { setError('Ingresa el nombre del cliente.'); return }
    }
    // Configuración del Sistema › Validate the receiver name and document number on To be paid delivery
    if (s.config.validateToBePaid && !/^(\d{8}|\d{11})$/.test(pay.doc.trim())) { setError('El documento de quien paga debe ser un DNI (8 dígitos) o RUC (11).'); return }
    // Sin código de seguridad (migradas), la identidad ya se validó con el documento en el paso 1
    if (x.securityCode) {
      if (!pay.secret) { setError('Ingresa el código de seguridad que te da el destinatario.'); return }
      if (pay.secret !== x.securityCode) { setError('El código de seguridad no coincide. Pídeselo de nuevo al destinatario.'); return }
    }
    // Sin serie no se cobra: quedaría pagada y sin comprobante
    if (!nextDoc(getState(), x, pay.fiscal)) { setError(noSeries(x, pay.fiscal)); return }
    commit(x, pay.picked, { fiscal: pay.fiscal, idType: invoice ? 'RUC' : pay.idType, doc: pay.doc.trim(), name: pay.name.trim(), address: pay.address.trim(), payType: pay.payType })
    toast(`Pago registrado y encomienda ${x.code} entregada a ${pay.picked.name}`)
    setPayFor(null)
  }

  const d = live(detail)
  const p = live(payFor)
  const t = p && split(p.total)

  return (
    <>
      <Card>
        <form className="filters" onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()) }}>
          <Field label="Buscar"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} /></Field>
          {allBranches && <Field label="Sucursal de destino">
            <Select value={branch} onChange={setBranch} placeholder="Todas"
              options={s.branches.filter((b) => b.status === 'Active' || list.some((x) => x.destBranchId === b.id)).map((b) => ({ value: b.id, label: b.name + (b.id === me.branchId ? ' (tu agencia)' : '') }))} />
          </Field>}
          <button className="btn orange btn-icon-only" type="submit" aria-label="Buscar" title="Buscar">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
          </button>
          {searchActions && <div className="search-actions">{searchActions}</div>}
        </form>
      </Card>
      <Card title={title} className="ct-list dd-stored" actions={
        <div className="pill-tabs">{['Por entregar', 'Entregados'].map((x) => <button key={x} type="button" className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{x}</button>)}</div>
      }>
        <div className={rowActions && tab === 'Por entregar' ? 'tbl-acts' : undefined}><DataTable rows={rows} columns={[
          { label: 'Codigo', render: (x) => <button className="link" onClick={() => openDetail(x)}>{articleCode(x)}</button> },
          ...extraColumns,
          ...(allBranches ? [{ label: 'Destino', render: (x) => branchName(s, x.destBranchId) }] : []),
          { label: 'Descripción', render: describe },
          // Migración muestra el documento del destinatario en lugar del remitente, y quien entregó en lugar de la recepción
          ...(rowActions ? [] : [{ label: 'Remitente', render: (x) => x.sender.name }]),
          { label: 'Destinatario', render: (x) => x.receiver.name },
          ...(rowActions ? [{ label: 'Doc. destinatario', render: (x) => <span className="nowrap">{x.receiver.doc ? `${x.receiver.idType || 'Doc.'} ${x.receiver.doc}` : '-'}</span> }] : []),
          { label: 'Pago', render: (x) => x.paid
            ? <span className="pay-pill paid">{x.collectedAt ? 'PAGADO' : x.paymentType.toUpperCase()}</span>
            : <button className="pay-pill due" onClick={() => openPay(x)}>POR PAGAR</button> },
          { label: 'Precio', render: (x) => money(x.total) },
          rowActions
            ? { label: 'Usuario', render: (x) => x.deliveredBy || '-' } // quien entregó
            : { label: 'Fecha Recepcionado', render: (x) => fmtDate(x.receivedAt) },
          { label: 'Fecha De Entrega', render: (x) => x.deliveredAt ? fmtDate(x.deliveredAt) : 'Pending' },
          ...(rowActions && tab === 'Por entregar' ? [{ label: 'Acciones', render: (x) => x.paid
            ? <button type="button" className="btn orange xs dd-act" aria-label={`Entregar ${x.code}`} title="Entregar" onClick={() => openDetail(x)}><DdIco d={ICO_HANDOVER} size={18} /></button>
            : <button type="button" className="btn red xs dd-act" aria-label={`Cobrar ${x.code}`} title="Cobrar" onClick={() => openPay(x)}><DdIco d={ICO_CASH} size={18} /></button> }] : [])
        ]} /></div>
      </Card>

      {/* Detalles del artículo */}
      {d && (
        <Modal title={`Detalles del artículo: ${articleCode(d)}`} wide onClose={() => setDetail(null)}
          headerExtra={<button type="button" className="btn orange xs art-print" aria-label="Imprimir" title="Imprimir" onClick={() => setPrinted(d)}><DdIco d={ICO_PRINT} size={14} /></button>}
          footer={d.status === 'Destino' && d.paid
            ? <button className="btn orange btn-ico art-deliver" disabled={!ready(d)} onClick={deliverPaid}><DdIco d={ICO_CHECK} size={17} /> Entregar encomienda</button>
            : null}>
          <div className="art2">
            <div>
              <p><b>Descripción:</b> {describe(d)}</p>
              <p><b>Cantidad:</b> {d.items.reduce((a, i) => a + (+i.qty || 0), 0)}</p>
              <p><b>Precio:</b> {money(d.total)}</p>
              <p><b>Fecha de Entrega:</b> {d.deliveredAt ? fmtDateTime(d.deliveredAt) : 'N/A'}</p>
            </div>
            <div>
              <p><b>Dimensiones:</b> {weightOf(d).toFixed(1)} (0 x 0 x 0) cm</p>
              <p><b>Fecha recepcionado:</b> {d.receivedAt ? fmtDateTime(d.receivedAt) : 'N/A'}</p>
            </div>
            <div><p><b>Código de Envío:</b> {d.code}</p></div>
            <div><p><b>Estado de pago:</b> <span className={d.paid ? '' : 'txt-red'}>{d.paid ? 'Pagado' : 'Por pagar'}</span></p></div>
            <div>
              <h4 className="art2-t">Remitente</h4>
              <p><b>Nombre:</b> {d.sender.name}</p>
              {d.sender.doc && <p><b>{d.sender.idType || 'Doc.'}:</b> {d.sender.doc}</p>}
              <p><b>Teléfono:</b> {d.sender.phone || '-'}</p>
              <p><b>Ciudad de Origen:</b> {originCity(d)}</p>
              <p><b>Dirección de la sucursal:</b> {branchAddress(d.originBranchId) || originName(d)}</p>
            </div>
            <div>
              <h4 className="art2-t">Destinatario</h4>
              <p><b>Nombre:</b> {d.receiver.name}</p>
              <p><b>{d.receiver.idType || 'Doc.'}:</b> {d.receiver.doc}</p>
              <p><b>Teléfono:</b> {d.receiver.phone || '-'}</p>
              <p><b>Ciudad de Destino:</b> {cityOf(d.destBranchId)}</p>
              <p><b>Dirección de la sucursal:</b> {branchAddress(d.destBranchId) || branchName(s, d.destBranchId)}</p>
              {extrasOf(d).map((x) => <p key={x.doc}><b>También recibe:</b> {x.name} ({x.idType || 'Doc.'} {x.doc})</p>)}
            </div>
            {d.legacy && <div className="art2-full"><p><b>Migrada de:</b> {d.legacy.operator || 'Sistema anterior'}{d.legacy.issuedDoc ? ` · ${d.legacy.issuedDoc}` : ''}{d.legacy.notes ? ` · ${d.legacy.notes}` : ''}</p></div>}
            {d.homeDelivery && <div className="art2-full"><p><b>Entrega a domicilio:</b> {d.homeDelivery.address}</p></div>}
          </div>

          {d.status === 'Entregado' ? (
            <p className="art-notice">Esta encomienda ya fue entregada el {fmtDateTime(d.deliveredAt)}{d.deliveredTo ? ` a ${d.deliveredTo}` : ''}.</p>
          ) : !d.paid ? (
            <div className="art-due">
              <p>Esta encomienda es <strong>por pagar</strong>: se entrega desde «POR PAGAR», donde validas al destinatario y procesas el pago.</p>
              <button className="btn red" onClick={() => openPay(d)}>Ir a Procesar Pago</button>
            </div>
          ) : (
            <>
              <div className="art2-sec">
                {d.securityCode ? !omit && (
                  <Field label="Código de Seguridad">
                    <div className="pwd">
                      <input type={showSecret ? 'text' : 'password'} autoComplete="off" value={secret} onChange={(e) => { setSecret(e.target.value); setError('') }} onKeyDown={(e) => e.key === 'Enter' && ready(d) && deliverPaid()} />
                      <button type="button" className="pwd-eye" aria-label={showSecret ? 'Ocultar código' : 'Mostrar código'} title={showSecret ? 'Ocultar código' : 'Mostrar código'} onClick={() => setShowSecret(!showSecret)}><DdIco d={showSecret ? ICO_EYE_OFF : ICO_EYE} size={17} /></button>
                    </div>
                  </Field>
                ) : (
                  <Field label="N° de documento de quien recoge">
                    <input autoComplete="off" maxLength={12} value={pickupDoc} onChange={(e) => { setPickupDoc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setError('') }} onKeyDown={(e) => e.key === 'Enter' && ready(d) && deliverPaid()} />
                  </Field>
                )}
                {d.securityCode && (
                  <label className="art2-omit">
                    <input type="checkbox" checked={omit} onChange={(e) => { setOmit(e.target.checked); setSecret(''); setPickupDoc(''); setError('') }} />
                    Omitir Código de Seguridad
                  </label>
                )}
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              {d.securityCode && !d.legacy && !omit && <p className="muted small">Práctica: el código de seguridad de los envíos de ejemplo es <code>1234</code>.</p>}
            </>
          )}
        </Modal>
      )}
      {/* Procesar Pago */}
      {p && (
        <Modal title={`Procesar Pago ${articleCode(p)}`} onClose={() => setPayFor(null)} footer={<>
          <button className="btn ghost" onClick={() => setPayFor(null)}>Cancelar</button>
          <button className="btn red" onClick={step === 1 ? validateId : processPayment}>Procesar Pago</button>
        </>}>
          {step === 1 ? (
            <>
              <p className="muted">Valida la identidad: ingresa el documento de la persona que retira.</p>
              <div className="grid2">
                <Field label="Tipo de documento"><Select value={idCheck.idType} onChange={(v) => { setIdCheck({ idType: v, doc: cleanDoc(v, idCheck.doc) }); setError('') }} options={ID_TYPES} placeholder={null} /></Field>
                <Field label="Número de documento"><input autoFocus {...docProps(idCheck.idType)} value={idCheck.doc} onChange={(e) => { setIdCheck({ ...idCheck, doc: cleanDoc(idCheck.idType, e.target.value) }); setError('') }} onKeyDown={(e) => e.key === 'Enter' && validateId()} /></Field>
              </div>
            </>
          ) : (
            <>
              <div className="pay-sum">
                <p><span>Subtotal:</span><span>{money(t.gravada)}</span></p>
                <p><span>I.G.V (18%):</span><span>{money(t.igv)}</span></p>
                <p className="total"><span>Total:</span><span>{money(t.total)}</span></p>
              </div>
              <div className="radio-row" role="radiogroup" aria-label="Tipo de documento fiscal">
                <span>Tipo de documento fiscal</span>
                {['Boleta', 'Factura'].map((x) => <label key={x}><input type="radio" name="fiscal" checked={pay.fiscal === x} onChange={() => setFiscal(x)} /> {x}</label>)}
              </div>
              {nextDoc(s, p, pay.fiscal)
                ? <p className="muted small">Se emitirá la {pay.fiscal.toLowerCase()} <b>{nextDoc(s, p, pay.fiscal)}</b> con la serie de {branchName(s, p.destBranchId)}.</p>
                : <p className="form-error">{noSeries(p, pay.fiscal)}</p>}
              <div className="grid2">
                <Field label="Tipo de documento"><Select value={pay.idType} disabled={pay.fiscal === 'Factura'} onChange={(v) => setP({ idType: v, doc: cleanDoc(v, pay.doc) })} options={ID_TYPES} placeholder={null} /></Field>
                <Field label={pay.fiscal === 'Factura' ? 'RUC' : 'Número de documento'} required><input {...docProps(pay.fiscal === 'Factura' ? 'RUC' : pay.idType)} value={pay.doc} onChange={(e) => setPayDoc(e.target.value)} /></Field>
              </div>
              <Field label={pay.fiscal === 'Factura' ? 'Razón social' : 'Nombre'} required><input value={pay.name} onChange={(e) => setP({ name: e.target.value })} /></Field>
              {pay.fiscal === 'Factura' && <Field label="Dirección fiscal" required><input value={pay.address} onChange={(e) => setP({ address: e.target.value })} /></Field>}
              {p.securityCode && <Field label="Código de Seguridad" required><input type="password" autoComplete="off" value={pay.secret} onChange={(e) => setP({ secret: e.target.value })} /></Field>}
              <div className="radio-row" role="radiogroup" aria-label="Tipo de pago">
                <span>Tipo de pago</span>
                {payTypes.map((x) => <label key={x}><input type="radio" name="paytype" checked={pay.payType === x} onChange={() => setP({ payType: x })} /> {x}</label>)}
              </div>
              <p className="muted small">Entrega a: <b>{pay.picked.name}</b>.{p.securityCode && !p.legacy && <> Práctica: el código de seguridad de los envíos de ejemplo es <code>1234</code>.</>}</p>
            </>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
        </Modal>
      )}

      {printed && <Ticket width={1300} title={printed.status === 'Entregado' ? 'Comprobante de entrega' : 'Detalle del envío'} shipment={printed} onClose={() => setPrinted(null)} />}
    </>
  )
}
