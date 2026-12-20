import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore, money, localYmd, branchName, can } from '../data/store.js'
import { PAYMENT_TYPES } from '../data/seed.js'
import { Icon } from '../components/Layout.jsx'
import { Ticket } from './Shipments.jsx'
import { DateInput } from '../components/ui.jsx'

/*
  Tablero (clic en el logo kupos): resumen del día.
  - Izquierda: «Resumen de Caja» del usuario conectado, como el cierre de caja del sistema real.
  - Derecha: encomiendas creadas en el día, agrupadas por agencia de origen.
  kargo no abre ni cierra caja: «Apertura» y «Cierre» son la primera y la última operación del usuario ese día.
*/
const sameDay = (iso, ymd) => !!iso && localYmd(iso) === ymd
const hour = (iso) => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })
const ddmmyyyy = (ymd) => ymd.split('-').reverse().join('/')

function Line({ label, n, amount, strong }) {
  return (
    <div className={`cs-line ${strong ? 'strong' : ''}`}>
      <span>{label}</span>
      <span>{n !== undefined && <small>({n})</small>}{amount !== undefined && money(amount)}</span>
    </div>
  )
}

export default function Dashboard() {
  const s = useStore()
  const me = s.session
  const [day, setDay] = useState(localYmd())
  const [view, setView] = useState(null)
  const seeAll = can(s, 'Can See Other Branch Shipments') || me.roleId === 'r1'

  // ---- Resumen de caja (usuario conectado) ----
  const created = s.shipments.filter((x) => x.createdBy === me.name && sameDay(x.createdAt, day))
  const active = created.filter((x) => x.status !== 'Anulado')
  // Una encomienda «Por pagar» cobrada después ya cambió su tipo de pago: en origen sigue contando como «Por pagar»
  const originType = (x) => (x.collectedAt || x.paymentType === 'Por pagar') ? 'Por pagar' : x.paymentType
  const collected = s.shipments.filter((x) => x.collectedAt && x.deliveredBy === me.name && sameDay(x.collectedAt, day))
  const delivered = s.shipments.filter((x) => x.deliveredBy === me.name && sameDay(x.deliveredAt, day))
  const cancelled = s.shipments.filter((x) => x.status === 'Anulado' && (x.cancelledBy || x.createdBy) === me.name && sameDay(x.cancelledAt || x.createdAt, day))
  const types = [...new Set([...PAYMENT_TYPES, ...active.map(originType), ...collected.map((x) => x.paymentType)])]
  const group = (list, typeOf) => Object.fromEntries(types.map((t) => {
    const l = list.filter((x) => typeOf(x) === t)
    return [t, { n: l.length, amount: l.reduce((a, x) => a + (+x.total || 0), 0) }]
  }))
  const A = group(active, originType)
  const B = group(collected, (x) => x.paymentType)
  const subA = types.filter((t) => t !== 'Por pagar').reduce((a, t) => a + A[t].amount, 0)
  const subB = types.reduce((a, t) => a + B[t].amount, 0)
  const C = Object.fromEntries(types.map((t) => [t, { n: A[t].n + B[t].n, amount: A[t].amount + B[t].amount }]))
  const cancelTotal = cancelled.reduce((a, x) => a + (+x.total || 0), 0)
  const ops = [...created.map((x) => x.createdAt), ...delivered.map((x) => x.deliveredAt), ...cancelled.map((x) => x.cancelledAt)].filter(Boolean).sort()
  const isToday = day === localYmd()

  // ---- Encomiendas del día por agencia ----
  const ofDay = s.shipments.filter((x) => sameDay(x.createdAt, day) && (seeAll || x.originBranchId === me.branchId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const byBranch = Object.entries(ofDay.reduce((g, x) => { (g[x.originBranchId] = g[x.originBranchId] || []).push(x); return g }, {}))
    .map(([id, list]) => {
      const ok = list.filter((x) => x.status !== 'Anulado')
      return { id, name: branchName(s, id), list, n: ok.length, paid: ok.filter((x) => originType(x) !== 'Por pagar').reduce((a, x) => a + x.total, 0), porPagar: ok.filter((x) => originType(x) === 'Por pagar').reduce((a, x) => a + x.total, 0) }
    })
    .sort((a, b) => b.n - a.n)
  const dayTotal = byBranch.reduce((a, b) => ({ n: a.n + b.n, paid: a.paid + b.paid, porPagar: a.porPagar + b.porPagar }), { n: 0, paid: 0, porPagar: 0 })

  // Indicadores rápidos (como antes)
  const inWarehouse = s.shipments.filter((x) => x.destBranchId === me.branchId && x.status === 'Destino')
  const pending = s.shipments.filter((x) => x.originBranchId === me.branchId && x.status === 'Origen' && !x.manifestCode)
  const incoming = s.manifests.filter((m) => m.status === 'En ruta' && m.destCityId === s.branches.find((b) => b.id === me.branchId)?.cityId)
  const mineToday = s.shipments.filter((x) => x.originBranchId === me.branchId && sameDay(x.createdAt, localYmd()) && x.status !== 'Anulado')
  const kpis = [
    { label: 'Envíos de hoy', value: mineToday.length, sub: money(mineToday.reduce((a, x) => a + x.total, 0)), to: '/inventory' },
    { label: 'Por manifestar', value: pending.length, sub: 'en origen sin manifiesto', to: '/new-manifest' },
    { label: 'Manifiestos por llegar', value: incoming.length, sub: 'en ruta a tu ciudad', to: '/receipt-manifest' },
    { label: 'En depósito', value: inWarehouse.length, sub: 'listos para entregar', to: '/warehouse' }
  ]


  return (
    <div className="dash">
      <div className="row between dash-head">
        <h1 className="h-page">Resumen del día</h1>
        <label className="dash-day">Fecha <DateInput clearable={false} value={day} max={localYmd()} onChange={(e) => setDay(e.target.value || localYmd())} /></label>
      </div>
      <div className="kpis">
        {kpis.map((k) => (
          <Link key={k.label} to={k.to} className="kpi"><span className="muted">{k.label}</span><strong>{k.value}</strong><small>{k.sub}</small></Link>
        ))}
      </div>
      <div className="dash-cols">
        <section className="card cs">
          <h3 className="cs-title">Resumen de Caja</h3>
          <div className="cs-dash" />
          <dl className="cs-info">
            <dt>Sucursal:</dt><dd>{branchName(s, me.branchId)}</dd>
            <dt>Usuario:</dt><dd>{me.name}</dd>
            <dt>Fecha:</dt><dd>{ddmmyyyy(day)}</dd>
            <dt>Apertura:</dt><dd>{ops.length ? `${ddmmyyyy(day)} ${hour(ops[0])}` : '-'}</dd>
            <dt>Cierre:</dt><dd>{!ops.length ? '-' : isToday ? 'Caja abierta' : `${ddmmyyyy(day)} ${hour(ops[ops.length - 1])}`}</dd>
          </dl>

          <h4 className="cs-sec">A. Ingresos por envíos creados (Pagados en Origen)</h4>
          <Line label="Envíos Procesados" n={active.length} strong />
          {types.map((t) => <Line key={t} label={t} n={A[t].n} amount={A[t].amount} />)}
          <Line label="Sub Total" amount={subA} strong />

          <h4 className="cs-sec">B. Ingresos por cobros en destino</h4>
          <Line label="Envíos Entregados" n={delivered.length} strong />
          {types.filter((t) => t !== 'Por pagar').map((t) => <Line key={t} label={t} n={B[t].n} amount={B[t].amount} />)}
          <Line label="Sub Total" amount={subB} strong />

          <h4 className="cs-sec">C. Totales consolidados del sistema</h4>
          {types.map((t) => <Line key={t} label={`Total Esperado ${t}`} n={C[t].n} amount={C[t].amount} />)}

          <h4 className="cs-sec">D. Cancelaciones</h4>
          <Line label="Cancelación" n={cancelled.length} amount={cancelTotal} />

          <div className="cs-totals">
            <Line label="Monto total de transacciones" amount={subA + subB} strong />
            <Line label="Total a depositar (efectivo)" amount={C.Efectivo?.amount || 0} strong />
          </div>
        </section>

        <section className="card ag">
          <div className="ag-h">
            <h3>Encomiendas por agencia</h3>
            <span className="muted">{dayTotal.n} envíos · {money(dayTotal.paid)} pagado · {money(dayTotal.porPagar)} por pagar</span>
          </div>
          {byBranch.length === 0 && <p className="empty">No se crearon encomiendas este día.</p>}
          {byBranch.map((b) => (
            <div key={b.id} className="ag-branch">
              <div className="ag-bh">
                <strong>{b.name}</strong>
                <span><b>{b.n}</b> envíos · {money(b.paid)} pagado{b.porPagar ? ` · ${money(b.porPagar)} por pagar` : ''}</span>
              </div>
              <table className="tbl ag-tbl">
                <thead><tr><th>Código</th><th>Hora</th><th>Destino</th><th>Tipo de pago</th><th>Emitido por</th><th className="r">Total</th></tr></thead>
                <tbody>
                  {b.list.map((x) => (
                    <tr key={x.code} className={x.status === 'Anulado' ? 'row-off' : ''}>
                      <td><button className="link" onClick={() => setView(x)}>{x.code}</button></td>
                      <td>{hour(x.createdAt)}</td>
                      <td>{branchName(s, x.destBranchId)}</td>
                      <td>{x.status === 'Anulado' ? 'Anulado' : originType(x)}</td>
                      <td>{x.createdBy || '-'}</td>
                      <td className="r">{money(x.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          {!seeAll && <p className="muted ag-note">Solo ves tu agencia. Para ver todas se necesita el privilegio «Can See Other Branch Shipments».</p>}
        </section>
      </div>

      <h2 className="section-t">Accesos rápidos</h2>
      <div className="shortcuts">
        {[
          { to: '/shipments', icon: 'box', label: 'Nuevo envío' },
          { to: '/new-manifest', icon: 'bus', label: 'Nuevo manifiesto' },
          { to: '/receipt-manifest', icon: 'inbox', label: 'Recepcionar' },
          { to: '/warehouse', icon: 'store', label: 'Entregar' },
          { to: '/control-tower', icon: 'tower', label: 'Torre de control' },
          { to: '/reports', icon: 'chart', label: 'Informes' }
        ].map((x) => (
          <Link key={x.to} to={x.to} className="shortcut"><Icon name={x.icon} size={22} /><span>{x.label}</span></Link>
        ))}
      </div>
      {view && <Ticket shipment={view} onClose={() => setView(null)} />}
    </div>
  )
}
