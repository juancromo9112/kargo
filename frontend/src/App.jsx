import { Navigate, Route, Routes } from 'react-router-dom'
import { useStore, loadRemote, remote } from './data/store.js'
import Layout from './components/Layout.jsx'
import { Toaster } from './components/ui.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Shipments from './pages/Shipments.jsx'
import Inventory from './pages/Inventory.jsx'
import NewManifest from './pages/NewManifest.jsx'
import ReceiptManifest from './pages/ReceiptManifest.jsx'
import Warehouse from './pages/Warehouse.jsx'
import Migration from './pages/Migration.jsx'
import ExpenseIncome from './pages/ExpenseIncome.jsx'
import ControlTower from './pages/ControlTower.jsx'
import Reports from './pages/Reports.jsx'
import Series from './pages/Series.jsx'
import Invoicing from './pages/Invoicing.jsx'
import * as Admin from './pages/Admin.jsx'
import * as Config from './pages/Config.jsx'
import * as Fleet from './pages/Fleet.jsx'
import Customers from './pages/Customers.jsx'
import KargoApp from './pages/KargoApp.jsx'

function Private({ children }) {
  const session = useStore((s) => s.session)
  const sync = useStore((s) => s.remote)
  if (!session) return <Navigate to="/login" replace />
  // Con backend: esperar los datos del servidor (en Render gratis puede tardar ~1 min si estaba dormido)
  if (remote && sync?.status !== 'ready') {
    return (
      <main className="server-wait">
        {sync?.status === 'error'
          ? <><p>No se pudo conectar con el servidor de kargo: {sync.error}</p><button className="btn red" onClick={loadRemote}>Reintentar</button></>
          : <><div className="spinner" aria-hidden="true" /><p>Conectando con el servidor de kargo…</p><small className="muted">Si estaba en reposo, puede tardar hasta un minuto.</small></>}
      </main>
    )
  }
  return children
}

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Private><Layout /></Private>}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/shipments" element={<Shipments />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/new-manifest" element={<NewManifest />} />
          <Route path="/receipt-manifest" element={<ReceiptManifest />} />
          <Route path="/warehouse" element={<Warehouse />} />
          <Route path="/migration" element={<Migration />} />
          <Route path="/expense-income" element={<ExpenseIncome />} />
          <Route path="/control-tower" element={<ControlTower />} />
          <Route path="/users" element={<Admin.Users />} />
          <Route path="/manage/branch" element={<Admin.Branches />} />
          <Route path="/manage/destination" element={<Admin.Destinations />} />
          <Route path="/manage/drivers" element={<Fleet.Drivers />} />
          <Route path="/manage/cargo-vehicles" element={<Fleet.CargoVehicles />} />
          <Route path="/reports" element={<Reports />} />
          <Route element={<Config.ConfigShell />}>
            <Route path="/account-configuration" element={<Admin.Accounts />} />
            <Route path="/manage/system-configuration" element={<Admin.SystemConfig />} />
            <Route path="/rate-configurations" element={<Config.Rates />} />
            <Route path="/manage/counter-configuration" element={<Config.Counters />} />
            <Route path="/manage/payment-types" element={<Config.PaymentTypes />} />
            <Route path="/manage/terms-and-conditions" element={<Config.Terms />} />
            <Route path="/roles" element={<Admin.Roles />} />
            <Route path="/manage/audit-log" element={<Admin.AuditLog />} />
            <Route path="/manage/service-type" element={<Admin.ServiceTypes />} />
            <Route path="/manage/expense-income-list" element={<Admin.ExpenseList />} />
            <Route path="/manage/accounting-report-sync" element={<Admin.AccountingSync />} />
            <Route path="/series-and-correlatives" element={<Series />} />
            <Route path="/manage/customers" element={<Customers />} />
          </Route>
          <Route path="/electronic-invoicing-control" element={<Invoicing />} />
          <Route path="/kargo-app" element={<KargoApp />} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      <Toaster />
    </>
  )
}
