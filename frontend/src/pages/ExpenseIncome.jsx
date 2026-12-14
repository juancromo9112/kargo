import { useState } from 'react'
import { useStore, setState, getState, money, fmtDate, uid, localYmd } from '../data/store.js'
import { PAYMENT_TYPES } from '../data/seed.js'
import { Card, DataTable, Field, Select, Badge, Tabs, toast } from '../components/ui.jsx'

const blank = () => ({ date: localYmd(), kind: 'Gasto', categoryId: '', paymentType: 'Efectivo', voucher: '', amount: '', paidTo: '', notes: '' })

export default function ExpenseIncome() {
  const s = useStore()
  const me = s.session
  const [show, setShow] = useState(true)
  const [f, setF] = useState(blank)
  const [tab, setTab] = useState('Gastos')
  const cats = s.expenseCategories.filter((c) => c.kind === f.kind && c.status === 'Active')

  const create = (e) => {
    e.preventDefault()
    if (!f.categoryId || !(+f.amount > 0) || !f.paidTo.trim() || !f.notes.trim()) { toast('Completa los campos obligatorios', 'err'); return }
    const st = getState()
    const n = String(st.transactions.length + 1).padStart(7, '0')
    const tx = { id: uid(), number: `R-${n}`, ...f, amount: +f.amount, user: me.name, branchId: me.branchId, status: 'Activo' }
    setState({ transactions: [tx, ...st.transactions] }, { module: 'Gastos e ingresos', action: `${f.kind} registrado`, record: `Transaction(${tx.number})`, after: money(tx.amount) })
    toast(`${f.kind} ${tx.number} registrado`)
    setF(blank())
    setTab(f.kind === 'Gasto' ? 'Gastos' : 'Ingresos')
  }
  const annul = (tx) => {
    if (!confirm(`¿Anular el recibo ${tx.number}?`)) return
    setState((st) => ({ transactions: st.transactions.map((x) => x.id === tx.id ? { ...x, status: 'Anulado' } : x) }),
      { module: 'Gastos e ingresos', action: 'Transacción anulada', record: `Transaction(${tx.number})`, before: 'Activo', after: 'Anulado' })
  }

  const rows = s.transactions.filter((x) => x.branchId === me.branchId && x.kind === (tab === 'Gastos' ? 'Gasto' : 'Ingreso'))
  const catName = (id) => s.expenseCategories.find((c) => c.id === id)?.name || '-'

  return (
    <>
      <h1 className="h-page">Gastos e ingresos</h1>
      <Card title="Transacción" actions={<button className="btn ghost sm" onClick={() => setShow(!show)}>{show ? 'Ocultar' : 'Mostrar'}</button>}>
        {show && (
          <form onSubmit={create}>
            <div className="grid4">
              <Field label="Fecha"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
              <Field label="Transacción" required><Select value={f.kind} onChange={(v) => setF({ ...f, kind: v, categoryId: '' })} options={['Gasto', 'Ingreso']} placeholder={null} /></Field>
              <Field label="Transacción para" required><Select value={f.categoryId} onChange={(v) => setF({ ...f, categoryId: v })} options={cats.map((c) => ({ value: c.id, label: c.name }))} /></Field>
              <Field label="Tipo de pago" required><Select value={f.paymentType} onChange={(v) => setF({ ...f, paymentType: v })} options={PAYMENT_TYPES.filter((p) => p !== 'Por pagar')} placeholder={null} /></Field>
              <Field label="Comprobante"><input value={f.voucher} onChange={(e) => setF({ ...f, voucher: e.target.value })} placeholder="N° de comprobante" /></Field>
              <Field label="Monto" required><input type="number" min="0" step="0.1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
              <Field label={f.kind === 'Gasto' ? 'Pagado a' : 'Recibido de'} required><input value={f.paidTo} onChange={(e) => setF({ ...f, paidTo: e.target.value })} /></Field>
              <Field label="Observaciones" required><input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
            </div>
            {cats.length === 0 && <p className="muted small">No hay conceptos de {f.kind.toLowerCase()} activos. Créalos en Administrar › Lista de gastos/ingresos.</p>}
            <div className="row gap end">
              <button type="button" className="btn ghost" onClick={() => setF(blank())}>Cancelar</button>
              <button type="submit" className="btn red">Crear</button>
            </div>
          </form>
        )}
      </Card>
      <Card>
        <Tabs tabs={['Gastos', 'Ingresos']} value={tab} onChange={setTab} />
        <DataTable rows={rows} columns={[
          { label: 'Número De Recibo', key: 'number' },
          { label: 'Fecha', render: (x) => fmtDate(x.date + 'T12:00:00') },
          { label: 'Transacción Para', render: (x) => catName(x.categoryId) },
          { label: 'Comprobante', render: (x) => x.voucher || '-' },
          { label: 'Tipo De Pago', key: 'paymentType' },
          { label: 'Monto', render: (x) => money(x.amount) },
          { label: 'Pagado A', key: 'paidTo' },
          { label: 'Observaciones', key: 'notes' },
          { label: 'Usuario', key: 'user' },
          { label: 'Estado', render: (x) => <Badge>{x.status}</Badge> },
          { label: 'Acciones', render: (x) => x.status === 'Activo' ? <button className="btn ghost xs danger" onClick={() => annul(x)}>Anular</button> : '-' }
        ]} />
      </Card>
    </>
  )
}
