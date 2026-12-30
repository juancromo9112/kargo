import { useState } from 'react'
import { useStore, money, fmtDateTime, branchName, localYmd } from '../data/store.js'
import { PAYMENT_TYPES, SHIPMENT_STATES } from '../data/seed.js'
import { Card, DataTable, Field, Select, Badge, PageHeader, downloadCsv, toast, DateInput } from '../components/ui.jsx'

const MIGRATED = 'Reporte de encomiendas migradas'
const TYPES = ['Reporte de Envíos', 'Reporte de Entregas', MIGRATED, 'Reporte de Manifiestos', 'Reporte de Gastos e ingresos', 'Reporte de Caja']
const RANGES = ['Hoy', 'Ayer', 'Últimos 7 días', 'Este mes', 'Personalizado']

function rangeDates(r, from, to) {
  const d = new Date()
  const ymd = (x) => localYmd(x)
  const back = (n) => { const x = new Date(d); x.setDate(x.getDate() - n); return ymd(x) }
  if (r === 'Hoy') return [ymd(d), ymd(d)]
  if (r === 'Ayer') return [back(1), back(1)]
  if (r === 'Últimos 7 días') return [back(6), ymd(d)]
  if (r === 'Este mes') return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), ymd(d)]
  return [from, to]
}
const within = (iso, [a, b]) => iso && (!a || localYmd(iso) >= a) && (!b || localYmd(iso) <= b)

export default function Reports() {
  const s = useStore()
  const [f, setF] = useState({ type: TYPES[0], branch: '', user: '', status: '', payment: '', range: 'Hoy', from: '', to: '' })
  const [hidden, setHidden] = useState(false)
  const [ran, setRan] = useState(null) // filtros del reporte ejecutado
  const set = (p) => setF({ ...f, ...p })
  const users = s.users.filter((u) => !f.branch || u.branchId === f.branch)

  // Se calcula con los datos actuales: si una encomienda cambia de estado, el reporte abierto se actualiza solo
  const build = (f) => {
    const range = rangeDates(f.range, f.from, f.to)
    const userName = s.users.find((u) => u.id === f.user)?.name
    let rows, columns, total
    if (f.type === 'Reporte de Envíos' || f.type === 'Reporte de Entregas') {
      const delivered = f.type === 'Reporte de Entregas'
      rows = s.shipments.filter((x) => within(delivered ? x.deliveredAt : x.createdAt, range) &&
        (!f.branch || (delivered ? x.destBranchId : x.originBranchId) === f.branch) &&
        (!userName || (delivered ? x.deliveredBy : x.createdBy) === userName) &&
        (!f.status || x.status === f.status) && (!f.payment || x.paymentType === f.payment))
      columns = [
        { label: 'Código', key: 'code' },
        { label: 'Comprobante', render: (x) => x.docNumber ? `${x.docType} ${x.docNumber}` : '-', csv: (x) => x.docNumber || '' },
        { label: 'Origen', render: (x) => branchName(s, x.originBranchId), csv: (x) => branchName(s, x.originBranchId) },
        { label: 'Destino', render: (x) => branchName(s, x.destBranchId), csv: (x) => branchName(s, x.destBranchId) },
        { label: 'Remitente', render: (x) => x.sender.name, csv: (x) => x.sender.name },
        { label: 'Destinatario', render: (x) => x.receiver.name, csv: (x) => x.receiver.name },
        { label: 'Estado', render: (x) => <Badge>{x.status}</Badge>, csv: (x) => x.status },
        { label: 'Tipo de pago', key: 'paymentType' },
        { label: 'Total', render: (x) => money(x.total), csv: (x) => x.total },
        { label: delivered ? 'Entregado' : 'Emitido', render: (x) => fmtDateTime(delivered ? x.deliveredAt : x.createdAt), csv: (x) => delivered ? x.deliveredAt : x.createdAt },
        { label: 'Usuario', render: (x) => delivered ? x.deliveredBy : x.createdBy, csv: (x) => delivered ? x.deliveredBy : x.createdBy }
      ]
      total = rows.filter((x) => x.status !== 'Anulado').reduce((a, x) => a + x.total, 0)
    } else if (f.type === MIGRATED) {
      // Solo lo importado en Migración. Fechas: día de la importación (la emisión es la del sistema anterior);
      // agencia: la de destino; usuario: quien entregó
      const origin = (x) => x.originLabel || branchName(s, x.originBranchId)
      rows = (s.migrated || []).filter((x) => within(x.receivedAt, range) &&
        (!f.branch || x.destBranchId === f.branch) && (!userName || x.deliveredBy === userName) &&
        (!f.status || x.status === f.status) && (!f.payment || x.paymentType === f.payment))
      columns = [
        { label: 'Código', key: 'code' },
        { label: 'Comprobante', render: (x) => x.docNumber ? `${x.docType} ${x.docNumber}` : '-', csv: (x) => x.docNumber || '' },
        { label: 'Origen', render: origin, csv: origin },
        { label: 'Destino', render: (x) => branchName(s, x.destBranchId), csv: (x) => branchName(s, x.destBranchId) },
        { label: 'Remitente', render: (x) => x.sender.name, csv: (x) => x.sender.name },
        { label: 'Destinatario', render: (x) => x.receiver.name, csv: (x) => x.receiver.name },
        { label: 'Estado', render: (x) => <Badge>{x.status}</Badge>, csv: (x) => x.status },
        { label: 'Tipo de pago', key: 'paymentType' },
        { label: 'Total', render: (x) => money(x.total), csv: (x) => x.total },
        { label: 'Emitido', render: (x) => fmtDateTime(x.createdAt), csv: (x) => x.createdAt },
        { label: 'Migrado', render: (x) => fmtDateTime(x.receivedAt), csv: (x) => x.receivedAt },
        { label: 'Entregado', render: (x) => x.deliveredAt ? fmtDateTime(x.deliveredAt) : '-', csv: (x) => x.deliveredAt || '' },
        { label: 'Usuario', render: (x) => x.deliveredBy || '-', csv: (x) => x.deliveredBy || '' }
      ]
      total = rows.filter((x) => x.status !== 'Anulado').reduce((a, x) => a + x.total, 0)
    } else if (f.type === 'Reporte de Manifiestos') {
      rows = s.manifests.filter((m) => within(m.date, range) && (!f.branch || m.originBranchId === f.branch))
      columns = [
        { label: 'Código', key: 'code' }, { label: 'Servicio', key: 'serviceId' },
        { label: 'Origen', render: (m) => branchName(s, m.originBranchId), csv: (m) => branchName(s, m.originBranchId) },
        { label: 'Destino', render: (m) => s.cities.find((c) => c.id === m.destCityId)?.name, csv: (m) => s.cities.find((c) => c.id === m.destCityId)?.name },
        { label: 'Vehículo', key: 'vehicle' }, { label: 'Conductor', key: 'driver1' },
        { label: 'Encomiendas', render: (m) => m.shipmentCodes.length, csv: (m) => m.shipmentCodes.length },
        { label: 'Estado', render: (m) => <Badge>{m.status}</Badge>, csv: (m) => m.status },
        { label: 'Fecha', render: (m) => fmtDateTime(m.date), csv: (m) => m.date }
      ]
    } else if (f.type === 'Reporte de Gastos e ingresos') {
      rows = s.transactions.filter((x) => within(x.date + 'T12:00:00', range) && (!f.branch || x.branchId === f.branch) && (!userName || x.user === userName) && (!f.payment || x.paymentType === f.payment))
      columns = [
        { label: 'Recibo', key: 'number' }, { label: 'Fecha', key: 'date' }, { label: 'Tipo', key: 'kind' },
        { label: 'Concepto', render: (x) => s.expenseCategories.find((c) => c.id === x.categoryId)?.name, csv: (x) => s.expenseCategories.find((c) => c.id === x.categoryId)?.name },
        { label: 'Tipo de pago', key: 'paymentType' }, { label: 'Monto', render: (x) => money(x.amount), csv: (x) => x.amount },
        { label: 'Usuario', key: 'user' }, { label: 'Estado', render: (x) => <Badge>{x.status}</Badge>, csv: (x) => x.status }
      ]
      total = rows.filter((x) => x.status === 'Activo').reduce((a, x) => a + (x.kind === 'Ingreso' ? x.amount : -x.amount), 0)
    } else {
      // Caja: lo cobrado (envíos pagados en origen + cobros en destino) menos gastos, por tipo de pago
      const byPay = {}
      const add = (k, field, v) => { byPay[k] = byPay[k] || { pago: k, ventas: 0, cobros: 0, gastos: 0, ingresos: 0 }; byPay[k][field] += v }
      s.shipments.forEach((x) => {
        if (x.status === 'Anulado') return
        if (x.paymentType !== 'Por pagar' && !x.collectedAt && within(x.createdAt, range) && (!f.branch || x.originBranchId === f.branch) && (!userName || x.createdBy === userName)) add(x.paymentType, 'ventas', x.total)
        if (x.collectedAt && within(x.collectedAt, range) && (!f.branch || x.destBranchId === f.branch) && (!userName || x.deliveredBy === userName)) add(x.paymentType, 'cobros', x.total)
      })
      s.transactions.forEach((x) => { if (x.status === 'Activo' && within(x.date + 'T12:00:00', range) && (!f.branch || x.branchId === f.branch) && (!userName || x.user === userName)) add(x.paymentType, x.kind === 'Gasto' ? 'gastos' : 'ingresos', x.amount) })
      rows = Object.values(byPay).map((r) => ({ ...r, id: r.pago, neto: r.ventas + r.cobros + r.ingresos - r.gastos }))
      columns = [
        { label: 'Tipo de pago', key: 'pago' },
        { label: 'Ventas en origen', render: (r) => money(r.ventas), csv: (r) => r.ventas },
        { label: 'Cobros en destino', render: (r) => money(r.cobros), csv: (r) => r.cobros },
        { label: 'Ingresos', render: (r) => money(r.ingresos), csv: (r) => r.ingresos },
        { label: 'Gastos', render: (r) => money(r.gastos), csv: (r) => r.gastos },
        { label: 'Neto', render: (r) => <strong>{money(r.neto)}</strong>, csv: (r) => r.neto }
      ]
      total = rows.reduce((a, r) => a + r.neto, 0)
    }
    return { rows, columns, total, type: f.type, range }
  }
  const run = (e) => { e.preventDefault(); setRan(f); setHidden(true) }
  const result = ran && build(ran)

  return (
    <>
      <PageHeader title="Informes" />
      <Card className="report-card">
        {!hidden && (
          <form onSubmit={run} className="form-h">
            <Field label="Tipo de reporte" required><Select value={f.type} onChange={(v) => set({ type: v })} options={TYPES} placeholder={null} /></Field>
            <Field label="Agencia"><Select value={f.branch} onChange={(v) => set({ branch: v, user: '' })} options={s.branches.map((b) => ({ value: b.id, label: b.name }))} /></Field>
            <Field label="Usuarios de sucursal"><Select value={f.user} onChange={(v) => set({ user: v })} options={users.map((u) => ({ value: u.id, label: u.name }))} /></Field>
            <Field label="Estado"><Select value={f.status} onChange={(v) => set({ status: v })} options={SHIPMENT_STATES} placeholder="Todos" /></Field>
            <Field label="Tipo de pago"><Select value={f.payment} onChange={(v) => set({ payment: v })} options={PAYMENT_TYPES} placeholder="Todos" /></Field>
            <Field label="Rango de fechas"><Select value={f.range} onChange={(v) => set({ range: v })} options={RANGES} placeholder={null} /></Field>
            {f.range === 'Personalizado' && <>
              <Field label="Desde"><DateInput value={f.from} onChange={(e) => set({ from: e.target.value })} /></Field>
              <Field label="Hasta"><DateInput value={f.to} onChange={(e) => set({ to: e.target.value })} /></Field>
            </>}
            <button className="btn orange report-run" type="submit">Ejecutar Reporte</button>
          </form>
        )}
        <button type="button" className="toggle-bar" onClick={() => setHidden(!hidden)}>
          &lt;&lt; {hidden ? 'Mostrar' : 'Ocultar'} las opciones anteriores &gt;&gt;
        </button>
      </Card>
      {result && (
        <Card title={`${result.type} · ${result.range[0] || '…'} a ${result.range[1] || '…'}`} actions={
          <div className="row gap">
            {result.total !== undefined && <span className="chip">Total: {money(result.total)}</span>}
            <button className="btn ghost sm" onClick={() => { downloadCsv(`${result.type}.csv`, result.columns, result.rows); toast('Reporte descargado') }}>Exportar CSV</button>
            <button className="btn ghost sm" onClick={() => window.print()}>Imprimir</button>
          </div>
        }>
          <DataTable rows={result.rows} columns={result.columns} />
        </Card>
      )}
    </>
  )
}
