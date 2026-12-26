import { useState } from 'react'
import { useStore, setState, getState, money, fmtDate, uid, localYmd } from '../data/store.js'
import { PAYMENT_TYPES } from '../data/seed.js'
import { Card, DataTable, Field, Select, Badge, toast, DateInput } from '../components/ui.jsx'

const blank = () => ({ date: localYmd(), kind: 'Gasto', categoryId: '', paymentType: 'Efectivo', voucher: '', amount: '', paidTo: '', notes: '' })

export default function ExpenseIncome() {
  const s = useStore()
  const me = s.session
  const [f, setF] = useState(blank)
  const [day, setDay] = useState(localYmd())      // fecha elegida arriba, aún sin aplicar
  const [shownDay, setShownDay] = useState(localYmd()) // fecha cuyas transacciones se listan
  const [q, setQ] = useState('')
  const cats = s.expenseCategories.filter((c) => c.kind === f.kind && c.status === 'Active')
  const complete = f.categoryId && +f.amount > 0 && f.paidTo.trim() && f.notes.trim()

  const create = (e) => {
    e.preventDefault()
    if (!complete) { toast('Completa los campos obligatorios', 'err'); return }
    const st = getState()
    const n = String(st.transactions.length + 1).padStart(7, '0')
    const tx = { id: uid(), number: `R-${n}`, ...f, amount: +f.amount, user: me.name, branchId: me.branchId, status: 'Activo', createdAt: new Date().toISOString() }
    setState({ transactions: [tx, ...st.transactions] }, { module: 'Gastos e ingresos', action: `${f.kind} registrado`, record: `Transaction(${tx.number})`, after: money(tx.amount) })
    toast(`${f.kind} ${tx.number} registrado`)
    setF(blank())
    setDay(f.date); setShownDay(f.date) // mostrar el día de la transacción recién creada
  }
  const annul = (tx) => {
    if (!confirm(`¿Anular el recibo ${tx.number}?`)) return
    setState((st) => ({ transactions: st.transactions.map((x) => x.id === tx.id ? { ...x, status: 'Anulado' } : x) }),
      { module: 'Gastos e ingresos', action: 'Transacción anulada', record: `Transaction(${tx.number})`, before: 'Activo', after: 'Anulado' })
  }

  const catName = (id) => s.expenseCategories.find((c) => c.id === id)?.name || '-'
  const needle = q.trim().toLowerCase()
  const rowsOf = (kind) => s.transactions.filter((x) => x.branchId === me.branchId && x.kind === kind &&
    (!shownDay || x.date === shownDay) &&
    (!needle || [x.number, catName(x.categoryId), x.voucher, x.paymentType, x.paidTo, x.notes, x.user].some((v) => String(v || '').toLowerCase().includes(needle))))
  const columns = (kind) => [
    { label: 'Número De Recibo', key: 'number' },
    { label: 'Fecha', render: (x) => fmtDate(x.date + 'T12:00:00') },
    { label: 'Transacción Para', render: (x) => catName(x.categoryId) },
    { label: 'Comprobante', render: (x) => x.voucher || '-' },
    { label: 'Tipo De Pago', key: 'paymentType' },
    { label: 'Monto', render: (x) => money(x.amount) },
    { label: kind === 'Gasto' ? 'Pagado A' : 'Recibido De', key: 'paidTo' },
    { label: 'Observaciones', key: 'notes' },
    { label: 'Usuario', key: 'user' },
    { label: 'Estado', render: (x) => <Badge>{x.status}</Badge> },
    { label: 'Acciones', render: (x) => x.status === 'Activo' ? <button className="btn ghost xs danger" onClick={() => annul(x)}>Anular</button> : '-' }
  ]

  return (
    <>
      <div className="ei-head">
        <h1 className="h-page">Gastos e ingresos</h1>
        {/* Día cuyas transacciones se listan, a la derecha del título */}
        <div className="ei-day">
          <span>Transacción</span>
          <DateInput clearable={false} value={day} onChange={(e) => setDay(e.target.value)} />
          <button type="button" className="btn orange" onClick={() => setShownDay(day)}>Mostrar</button>
        </div>
      </div>
      <Card className="ei-card">
        <form onSubmit={create} className="form-h ei-form">
          <Field label="Fecha"><DateInput clearable={false} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Transacción" required><Select value={f.kind} onChange={(v) => setF({ ...f, kind: v, categoryId: '' })} options={['Gasto', 'Ingreso']} placeholder={null} /></Field>
          <Field label="Transacción para" required><Select value={f.categoryId} onChange={(v) => setF({ ...f, categoryId: v })} options={cats.map((c) => ({ value: c.id, label: c.name }))} placeholder="" /></Field>
          <Field label="Tipo de pago" required><Select value={f.paymentType} onChange={(v) => setF({ ...f, paymentType: v })} options={PAYMENT_TYPES.filter((p) => p !== 'Por pagar')} placeholder={null} /></Field>
          <Field label="Comprobante"><input value={f.voucher} onChange={(e) => setF({ ...f, voucher: e.target.value })} /></Field>
          <Field label="Monto" required><input type="number" min="0" step="0.1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label={f.kind === 'Gasto' ? 'Pagado a' : 'Recibido de'} required><input value={f.paidTo} onChange={(e) => setF({ ...f, paidTo: e.target.value })} /></Field>
          <Field label="Observaciones" required><textarea rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
          {cats.length === 0 && <p className="muted small ei-offset">No hay conceptos de {f.kind.toLowerCase()} activos. Créalos en Administrar › Lista de gastos/ingresos.</p>}
          <div className="row gap ei-offset">
            <button type="submit" className="btn orange" disabled={!complete}>Crear</button>
            <button type="button" className="btn red" onClick={() => setF(blank())}>Cancelar</button>
          </div>
        </form>
        <div className="ei-list-bar">
          <div className="ei-search">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" aria-label="Buscar transacciones" />
            <span aria-hidden="true" className="ei-search-ico">⌕</span>
            <button type="button" className="ei-clear" onClick={() => setQ('')} aria-label="Limpiar búsqueda">✕</button>
          </div>
        </div>
        {[['Gasto', 'Gastos'], ['Ingreso', 'Ingresos']].map(([kind, title]) => (
          <section key={kind} className="ei-section">
            <h3 className="ei-section-h">{title}</h3>
            <div className="ei-table"><DataTable rows={rowsOf(kind)} columns={columns(kind)} /></div>
          </section>
        ))}
      </Card>
    </>
  )
}
