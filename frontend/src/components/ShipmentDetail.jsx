import { useState } from 'react'
import { useStore, setState, money, fmtDateTime } from '../data/store.js'
import { ID_TYPES } from '../data/seed.js'
import { Modal, Field, Select, Badge, toast, cleanDoc, docProps } from './ui.jsx'
import { Ticket, GrtDoc } from '../pages/Shipments.jsx'

/*
  Detalles del pedido (clic en una encomienda de Inventario), como en el sistema real:
  acciones Cancelar · Descargar Documento · Descargar GRT · Agregar Consignado · Resetear Código de Seguridad,
  datos de la OT, remitente y destinatario con ciudad, agencia y dirección de agencia, y tabla de artículos.
*/
const DOC_LEN = { DNI: 8, RUC: 11 }
// Mismo logo de la cabecera (Layout.jsx); s.company.logoUrl lo reemplaza si se define
const BRAND_LOGO = 'https://ts-reports-development.s3.amazonaws.com/uploads/aac1a13b-7bb2-4d26-89f2-ec4271ebc1aa/kupos-logo2.png'
const Ico = ({ d }) => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
const I = {
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM5.6 5.6l12.8 12.8',
  down: 'M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14',
  key: 'M14.5 9.5a4 4 0 1 0-1.4 3L20 19.5M17.5 17l2-2',
  print: 'M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z'
}

export default function ShipmentDetail({ shipment, onClose, onCancel }) {
  const s = useStore()
  // Siempre la versión actual del envío (cambia al agregar consignado o resetear el código)
  const x = s.shipments.find((v) => v.code === shipment.code) || shipment
  const [doc, setDoc] = useState(null)        // 'ticket' | 'grt'
  const [addPerson, setAddPerson] = useState(null)

  const branch = (id) => s.branches.find((b) => b.id === id)
  const cityOf = (b) => s.cities.find((c) => c.id === b?.cityId)?.name || '-'
  const origin = branch(x.originBranchId)
  const dest = branch(x.destBranchId)
  const extras = x.altReceivers || (x.altReceiver ? [x.altReceiver] : [])
  const closed = ['Entregado', 'Anulado'].includes(x.status)
  const canCancel = x.status === 'Origen' && !x.manifestCode

  const resetCode = () => {
    if (!confirm(`¿Generar un nuevo código de seguridad para ${x.code}? El código anterior dejará de servir.`)) return
    const code = String(Math.floor(1000 + Math.random() * 9000))
    setState((st) => ({ shipments: st.shipments.map((v) => v.code === x.code ? { ...v, securityCode: code } : v) }),
      { module: 'Inventario', action: 'Código de seguridad reseteado', record: `Shipment(${x.code})` })
    alert(`Nuevo código de seguridad de ${x.code}: ${code}\n(En el sistema real se envía al remitente.)`)
  }

  const savePerson = () => {
    const p = { ...addPerson, doc: addPerson.doc.trim(), name: addPerson.name.trim().toUpperCase(), phone: addPerson.phone.trim() }
    const len = DOC_LEN[p.idType]
    if (!p.doc) { toast('Ingresa el número de documento', 'err'); return }
    if (len && (p.doc.length !== len || !/^\d+$/.test(p.doc))) { toast(`El ${p.idType} debe tener ${len} dígitos`, 'err'); return }
    if (!p.name) { toast('Ingresa el nombre completo', 'err'); return }
    if (p.phone && !/^\d{9}$/.test(p.phone)) { toast('El teléfono debe tener 9 dígitos', 'err'); return }
    if ([x.receiver, ...extras].some((q) => q?.doc === p.doc)) { toast('Esa persona ya puede recoger la encomienda', 'err'); return }
    setState((st) => ({ shipments: st.shipments.map((v) => {
      if (v.code !== x.code) return v
      const list = [...(v.altReceivers || (v.altReceiver ? [v.altReceiver] : [])), p]
      return { ...v, altReceivers: list, altReceiver: list[0] }
    }) }), { module: 'Inventario', action: 'Consignado agregado', record: `Shipment(${x.code})`, after: `${p.name} (${p.idType} ${p.doc})` })
    toast(`${p.name} también podrá recoger la encomienda`)
    setAddPerson(null)
  }

  const Person = ({ title, p, b }) => (
    <div className="sd-person">
      <h4>{title}</h4>
      <p><b>Nombre:</b> {p.name}</p>
      <p><b>{p.idType || 'Doc.'}:</b> {p.doc}</p>
      <p><b>Teléfono:</b> {p.phone || '-'}</p>
      <p><b>Ciudad:</b> {cityOf(b)}</p>
      <p><b>Agencia:</b> {b?.name || x.originLabel || '-'}</p>
      <p><b>Dirección:</b> <span>{b?.address || '-'}</span></p>
    </div>
  )

  return (
    <>
      <Modal wide width={1180} title={`Detalles del pedido: ${x.code}`} onClose={onClose}
        headerExtra={<button className="btn orange sd-print" title="Imprimir comprobante" aria-label="Imprimir comprobante" onClick={() => setDoc('ticket')}><Ico d={I.print} /></button>}>
        <div className="sd-actions">
          <button className="btn outline-red sm" disabled={!canCancel} title={canCancel ? 'Anular la encomienda' : 'Solo se anulan encomiendas en origen y fuera de un manifiesto'} onClick={() => onCancel?.(x)}><Ico d={I.ban} /> Cancelar</button>
          <button className="btn orange sm" onClick={() => setDoc('ticket')}><Ico d={I.down} /> Descargar Documento</button>
          <button className="btn outline-red sm" disabled={!x.grtNumber} title={x.grtNumber ? `GRT ${x.grtNumber}` : 'La encomienda aún no tiene GRT'} onClick={() => setDoc('grt')}><Ico d={I.down} /> Descargar GRT</button>
          <button className="btn outline-red sm" disabled={closed} onClick={() => setAddPerson({ idType: 'DNI', doc: '', name: '', phone: '' })}>Agregar Consignado</button>
          <button className="btn outline-red sm" disabled={closed} onClick={resetCode}><Ico d={I.key} /> Resetear Código de Seguridad</button>
        </div>

        <div className="sd-brand"><img src={s.company.logoUrl || BRAND_LOGO} alt={s.company.operatorName || s.company.name} /></div>

        <div className="sd-head">
          <p><b>N° OT:</b> {x.code}</p>
          <p><b>Documento:</b> {x.docNumber ? `${x.docType} ${x.docNumber}` : ''}</p>
          <p><b>Tipo de pago:</b> <span className={`sd-pay ${x.paid ? 'paid' : 'due'}`}>{x.paid ? x.paymentType : 'Por pagar'}</span></p>
          <p><b>Fecha de emisión:</b> {fmtDateTime(x.createdAt)}</p>
          {x.transport && <p><b>Tipo de servicio:</b> {x.transport}</p>}
          {x.status === 'Anulado' && <p className="txt-red"><b>Anulada:</b> {x.cancelReason || '-'}</p>}
        </div>

        <div className="sd-people">
          <Person title="Datos del remitente:" p={x.sender} b={origin} />
          <Person title="Datos del destinatario:" p={x.receiver} b={dest} />
        </div>
        {extras.length > 0 && (
          <div className="sd-extra">
            <h4>También pueden recoger:</h4>
            {extras.map((p) => <p key={p.doc}>{p.name} · {p.idType || 'Doc.'} {p.doc}{p.phone ? ` · ${p.phone}` : ''}</p>)}
          </div>
        )}

        <h4 className="sd-items-title">Artículos ({x.items.length})</h4>
        <div className="table-wrap sd-items">
          <table className="tbl">
            <thead><tr><th>Codigo</th><th>Descripción</th><th>Cantidad</th><th>Comentarios</th><th>Precio</th><th>Estado</th></tr></thead>
            <tbody>
              {x.items.map((i, n) => (
                <tr key={i.id || n}>
                  <td>{x.code}-{String(n + 1).padStart(2, '0')}</td>
                  <td>{String(i.desc || '').toUpperCase()}</td>
                  <td>{i.qty}</td>
                  <td>{i.comment || '-'}</td>
                  <td>{money(i.price)}</td>
                  <td><Badge>{x.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>

      {doc === 'ticket' && <Ticket shipment={x} title="Documento de la encomienda" onClose={() => setDoc(null)} />}
      {doc === 'grt' && <GrtDoc shipment={x} onClose={() => setDoc(null)} />}
      {addPerson && (
        <Modal title="Agregar consignado" onClose={() => setAddPerson(null)} footer={<>
          <button className="btn ghost" onClick={() => setAddPerson(null)}>Cancelar</button>
          <button className="btn red" onClick={savePerson}>Agregar</button>
        </>}>
          <p className="muted small">Otra persona autorizada a recoger la encomienda. Al entregar se valida con su documento.</p>
          <div className="grid2">
            <Field label="Tipo de documento" required><Select value={addPerson.idType} onChange={(v) => setAddPerson({ ...addPerson, idType: v, doc: '' })} options={ID_TYPES} placeholder={null} /></Field>
            <Field label="N° de documento" required><input autoFocus {...docProps(addPerson.idType)} value={addPerson.doc} onChange={(e) => setAddPerson({ ...addPerson, doc: cleanDoc(addPerson.idType, e.target.value) })} /></Field>
            <Field label="Nombre completo" required><input value={addPerson.name} onChange={(e) => setAddPerson({ ...addPerson, name: e.target.value })} /></Field>
            <Field label="Teléfono"><input inputMode="tel" maxLength={9} value={addPerson.phone} onChange={(e) => setAddPerson({ ...addPerson, phone: e.target.value.replace(/\D/g, '').slice(0, 9) })} /></Field>
          </div>
        </Modal>
      )}
    </>
  )
}
