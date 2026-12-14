import { Link } from 'react-router-dom'
import { useStore, money, branchName } from '../data/store.js'
import { Icon } from '../components/Layout.jsx'

export default function Dashboard() {
  const s = useStore()
  const me = s.session
  const today = new Date().toDateString()
  const mine = s.shipments.filter((x) => x.originBranchId === me.branchId)
  const todayMine = mine.filter((x) => new Date(x.createdAt).toDateString() === today && x.status !== 'Anulado')
  const inWarehouse = s.shipments.filter((x) => x.destBranchId === me.branchId && x.status === 'Destino')
  const pending = s.shipments.filter((x) => x.originBranchId === me.branchId && x.status === 'Origen' && !x.manifestCode)
  const incoming = s.manifests.filter((m) => m.status === 'En ruta' && m.destCityId === s.branches.find((b) => b.id === me.branchId)?.cityId)

  const kpis = [
    { label: 'Envíos de hoy', value: todayMine.length, sub: money(todayMine.reduce((a, x) => a + x.total, 0)), to: '/inventory' },
    { label: 'Por manifestar', value: pending.length, sub: 'en origen sin manifiesto', to: '/new-manifest' },
    { label: 'Manifiestos por llegar', value: incoming.length, sub: 'en ruta a tu ciudad', to: '/receipt-manifest' },
    { label: 'En depósito', value: inWarehouse.length, sub: 'listos para entregar', to: '/warehouse' }
  ]
  const shortcuts = [
    { to: '/shipments', icon: 'box', label: 'Nuevo envío' },
    { to: '/new-manifest', icon: 'bus', label: 'Nuevo manifiesto' },
    { to: '/receipt-manifest', icon: 'inbox', label: 'Recepcionar' },
    { to: '/warehouse', icon: 'store', label: 'Entregar' },
    { to: '/control-tower', icon: 'tower', label: 'Torre de control' },
    { to: '/reports', icon: 'chart', label: 'Informes' }
  ]

  return (
    <div className="dash">
      <div className="dash-banner">
        <div>
          <h1>Hola, {me.name.split(' ')[0]}</h1>
          <p>Estás trabajando en <strong>{branchName(s, me.branchId)}</strong>. Este es un entorno de práctica: lo que registres aquí no llega al sistema real.</p>
        </div>
      </div>
      <div className="kpis">
        {kpis.map((k) => (
          <Link key={k.label} to={k.to} className="kpi">
            <span className="muted">{k.label}</span>
            <strong>{k.value}</strong>
            <small>{k.sub}</small>
          </Link>
        ))}
      </div>
      <h2 className="section-t">Accesos rápidos</h2>
      <div className="shortcuts">
        {shortcuts.map((x) => (
          <Link key={x.to} to={x.to} className="shortcut"><Icon name={x.icon} size={22} /><span>{x.label}</span></Link>
        ))}
      </div>
    </div>
  )
}
