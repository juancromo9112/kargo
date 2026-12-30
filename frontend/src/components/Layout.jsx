import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useStore, setState, getState, branchName, fmtDateTime, money, logout as endSession } from '../data/store.js'
import { syncKonnect } from '../data/konnect.js'
import { Badge, Modal } from './ui.jsx'
import { CounterGate, needsCounter, closeStaleCounters, counterInUse, openCounterOf, CounterCloseModal } from './OpenCounter.jsx'
import { remote } from '../data/store.js'
import { startGrtWorker } from '../data/grt.js'

// Menú lateral, en el mismo orden que kargo
export const MENU = [
  { label: 'Envíos', to: '/shipments', icon: 'box', priv: 'Show Shipment Tab' },
  { label: 'Inventario', to: '/inventory', icon: 'list', priv: 'Show Inventory Tab' },
  { label: 'Nuevo Manifiesto', to: '/new-manifest', icon: 'bus', priv: 'Show Manifest Tab' },
  { label: 'Recepción de Manifiesto', to: '/receipt-manifest', icon: 'inbox', priv: 'Show Receipt Manifest Tab' },
  { label: 'Depósito', to: '/warehouse', icon: 'store', priv: 'Show Storage Tab' },
  { label: 'Migración', to: '/migration', icon: 'migrate', priv: 'Show Migration Tab' },
  { label: 'Gastos e ingresos', to: '/expense-income', icon: 'cash', priv: 'Allow access to register Expense and Income' },
  { label: 'Torre de control', to: '/control-tower', icon: 'tower', priv: 'Show Control Tower Tab' },
  {
    label: 'Administrar', icon: 'gear', children: [
      { label: 'Usuarios', to: '/users', priv: 'Show User Tab' },
      { label: 'Agencia', to: '/manage/branch', priv: 'Show Branch Tab' },
      { label: 'Destino', to: '/manage/destination', priv: 'Show Destination Tab' },
      { label: 'Conductores', to: '/manage/drivers', priv: 'Show Drivers Tab' },
      { label: 'Vehículos Cargueros', to: '/manage/cargo-vehicles', priv: 'Show Cargo Vehicles Tab' }
    ]
  },
  { label: 'Informes', to: '/reports', icon: 'chart', priv: 'Show Report Tab' },
  // Como en konnect: un solo ítem en el menú izquierdo; sus subsecciones van en la barra lateral derecha
  { label: 'Configuración', to: '/account-configuration', icon: 'sliders', rightLinks: true },
  { label: 'Control de Facturación Electrónica', to: '/electronic-invoicing-control', icon: 'receipt', priv: 'Allow User to access Electronic Invoicing Control' },
  { label: 'kargo app', to: '/kargo-app', icon: 'phone', priv: 'Show kargo app Tab' }
]

// Subsecciones de Configuración (barra lateral derecha)
export const CONFIG_LINKS = [
  { label: 'Account Configuration', to: '/account-configuration', priv: 'Show Account Configuration Tab' },
  { label: 'System Configuration', to: '/manage/system-configuration', priv: 'Can Access System Config' },
  { label: 'Rate Configuration', to: '/rate-configurations', priv: 'Show Rate Tab' },
  { label: 'Counter Configuration', to: '/manage/counter-configuration', priv: 'Activate Counter Module' },
  { label: 'Payment Types', to: '/manage/payment-types', priv: 'Can See Manage Payment Type' },
  { label: 'Terms and Conditions', to: '/manage/terms-and-conditions', priv: 'Can Manage Terms and Conditions' },
  { label: 'Service Types', to: '/manage/service-type', priv: 'Show General Configuration Tab' },
  { label: 'Expense/Income List', to: '/manage/expense-income-list', priv: 'Allow access to manage the Expense/Income List' },
  { label: 'Roles', to: '/roles', priv: 'Show Role Tab' },
  { label: 'Audit Log', to: '/manage/audit-log', priv: 'Can Access Audit History' },
  { label: 'Accounting Report Sync', to: '/manage/accounting-report-sync', priv: 'Can access Accounting Report Sync' },
  { label: 'Series and Correlatives', to: '/series-and-correlatives', priv: 'Show Series Tab' },
  { label: 'Clientes', to: '/manage/customers', priv: 'Show Customers Tab' }
]

const PATHS = {
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  box: 'M3 7l9-4 9 4-9 4-9-4Zm0 0v10l9 4 9-4V7M12 11v10',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  bus: 'M5 16V6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v10M5 16h14M5 16v3m14-3v3M5 10h14M8 13h.01M16 13h.01',
  inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6l2-8Z',
  store: 'M3 9l2-5h14l2 5M3 9v11h18V9M3 9h18M9 20v-6h6v6',
  migrate: 'M4 7h12m0 0-3-3m3 3-3 3M20 17H8m0 0 3-3m-3 3 3 3',
  cash: 'M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  tower: 'M12 3v18M8 21h8M5 8a7 7 0 0 1 14 0M8 9a4 4 0 0 1 8 0',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7-3 2-1-2-4-2 1-2-1V3H9v2L7 6 5 5 3 9l2 1v4l-2 1 2 4 2-1 2 1v2h6v-2l2-1 2 1 2-4-2-1Z',
  hash: 'M5 9h14M5 15h14M10 3 8 21M16 3l-2 18',
  chart: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  sliders: 'M4 6h10m4 0h2M4 12h4m4 0h8M4 18h12m4 0h0M14 4v4M8 10v4M16 16v4',
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm3 17h2',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6'
}
export const Icon = ({ name, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name] || PATHS.box} />
  </svg>
)

function SidebarGroup({ item, privs, onNavigate, rail, onExpand }) {
  const loc = useLocation()
  const active = item.children.some((c) => loc.pathname.startsWith(c.to))
  const [open, setOpen] = useState(active)
  const children = item.children.filter((c) => privs.includes(c.priv))
  if (!children.length) return null
  return (
    <li>
      <button className={`nav-item ${active ? 'parent-on' : ''}`} title={rail ? item.label : undefined} onClick={() => { if (rail) { onExpand(); setOpen(true) } else setOpen(!open) }} aria-expanded={open && !rail}>
        <Icon name={item.icon} /><span>{item.label}</span><span className={`chev ${open ? 'open' : ''}`}>›</span>
      </button>
      {open && (
        <ul className="sub">
          {children.map((c) => (
            <li key={c.to}><NavLink to={c.to} className="sub-item" onClick={onNavigate}>{c.label}</NavLink></li>
          ))}
        </ul>
      )}
    </li>
  )
}

function TrackModal({ query, onClose }) {
  const s = useStore()
  const q = query.trim().toUpperCase()
  const shipment = s.shipments.find((x) => x.code === q || x.docNumber === q)
  const manifest = s.manifests.find((x) => x.code === q)
  return (
    <Modal title={`Resultado: ${q}`} onClose={onClose}>
      {!shipment && !manifest && <p className="muted">No se encontró ninguna encomienda ni manifiesto con ese código.</p>}
      {shipment && (
        <div className="detail-grid">
          <div><small>Estado</small><Badge>{shipment.status}</Badge></div>
          <div><small>Ruta</small>{branchName(s, shipment.originBranchId)} → {branchName(s, shipment.destBranchId)}</div>
          <div><small>Remitente</small>{shipment.sender.name}</div>
          <div><small>Destinatario</small>{shipment.receiver.name}</div>
          <div><small>Pago</small>{shipment.paymentType}{shipment.paid ? '' : ' (pendiente)'}</div>
          <div><small>Total</small>{money(shipment.total)}</div>
          <div><small>Emitido</small>{fmtDateTime(shipment.createdAt)}</div>
          <div><small>Manifiesto</small>{shipment.manifestCode || '-'}</div>
          <div><small>Recepcionado</small>{fmtDateTime(shipment.receivedAt)}</div>
          <div><small>Entregado</small>{fmtDateTime(shipment.deliveredAt)}</div>
        </div>
      )}
      {manifest && (
        <div className="detail-grid">
          <div><small>Estado</small><Badge>{manifest.status}</Badge></div>
          <div><small>Origen</small>{branchName(s, manifest.originBranchId)}</div>
          <div><small>Conductor</small>{manifest.driver1}</div>
          <div><small>Vehículo</small>{manifest.vehicle}</div>
          <div><small>Encomiendas</small>{manifest.shipmentCodes.join(', ')}</div>
        </div>
      )}
    </Modal>
  )
}

export default function Layout() {
  const s = useStore()
  // Al entrar, refresca destinos y servicios de konnect si la última sincronización tiene más de 15 min
  useEffect(() => {
    const k = getState().konnect
    if (k?.enabled && !k.syncing && (!k.syncedAt || Date.now() - new Date(k.syncedAt) > 15 * 60e3)) syncKonnect({ silent: true }).catch(() => {})
  }, [])
  const nav = useNavigate()
  const loc = useLocation()
  // Como en konnect: arranca como franja de íconos (84px); el ☰ la abre a 250px
  const [collapsed, setCollapsed] = useState(true)
  const [menu, setMenu] = useState(false)
  const [search, setSearch] = useState('')
  const [track, setTrack] = useState(null)
  const [history, setHistory] = useState(false)
  const user = s.session
  // Apertura de caja tras el login: sin caja abierta se muestra CounterGate en lugar del home (una vez por carga de la app)
  const ready = !remote || s.remote?.status === 'ready'
  const [counterAsked, setCounterAsked] = useState(false)
  useEffect(() => { if (ready) closeStaleCounters(user.id) }, [ready, user.id])
  useEffect(() => startGrtWorker(), []) // GRT de los manifiestos Carguero, por detrás
  const askCounter = ready && !counterAsked && needsCounter(s)
  const myOpenCounter = openCounterOf(s, user.id)
  const [closing, setClosing] = useState(null) // caja cuyo comprobante de cierre se muestra
  // Con la caja ya abierta no se vuelve a pedir en esta carga: al cerrarla (arriba o en el Resumen) la pantalla no reaparece al instante
  useEffect(() => { if (counterInUse(s, myOpenCounter)) setCounterAsked(true) }, [myOpenCounter])
  const role = s.roles.find((r) => r.id === user.roleId)
  const privs = role?.privileges || []
  // Configuración abre el primer enlace de su barra derecha que el rol puede ver
  const configTo = CONFIG_LINKS.find((c) => privs.includes(c.priv))?.to

  const doSearch = (e) => {
    e.preventDefault()
    if (!search.trim()) return
    setState((st) => ({ searchHistory: [search.trim().toUpperCase(), ...(st.searchHistory || []).filter((x) => x !== search.trim().toUpperCase())].slice(0, 8) }))
    setTrack(search)
  }
  const logout = () => {
    setState({}, { module: 'Autenticación', action: 'El usuario ha cerrado sesión', record: `User(${user.name})` })
    endSession()
    nav('/login')
  }

  if (askCounter) return <CounterGate onDone={() => setCounterAsked(true)} onLogout={logout} />

  return (
    <div className={`app ${collapsed ? 'collapsed' : ''}`}>
      <header className="topbar">
        <div className="top-left">
          <NavLink to="/dashboard" className="logo" aria-label="Inicio kargo">
            <img className="brand-logo" src="https://ts-reports-development.s3.amazonaws.com/uploads/aac1a13b-7bb2-4d26-89f2-ec4271ebc1aa/kupos-logo2.png" alt="kupos" decoding="async" />
          </NavLink>
          <button className="menu-toggle" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Abrir menú' : 'Contraer menú'} aria-expanded={!collapsed}>☰</button>
        </div>
        {/* Buscador independiente en la barra superior, centrado en vertical */}
        <form className="search" onSubmit={doSearch}>
          <span aria-hidden="true">⌕</span>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar encomienda o manifiesto…" />
        </form>
        <div className="top-right">
            <div className="row gap">
              {myOpenCounter && (
                <button type="button" className="btn red sm top-close" title={`Caja abierta: ${myOpenCounter.counterName}`}
                  onClick={() => setClosing(myOpenCounter)}>Cerrar caja</button>
              )}
              <div className="pop-wrap">
                <button className="icon-btn ring" title="Historial de búsquedas" onClick={() => setHistory(!history)}>⟲</button>
                {history && (
                  <div className="pop">
                    <strong>Búsquedas recientes</strong>
                    {(s.searchHistory || []).length === 0 && <p className="muted">Sin búsquedas</p>}
                    {(s.searchHistory || []).map((h) => <button key={h} className="pop-item" onClick={() => { setTrack(h); setHistory(false) }}>{h}</button>)}
                  </div>
                )}
              </div>
              <button className="icon-btn" title="Pantalla completa" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()}>⛶</button>
              <div className="pop-wrap">
                <button className="avatar" onClick={() => setMenu(!menu)} aria-label="Menú de usuario">{user.name.charAt(0)}</button>
                {menu && (
                  <div className="pop right">
                    <strong>{user.name}</strong>
                    <span className="muted">{role?.name} · {branchName(s, user.branchId)}</span>
                    <hr />
                    <button className="pop-item danger" onClick={logout}>Cerrar sesión</button>
                  </div>
                )}
              </div>
            </div>
          </div>
      </header>

      <aside className="sidebar">
        <nav>
          <ul>
            {MENU.map((item) => item.children
              ? <SidebarGroup key={item.label} item={item} privs={privs} rail={collapsed} onExpand={() => setCollapsed(false)} />
              : (item.rightLinks ? configTo : privs.includes(item.priv)) && (
                <li key={item.to}>
                  <NavLink to={item.rightLinks ? configTo : item.to} title={collapsed ? item.label : undefined} className={({ isActive }) => `nav-item ${isActive || (item.rightLinks && CONFIG_LINKS.some((c) => c.to === loc.pathname)) ? 'active' : ''}`}><Icon name={item.icon} /><span>{item.label}</span></NavLink>
                </li>
              ))}
          </ul>
        </nav>
      </aside>

      <main className="content" onClick={() => { setMenu(false); setHistory(false) }}>
        <Outlet />
      </main>
      {track && <TrackModal query={track} onClose={() => setTrack(null)} />}
      {closing && <CounterCloseModal session={closing} onClose={() => setClosing(null)} />}
    </div>
  )
}
