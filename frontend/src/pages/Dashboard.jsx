import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useStore, money, localYmd, branchName, can } from '../data/store.js'
import { PAYMENT_TYPES } from '../data/seed.js'
import { Icon, MENU } from '../components/Layout.jsx'
import { DateInput } from '../components/ui.jsx'
import { ShipmentsChart } from '../components/ShipmentsChart.jsx'
import { OpenCounterModal, CounterCloseModal, myCounters } from '../components/OpenCounter.jsx'

/*
  Tablero (clic en el logo kupos): resumen del día.
  - Izquierda: «Resumen de Caja» del usuario conectado, como el cierre de caja del sistema real.
  - Derecha: encomiendas creadas en el día, agrupadas por agencia de origen.
  Hoy, el resumen cuenta todo lo de su caja desde la apertura, aunque la haya abierto otro día; en una fecha pasada, solo lo de ese día.
  Sin caja ese día, «Apertura» y «Cierre» son la primera y la última operación del usuario.
*/
const sameDay = (iso, ymd) => !!iso && localYmd(iso) === ymd
const hour = (iso) => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })
const ddmmyyyy = (ymd) => ymd.split('-').reverse().join('/')
const stamp = (iso) => `${ddmmyyyy(localYmd(iso))} ${hour(iso)}`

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
  const [opening, setOpening] = useState(false)
  const [closing, setClosing] = useState(null)
  const seeAll = can(s, 'Can See Other Branch Shipments') || me.roleId === 'r1'
  // Quien solo tiene la sección kargo app (p. ej. rol Kargo Officer) entra directo a ella
  const menuAccess = MENU.flatMap((m) => m.children ? m.children.map((c) => c.priv) : [m.priv]).filter((p) => p && can(s, p))
  const onlyKargoApp = menuAccess.length === 1 && menuAccess[0] === 'Show kargo app Tab'

  // ---- Resumen de caja (usuario conectado) ----
  // Caja del día: la última del usuario que estuvo abierta en esa fecha
  const isToday = day === localYmd()
  const counter = (s.counterSessions || []).filter((c) => c.userId === me.id && localYmd(c.openedAt) <= day && (!c.closedAt || localYmd(c.closedAt) >= day))
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt)).pop()
  const until = counter?.closedAt
  const counts = (iso) => !!iso && ((isToday && counter) || sameDay(iso, day)) && (!counter || (iso >= counter.openedAt && (!until || iso <= until)))
  const created = s.shipments.filter((x) => x.createdBy === me.name && counts(x.createdAt))
  const active = created.filter((x) => x.status !== 'Anulado')
  // Una encomienda «Por pagar» cobrada después ya cambió su tipo de pago: en origen sigue contando como «Por pagar»
  const originType = (x) => (x.collectedAt || x.paymentType === 'Por pagar') ? 'Por pagar' : x.paymentType
  const collected = s.shipments.filter((x) => x.collectedAt && x.deliveredBy === me.name && counts(x.collectedAt))
  const delivered = s.shipments.filter((x) => x.deliveredBy === me.name && counts(x.deliveredAt))
  const cancelled = s.shipments.filter((x) => x.status === 'Anulado' && (x.cancelledBy || x.createdBy) === me.name && counts(x.cancelledAt || x.createdAt))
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

  // ---- Encomiendas del día por agencia ----
  const ofDay = s.shipments.filter((x) => sameDay(x.createdAt, day) && (seeAll || x.originBranchId === me.branchId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  // Una columna por método de pago (con el que se registró en origen); juntas suman el monto total
  const dayTypes = [...new Set([...PAYMENT_TYPES, ...ofDay.filter((x) => x.status !== 'Anulado').map(originType)])]
  const byBranch = Object.entries(ofDay.reduce((g, x) => { (g[x.originBranchId] = g[x.originBranchId] || []).push(x); return g }, {}))
    .map(([id, list]) => {
      const ok = list.filter((x) => x.status !== 'Anulado')
      return { id, name: branchName(s, id), n: ok.length, amount: ok.reduce((a, x) => a + (+x.total || 0), 0), byType: Object.fromEntries(dayTypes.map((p) => [p, ok.filter((x) => originType(x) === p).reduce((a, x) => a + (+x.total || 0), 0)])) }
    })
    .filter((b) => b.n > 0)
    .sort((a, b) => b.n - a.n)
  const sumDay = (of) => byBranch.reduce((a, b) => a + of(b), 0)

  // Indicadores rápidos (como antes)
  const inWarehouse = s.shipments.filter((x) => x.destBranchId === me.branchId && x.status === 'Destino')
  const pending = s.shipments.filter((x) => x.originBranchId === me.branchId && x.status === 'Origen' && !x.manifestCode)
  // Manifiestos en ruta que traen encomiendas hacia mi agencia (lo que veré en Recepción)
  const toMe = new Set(s.shipments.filter((x) => x.destBranchId === me.branchId).map((x) => x.code))
  const incoming = s.manifests.filter((m) => m.status === 'En ruta' && m.shipmentCodes.some((c) => toMe.has(c)))
  const mineToday = s.shipments.filter((x) => x.originBranchId === me.branchId && sameDay(x.createdAt, localYmd()) && x.status !== 'Anulado')
  const kpis = [
    { label: 'Envíos de hoy', value: mineToday.length, sub: money(mineToday.reduce((a, x) => a + x.total, 0)), to: '/inventory', icon: 'box', tone: 'red' },
    { label: 'Por manifestar', value: pending.length, sub: 'en origen sin manifiesto', to: '/new-manifest', icon: 'bus', tone: 'amber' },
    { label: 'Manifiestos por llegar', value: incoming.length, sub: 'con encomiendas para tu agencia', to: '/receipt-manifest', icon: 'inbox', tone: 'blue' },
    { label: 'En depósito', value: inWarehouse.length, sub: 'listos para entregar', to: '/warehouse', icon: 'store', tone: 'green' }
  ]


  if (onlyKargoApp) return <Navigate to="/kargo-app" replace />

  return (
    <div className="dash">
      <div className="row between dash-head">
        <h1 className="h-page">Resumen del día</h1>
        <label className="dash-day">Fecha <DateInput clearable={false} value={day} max={localYmd()} onChange={(e) => setDay(e.target.value || localYmd())} /></label>
      </div>
      <div className="dash-kpis">
      <div className="kpis">
        {kpis.map((k) => (
          <Link key={k.label} to={k.to} className={`kpi t-${k.tone}`}>
            <span className="kpi-l">{k.label}</span>
            <strong>{k.value}</strong>
            <small>{k.sub}</small>
            <span className="kpi-ico" aria-hidden="true"><Icon name={k.icon} size={20} /></span>
          </Link>
        ))}
      </div>
      <ShipmentsChart shipments={seeAll ? s.shipments : s.shipments.filter((x) => x.originBranchId === me.branchId)} until={day} />
      </div>
      <div className="dash-top">
      <section className="card qk">
        <div className="ag-h"><h3>Accesos rápidos</h3></div>
        <div className="shortcuts qk-grid">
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
      </section>
      <section className="card cs cs-wide">
        <div className="cs-head">
          <h3 className="cs-title">Resumen de Caja</h3>
          {isToday && counter && !counter.closedAt && (
            <button type="button" className="btn red sm" onClick={() => setClosing(counter)}>Cerrar caja</button>
          )}
          {isToday && (!counter || counter.closedAt) && myCounters(s, me.id).length > 0 && (
            <button type="button" className="btn orange sm" onClick={() => setOpening(true)}>Abrir caja</button>
          )}
        </div>
        <div className="cs-dash" />
        <div className="cs-cols">
          <div className="cs-col">
            <h4 className="cs-sec">Caja</h4>
            <dl className="cs-info">
              {counter && <><dt>Caja:</dt><dd>{counter.counterName}</dd></>}
              <dt>Sucursal:</dt><dd>{branchName(s, counter?.branchId || me.branchId)}</dd>
              <dt>Usuario:</dt><dd>{me.name}</dd>
              <dt>Fecha:</dt><dd>{ddmmyyyy(day)}</dd>
              {counter ? <>
                <dt>Apertura:</dt><dd>{stamp(counter.openedAt)}</dd>
                <dt>Cierre:</dt><dd>{until ? stamp(until) : 'Caja abierta'}</dd>
              </> : <>
                <dt>Apertura:</dt><dd>{ops.length ? `${ddmmyyyy(day)} ${hour(ops[0])}` : '-'}</dd>
                <dt>Cierre:</dt><dd>{!ops.length ? '-' : isToday ? 'Caja abierta' : `${ddmmyyyy(day)} ${hour(ops[ops.length - 1])}`}</dd>
              </>}
            </dl>
          </div>
          <div className="cs-col">
            <h4 className="cs-sec">A. Ingresos por envíos creados (Pagados en Origen)</h4>
            <Line label="Envíos Procesados" n={active.length} strong />
            {types.map((t) => <Line key={t} label={t} n={A[t].n} amount={A[t].amount} />)}
            <Line label="Sub Total" amount={subA} strong />
          </div>
          <div className="cs-col">
            <h4 className="cs-sec">B. Ingresos por cobros en destino</h4>
            <Line label="Envíos Entregados" n={delivered.length} strong />
            {types.filter((t) => t !== 'Por pagar').map((t) => <Line key={t} label={t} n={B[t].n} amount={B[t].amount} />)}
            <Line label="Sub Total" amount={subB} strong />
          </div>
          <div className="cs-col">
            <h4 className="cs-sec">C. Totales consolidados del sistema (Total Esperado)</h4>
            {types.map((t) => <Line key={t} label={t} n={C[t].n} amount={C[t].amount} />)}
          </div>
          <div className="cs-col">
            <h4 className="cs-sec">D. Cancelaciones</h4>
            <Line label="Cancelación" n={cancelled.length} amount={cancelTotal} />
            <div className="cs-totals">
              <Line label="Monto total de transacciones" amount={subA + subB} strong />
              <Line label="Total a depositar (efectivo)" amount={C.Efectivo?.amount || 0} strong />
            </div>
          </div>
        </div>
      </section>
      </div>
      {opening && <OpenCounterModal onClose={() => setOpening(false)} />}
      {closing && <CounterCloseModal session={closing} onClose={() => setClosing(null)} />}
      <div className="dash-cols one">
        <section className="card ag">
          <div className="ag-h">
            <h3>Encomiendas por agencia</h3>
            <span className="muted">{ddmmyyyy(day)}</span>
          </div>
          {byBranch.length === 0 ? <p className="empty">No se crearon encomiendas este día.</p> : (
            <div className="table-wrap">
            <table className="tbl ag-tbl">
              <thead><tr><th>Agencia</th><th className="r">Encomiendas</th>{dayTypes.map((p) => <th key={p} className="r">{p}</th>)}<th className="r">Monto total</th></tr></thead>
              <tbody>{byBranch.map((b) => (
                <tr key={b.id}><td><b>{b.name}</b></td><td className="r">{b.n}</td>{dayTypes.map((p) => <td key={p} className="r">{money(b.byType[p])}</td>)}<td className="r"><b>{money(b.amount)}</b></td></tr>
              ))}</tbody>
              <tfoot><tr><td>Total</td><td className="r">{sumDay((b) => b.n)}</td>{dayTypes.map((p) => <td key={p} className="r">{money(sumDay((b) => b.byType[p]))}</td>)}<td className="r">{money(sumDay((b) => b.amount))}</td></tr></tfoot>
            </table>
            </div>
          )}
          {!seeAll && <p className="muted ag-note">Solo ves tu agencia. Para ver todas se necesita el privilegio «Can See Other Branch Shipments».</p>}
        </section>
      </div>
    </div>
  )
}
