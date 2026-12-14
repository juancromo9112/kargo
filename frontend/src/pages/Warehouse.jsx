import { useState } from 'react'
import { useStore, setState, getState, money, fmtDate, takeCorrelative, uid } from '../data/store.js'
import { Card, DataTable, Field, Select, Modal, PageHeader, toast } from '../components/ui.jsx'
import { Ticket } from './Shipments.jsx'
import { matches } from './Inventory.jsx'

export default function Warehouse() {
  const s = useStore()
  const me = s.session
  const [q, setQ] = useState('')
  const [applied, setApplied] = useState('')
  const [tab, setTab] = useState('Por entregar')
  const [deliver, setDeliver] = useState(null)
  const [form, setForm] = useState({})
  const [printed, setPrinted] = useState(null)

  const base = s.shipments.filter((x) => x.destBranchId === me.branchId && matches(x, applied))
  const rows = tab === 'Por entregar' ? base.filter((x) => x.status === 'Destino') : base.filter((x) => x.status === 'Entregado')
  const payTypes = (s.paymentByRole[me.roleId] || ['Efectivo']).filter((p) => p !== 'Por pagar')

  const open = (x) => { setDeliver(x); setForm({ who: 'receiver', doc: '', code: '', paymentType: payTypes[0], docType: 'Boleta' }) }

  const confirmDelivery = () => {
    const x = deliver
    // Destinatarios opcionales: hasta 3 por envío (who = 'alt0', 'alt1'…)
    const alts = (x.altReceivers?.length ? x.altReceivers : x.altReceiver ? [x.altReceiver] : [])
    const picked = form.who.startsWith('alt') ? alts[+form.who.slice(3) || 0] : x.receiver
    const expectedDoc = picked?.doc
    if (form.doc.trim() !== expectedDoc) { toast('El documento no coincide con el destinatario', 'err'); return }
    if (form.code !== x.securityCode) { toast('Código de seguridad incorrecto', 'err'); return }
    const st = getState()
    // Configuración del Sistema › Validate the receiver name and document number on To be paid delivery
    const checkPayer = !x.paid && st.config.validateToBePaid
    if (checkPayer && (!(form.payerName || '').trim() || !/^(\d{8}|\d{11})$/.test((form.payerDoc || '').trim()))) {
      toast('Por pagar: ingresa el nombre y el DNI (8 dígitos) o RUC (11) de quien paga', 'err'); return
    }
    let series = st.series
    let patch = {}
    let accounting = st.accounting
    if (!x.paid) {
      const r = takeCorrelative(st, me.branchId, form.docType)
      series = r.series
      patch = { paid: true, paymentType: form.paymentType, docType: form.docType, docNumber: r.number, collectedAt: new Date().toISOString() }
      if (st.config.accountingPush && r.number) {
        accounting = [{ id: uid(), shipment: x.code, doc: `${form.docType} ${r.number}`, kind: 'Venta', client: checkPayer ? form.payerName.trim() : x.receiver.name, clientDoc: checkPayer ? form.payerDoc.trim() : x.receiver.doc, amount: x.total, at: patch.collectedAt, status: 'Pendiente', retries: 0, error: '-' }, ...accounting]
      }
    }
    const updated = { ...x, ...patch, status: 'Entregado', deliveredAt: new Date().toISOString(), deliveredBy: me.name, deliveredTo: picked.name }
    setState({ series, accounting, shipments: st.shipments.map((y) => y.code === x.code ? updated : y) },
      { module: 'Depósito', action: 'Encomienda entregada', record: `Shipment(${x.code})`, before: 'Destino', after: x.paid ? 'Entregado' : `Entregado, cobrado ${money(x.total)} (${form.paymentType})` })
    toast(`Encomienda ${x.code} entregada`)
    setDeliver(null)
    if (st.config.printOnDelivery || !x.paid) setPrinted(updated)
  }

  return (
    <>
      <PageHeader title="Depósito" subtitle="Artículos recibidos y disponibles para entrega" />
      <Card>
        <form className="filters" onSubmit={(e) => { e.preventDefault(); setApplied(q) }}>
          <Field label="Buscar"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Código, nombre o documento" /></Field>
          <button className="btn red" type="submit">Buscar</button>
        </form>
      </Card>
      <Card title="Artículos almacenados" actions={
        <div className="seg">{['Por entregar', 'Entregados'].map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
      }>
        <DataTable rows={rows} columns={[
          { label: 'Codigo', render: (x) => `${x.code}-01` },
          { label: 'Descripción', render: (x) => x.items.map((i) => `${i.qty} ${i.desc}`).join(', ') },
          { label: 'Remitente', render: (x) => x.sender.name },
          { label: 'Destinatario', render: (x) => x.receiver.name },
          { label: 'Pago', render: (x) => <span className={x.paid ? '' : 'txt-red'}>{x.paid ? x.paymentType.toUpperCase() : 'POR PAGAR'}</span> },
          { label: 'Precio', render: (x) => money(x.total) },
          { label: 'Fecha Recepcionado', render: (x) => fmtDate(x.receivedAt) },
          { label: 'Fecha De Entrega', render: (x) => x.deliveredAt ? fmtDate(x.deliveredAt) : 'Pending' },
          { label: 'Acciones', render: (x) => x.status === 'Destino'
            ? <button className="btn red xs" onClick={() => open(x)}>Entregar</button>
            : <button className="btn ghost xs" onClick={() => setPrinted(x)}>Ver</button> }
        ]} />
      </Card>

      {deliver && (
        <Modal title={`Entregar ${deliver.code}`} onClose={() => setDeliver(null)} footer={<>
          <button className="btn ghost" onClick={() => setDeliver(null)}>Cancelar</button>
          <button className="btn red" onClick={confirmDelivery}>{deliver.paid ? 'Entregar' : `Cobrar ${money(deliver.total)} y entregar`}</button>
        </>}>
          <div className="detail-grid">
            <div><small>Destinatario</small>{deliver.receiver.name} ({deliver.receiver.idType})</div>
            <div><small>Artículos</small>{deliver.items.map((i) => `${i.qty} ${i.desc}`).join(', ')}</div>
            {deliver.homeDelivery && <div><small>Domicilio</small>{deliver.homeDelivery.address}</div>}
          </div>
          {(deliver.altReceivers?.length > 0 || deliver.altReceiver) && (
            <Field label="¿Quién recoge?">
              <Select value={form.who} onChange={(v) => setForm({ ...form, who: v })} placeholder={null}
                options={[{ value: 'receiver', label: deliver.receiver.name }, ...(deliver.altReceivers?.length ? deliver.altReceivers : [deliver.altReceiver]).map((p, n) => ({ value: `alt${n}`, label: `${p.name} (opcional)` }))]} />
            </Field>
          )}
          <div className="grid2">
            <Field label="N° Documento de quien recoge" required><input value={form.doc} onChange={(e) => setForm({ ...form, doc: e.target.value })} /></Field>
            <Field label="Código de Seguridad" required><input type="password" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          </div>
          {!deliver.paid && (
            <div className="grid2 box-warn">
              <Field label="Tipo de pago" required><Select value={form.paymentType} onChange={(v) => setForm({ ...form, paymentType: v })} options={payTypes} placeholder={null} /></Field>
              <Field label="Documento Fiscal" required><Select value={form.docType} onChange={(v) => setForm({ ...form, docType: v })} options={['Boleta', 'Factura']} placeholder={null} /></Field>
              {s.config.validateToBePaid && <>
                <Field label="Nombre de quien paga" required><input value={form.payerName || ''} onChange={(e) => setForm({ ...form, payerName: e.target.value })} /></Field>
                <Field label="DNI / RUC de quien paga" required><input inputMode="numeric" value={form.payerDoc || ''} onChange={(e) => setForm({ ...form, payerDoc: e.target.value.replace(/\D/g, '') })} /></Field>
              </>}
            </div>
          )}
          <p className="muted small">Práctica: el código de seguridad de los envíos de ejemplo es <code>1234</code>.</p>
        </Modal>
      )}
      {printed && <Ticket title={printed.status === 'Entregado' ? 'Comprobante de entrega' : 'Detalle del envío'} shipment={printed} onClose={() => setPrinted(null)} />}
    </>
  )
}
