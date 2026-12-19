import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useStore, setState, branchName, uid } from '../data/store.js'
import { CONFIG_LINKS } from '../components/Layout.jsx'
import { PAYMENT_TYPES } from '../data/seed.js'
import { Card, DataTable, Field, Select, Badge, Modal, PageHeader, Switch, Tabs, toast, EditButton, LangContext } from '../components/ui.jsx'

// Marco de Configuración como en konnect: contenedor blanco a la izquierda y
// barra de enlaces «☞» a la derecha (configuracion-links-sidebar)
// Estado guardado en español (Activo/Inactivo); se muestra en inglés
const statusEn = (st) => ({ Activo: 'Active', Inactivo: 'Inactive' }[st] || st)

export function ConfigShell() {
  const s = useStore()
  const privs = s.roles.find((r) => r.id === s.session?.roleId)?.privileges || []
  return (
    <div className="config-main">
      <div className="config-container">
        {/* Configuración se muestra en inglés: tablas, selects y modales compartidos incluidos */}
        <LangContext.Provider value="en"><Outlet /></LangContext.Provider>
      </div>
      <aside className="config-links-sidebar" aria-label="Configuration sections">
        <nav className="config-links">
          {CONFIG_LINKS.filter((l) => privs.includes(l.priv)).map((l) => (
            <NavLink key={l.to} to={l.to} className="config-link">
              <span className="config-link-ico" aria-hidden="true">☞</span>{l.label}
            </NavLink>
          ))}
        </nav>
      </aside>
    </div>
  )
}

export function Rates() {
  const s = useStore()
  const [minW, setMinW] = useState(s.rates.minWeight)
  const [free, setFree] = useState(s.rates.freePrice)
  const [r, setR] = useState({ originCityId: '', destCityId: '', perKg: '' })
  const cities = s.cities.filter((c) => c.status === 'Active').map((c) => ({ value: c.id, label: c.name }))
  const city = (id) => s.cities.find((c) => c.id === id)?.name
  const upd = (patch, action) => setState((st) => ({ rates: { ...st.rates, ...patch } }), { module: 'Tarifas', action })

  const addRoute = () => {
    if (!r.originCityId || !r.destCityId || !(+r.perKg > 0)) { toast('Fill in origin, destination and price per kg', 'err'); return }
    if (r.originCityId === r.destCityId) { toast('Origin and destination must be different', 'err'); return }
    const others = s.rates.routes.filter((x) => !(x.originCityId === r.originCityId && x.destCityId === r.destCityId))
    upd({ routes: [...others, { id: uid(), ...r, perKg: +r.perKg }] }, `Tarifa de ruta ${city(r.originCityId)} → ${city(r.destCityId)}`)
    toast('Rate saved')
    setR({ originCityId: '', destCityId: '', perKg: '' })
  }

  return (
    <>
      <PageHeader title="Rate Configuration" subtitle="General settings and route rates" />
      <div className="grid2">
        <Card title="Minimum chargeable weight">
          <Field label="Minimum weight (kg)"><input type="number" min="0" step="0.5" value={minW} onChange={(e) => setMinW(e.target.value)} /></Field>
          <div className="row end"><button className="btn red" onClick={() => { upd({ minWeight: +minW }, 'Peso mínimo actualizado'); toast('Saved') }}>Save</button></div>
        </Card>
        <Card title="Free price">
          <Switch checked={free} onChange={setFree} label="Free price" />
          <p className="muted small">When enabled, lets you set a manual price for each item instead of using the automatic calculation.</p>
          <div className="row end"><button className="btn red" onClick={() => { upd({ freePrice: free }, `Precio libre ${free ? 'activado' : 'desactivado'}`); toast('Saved') }}>Save</button></div>
        </Card>
      </div>
      <Card title="Add new route rate">
        <div className="filters">
          <Field label="Origin"><Select value={r.originCityId} onChange={(v) => setR({ ...r, originCityId: v })} options={cities} placeholder="Select Origin" /></Field>
          <Field label="Destination"><Select value={r.destCityId} onChange={(v) => setR({ ...r, destCityId: v })} options={cities} placeholder="Select Destination" /></Field>
          <Field label="Price per kg"><input type="number" min="0" step="0.1" value={r.perKg} onChange={(e) => setR({ ...r, perKg: e.target.value })} /></Field>
          <button className="btn red" onClick={addRoute}>Save</button>
        </div>
      </Card>
      <Card title="Configured routes">
        <DataTable rows={s.rates.routes} columns={[
          { label: 'Origin', render: (x) => city(x.originCityId) }, { label: 'Destination', render: (x) => city(x.destCityId) },
          { label: 'Price Per Kg', render: (x) => `S/ ${x.perKg.toFixed(2)}` },
          { label: 'Actions', render: (x) => <button className="btn ghost xs danger" onClick={() => upd({ routes: s.rates.routes.filter((y) => y.id !== x.id) }, 'Tarifa de ruta eliminada')}>Delete</button> }
        ]} />
      </Card>
    </>
  )
}

export function Counters() {
  const s = useStore()
  const [tab, setTab] = useState('Counters')
  const [edit, setEdit] = useState(null)
  const posList = [...new Set(s.counters.map((c) => c.pos))]
  const save = () => {
    if (!edit.name.trim() || !edit.branchId || !edit.userId || !edit.pos.trim()) { toast('Fill in all fields', 'err'); return }
    const isNew = !edit.id
    const row = { ...edit, id: edit.id || uid() }
    setState((st) => ({ counters: isNew ? [...st.counters, row] : st.counters.map((c) => c.id === row.id ? row : c) }),
      { module: 'Ventanillas', action: isNew ? 'Ventanilla creada' : 'Ventanilla actualizada', record: `Counter(${row.name})` })
    toast('Counter saved')
    setEdit(null)
  }
  return (
    <>
      <PageHeader title="Counter Configuration" subtitle="Create and manage counters and points of sale." />
      <Tabs tabs={['Counters', 'Point of Sale (POS)']} value={tab} onChange={setTab} />
      {tab === 'Counters' ? (
        <Card title="Counters" actions={<button className="btn red sm" onClick={() => setEdit({ name: '', branchId: '', userId: '', pos: '', status: 'Activo' })}>+ Create Counter</button>}>
          <DataTable rows={s.counters} columns={[
            { label: 'Name', key: 'name' }, { label: 'Branch', render: (c) => branchName(s, c.branchId) },
            { label: 'User', render: (c) => s.users.find((u) => u.id === c.userId)?.name }, { label: 'Point Of Sale (POS)', key: 'pos' },
            { label: 'Status', render: (c) => <Badge>{statusEn(c.status)}</Badge> },
            { label: '', render: (c) => <EditButton title="Edit" onClick={() => setEdit(c)} /> }
          ]} />
        </Card>
      ) : (
        <Card title="Point of Sale (POS)">
          <DataTable rows={posList.map((p) => ({ id: p, pos: p, n: s.counters.filter((c) => c.pos === p).length, branch: branchName(s, s.counters.find((c) => c.pos === p).branchId) }))} columns={[
            { label: 'POS', key: 'pos' }, { label: 'Branch', key: 'branch' }, { label: 'Counters', key: 'n' }
          ]} />
        </Card>
      )}
      {edit && (
        <Modal title={edit.id ? 'Edit counter' : 'Create counter'} onClose={() => setEdit(null)} footer={<>
          <button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button>
          <button className="btn red" onClick={save}>Save</button>
        </>}>
          <div className="grid2">
            <Field label="Name" required><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="User Counter" /></Field>
            <Field label="Branch" required><Select value={edit.branchId} onChange={(v) => setEdit({ ...edit, branchId: v, userId: '' })} options={s.branches.map((b) => ({ value: b.id, label: b.name }))} /></Field>
            <Field label="User" required><Select value={edit.userId} onChange={(v) => setEdit({ ...edit, userId: v })} options={s.users.filter((u) => !edit.branchId || u.branchId === edit.branchId).map((u) => ({ value: u.id, label: u.name }))} /></Field>
            <Field label="Point of sale (POS)" required><input list="pos-list" value={edit.pos} onChange={(e) => setEdit({ ...edit, pos: e.target.value })} /><datalist id="pos-list">{posList.map((p) => <option key={p} value={p} />)}</datalist></Field>
            <Field label="Status"><Switch checked={edit.status === 'Activo'} onChange={(v) => setEdit({ ...edit, status: v ? 'Activo' : 'Inactivo' })} label={statusEn(edit.status)} /></Field>
          </div>
        </Modal>
      )}
    </>
  )
}

export function PaymentTypes() {
  const s = useStore()
  const [map, setMap] = useState(s.paymentByRole)
  const toggle = (roleId, p, on) => setMap({ ...map, [roleId]: on ? [...(map[roleId] || []), p] : (map[roleId] || []).filter((x) => x !== p) })
  const applyAll = () => {
    const first = map[s.roles[0].id] || []
    setMap(Object.fromEntries(s.roles.map((r) => [r.id, [...first]])))
    toast(`Payment types of «${s.roles[0].name}» copied to all roles`)
  }
  const save = () => { setState({ paymentByRole: map }, { module: 'Tipos de pago', action: 'Tipos de pago por rol actualizados' }); toast('Payment types saved') }
  return (
    <>
      <PageHeader title="Payment Types" subtitle="Enable the payment types available to each role">
        <button className="btn ghost" onClick={applyAll}>Apply to all</button>
        <button className="btn red" onClick={save}>Save</button>
      </PageHeader>
      <Card title="Manage payment types">
        <div className="pay-grid">
          {s.roles.map((r) => (
            <div key={r.id} className="pay-role">
              <strong>{r.name}</strong>
              <label className="check"><input type="checkbox" checked={(map[r.id] || []).length === PAYMENT_TYPES.length} onChange={(e) => setMap({ ...map, [r.id]: e.target.checked ? [...PAYMENT_TYPES] : [] })} /> Select all</label>
              {PAYMENT_TYPES.map((p) => (
                <label key={p} className="check"><input type="checkbox" checked={(map[r.id] || []).includes(p)} onChange={(e) => toggle(r.id, p, e.target.checked)} /> {p}</label>
              ))}
            </div>
          ))}
        </div>
      </Card>
    </>
  )
}

export function Terms() {
  const s = useStore()
  const [text, setText] = useState(s.terms.text)
  const [qr, setQr] = useState(s.terms.qr)
  return (
    <>
      <PageHeader title="Terms and Conditions" subtitle="Terms and conditions printed on the shipment receipt" />
      <Card title="Terms and Conditions">
        <textarea rows="8" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row between">
          <Switch checked={qr} onChange={setQr} label="Enable Terms and Conditions QR" />
          <button className="btn red" onClick={() => { setState({ terms: { text, qr } }, { module: 'Términos y Condiciones', action: 'Términos actualizados' }); toast('Terms updated') }}>Update</button>
        </div>
      </Card>
    </>
  )
}
