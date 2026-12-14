import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useStore, setState, branchName, uid } from '../data/store.js'
import { CONFIG_LINKS } from '../components/Layout.jsx'
import { PAYMENT_TYPES } from '../data/seed.js'
import { Card, DataTable, Field, Select, Badge, Modal, PageHeader, Switch, Tabs, toast, EditButton } from '../components/ui.jsx'

// Marco de Configuración como en konnect: contenedor blanco a la izquierda y
// barra de enlaces «☞» a la derecha (configuracion-links-sidebar)
export function ConfigShell() {
  const s = useStore()
  const privs = s.roles.find((r) => r.id === s.session?.roleId)?.privileges || []
  return (
    <div className="config-main">
      <div className="config-container">
        <Outlet />
      </div>
      <aside className="config-links-sidebar" aria-label="Secciones de Configuración">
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
    if (!r.originCityId || !r.destCityId || !(+r.perKg > 0)) { toast('Completa origen, destino y precio por kg', 'err'); return }
    if (r.originCityId === r.destCityId) { toast('Origen y destino deben ser distintos', 'err'); return }
    const others = s.rates.routes.filter((x) => !(x.originCityId === r.originCityId && x.destCityId === r.destCityId))
    upd({ routes: [...others, { id: uid(), ...r, perKg: +r.perKg }] }, `Tarifa de ruta ${city(r.originCityId)} → ${city(r.destCityId)}`)
    toast('Tarifa guardada')
    setR({ originCityId: '', destCityId: '', perKg: '' })
  }

  return (
    <>
      <PageHeader title="Configuración de tarifas" subtitle="Configuración general y tarifas de ruta" />
      <div className="grid2">
        <Card title="Peso mínimo cobrable">
          <Field label="Peso mínimo (kg)"><input type="number" min="0" step="0.5" value={minW} onChange={(e) => setMinW(e.target.value)} /></Field>
          <div className="row end"><button className="btn red" onClick={() => { upd({ minWeight: +minW }, 'Peso mínimo actualizado'); toast('Guardado') }}>Guardar</button></div>
        </Card>
        <Card title="Precio libre">
          <Switch checked={free} onChange={setFree} label="Precio libre" />
          <p className="muted small">Cuando está habilitado, le permite establecer precios manuales para cada artículo sin utilizar la lógica de cálculo automático.</p>
          <div className="row end"><button className="btn red" onClick={() => { upd({ freePrice: free }, `Precio libre ${free ? 'activado' : 'desactivado'}`); toast('Guardado') }}>Guardar</button></div>
        </Card>
      </div>
      <Card title="Agregar nueva tarifa de ruta">
        <div className="filters">
          <Field label="Origen"><Select value={r.originCityId} onChange={(v) => setR({ ...r, originCityId: v })} options={cities} placeholder="Select Origin" /></Field>
          <Field label="Destino"><Select value={r.destCityId} onChange={(v) => setR({ ...r, destCityId: v })} options={cities} placeholder="Select Destination" /></Field>
          <Field label="Precio por Kg"><input type="number" min="0" step="0.1" value={r.perKg} onChange={(e) => setR({ ...r, perKg: e.target.value })} /></Field>
          <button className="btn red" onClick={addRoute}>Guardar</button>
        </div>
      </Card>
      <Card title="Rutas configuradas">
        <DataTable rows={s.rates.routes} columns={[
          { label: 'Origen', render: (x) => city(x.originCityId) }, { label: 'Destino', render: (x) => city(x.destCityId) },
          { label: 'Precio Por Kg', render: (x) => `S/ ${x.perKg.toFixed(2)}` },
          { label: 'Acciones', render: (x) => <button className="btn ghost xs danger" onClick={() => upd({ routes: s.rates.routes.filter((y) => y.id !== x.id) }, 'Tarifa de ruta eliminada')}>Eliminar</button> }
        ]} />
      </Card>
    </>
  )
}

export function Counters() {
  const s = useStore()
  const [tab, setTab] = useState('Ventanillas')
  const [edit, setEdit] = useState(null)
  const posList = [...new Set(s.counters.map((c) => c.pos))]
  const save = () => {
    if (!edit.name.trim() || !edit.branchId || !edit.userId || !edit.pos.trim()) { toast('Completa todos los campos', 'err'); return }
    const isNew = !edit.id
    const row = { ...edit, id: edit.id || uid() }
    setState((st) => ({ counters: isNew ? [...st.counters, row] : st.counters.map((c) => c.id === row.id ? row : c) }),
      { module: 'Ventanillas', action: isNew ? 'Ventanilla creada' : 'Ventanilla actualizada', record: `Counter(${row.name})` })
    toast('Ventanilla guardada')
    setEdit(null)
  }
  return (
    <>
      <PageHeader title="Configuración de Ventanillas" subtitle="Crea y gestiona las ventanillas y puntos de venta." />
      <Tabs tabs={['Ventanillas', 'Punto de Venta (POS)']} value={tab} onChange={setTab} />
      {tab === 'Ventanillas' ? (
        <Card title="Ventanillas" actions={<button className="btn red sm" onClick={() => setEdit({ name: '', branchId: '', userId: '', pos: '', status: 'Activo' })}>+ Crear Ventanilla</button>}>
          <DataTable rows={s.counters} columns={[
            { label: 'Nombre', key: 'name' }, { label: 'Agencia', render: (c) => branchName(s, c.branchId) },
            { label: 'Usuario', render: (c) => s.users.find((u) => u.id === c.userId)?.name }, { label: 'Punto De Venta (POS)', key: 'pos' },
            { label: 'Estado', render: (c) => <Badge>{c.status}</Badge> },
            { label: '', render: (c) => <EditButton onClick={() => setEdit(c)} /> }
          ]} />
        </Card>
      ) : (
        <Card title="Punto de Venta (POS)">
          <DataTable rows={posList.map((p) => ({ id: p, pos: p, n: s.counters.filter((c) => c.pos === p).length, branch: branchName(s, s.counters.find((c) => c.pos === p).branchId) }))} columns={[
            { label: 'POS', key: 'pos' }, { label: 'Agencia', key: 'branch' }, { label: 'Ventanillas', key: 'n' }
          ]} />
        </Card>
      )}
      {edit && (
        <Modal title={edit.id ? 'Editar ventanilla' : 'Crear ventanilla'} onClose={() => setEdit(null)} footer={<>
          <button className="btn ghost" onClick={() => setEdit(null)}>Cancelar</button>
          <button className="btn red" onClick={save}>Guardar</button>
        </>}>
          <div className="grid2">
            <Field label="Nombre" required><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Caja Usuario" /></Field>
            <Field label="Agencia" required><Select value={edit.branchId} onChange={(v) => setEdit({ ...edit, branchId: v, userId: '' })} options={s.branches.map((b) => ({ value: b.id, label: b.name }))} /></Field>
            <Field label="Usuario" required><Select value={edit.userId} onChange={(v) => setEdit({ ...edit, userId: v })} options={s.users.filter((u) => !edit.branchId || u.branchId === edit.branchId).map((u) => ({ value: u.id, label: u.name }))} /></Field>
            <Field label="Punto de venta (POS)" required><input list="pos-list" value={edit.pos} onChange={(e) => setEdit({ ...edit, pos: e.target.value })} /><datalist id="pos-list">{posList.map((p) => <option key={p} value={p} />)}</datalist></Field>
            <Field label="Estado"><Switch checked={edit.status === 'Activo'} onChange={(v) => setEdit({ ...edit, status: v ? 'Activo' : 'Inactivo' })} label={edit.status} /></Field>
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
    toast(`Se copiaron los tipos de pago de «${s.roles[0].name}» a todos los roles`)
  }
  const save = () => { setState({ paymentByRole: map }, { module: 'Tipos de pago', action: 'Tipos de pago por rol actualizados' }); toast('Tipos de pago guardados') }
  return (
    <>
      <PageHeader title="Configuración" subtitle="Habilite los tipos de pago disponibles para cada rol">
        <button className="btn ghost" onClick={applyAll}>Aplicar a todas</button>
        <button className="btn red" onClick={save}>Guardar</button>
      </PageHeader>
      <Card title="Administrar tipos de pago">
        <div className="pay-grid">
          {s.roles.map((r) => (
            <div key={r.id} className="pay-role">
              <strong>{r.name}</strong>
              <label className="check"><input type="checkbox" checked={(map[r.id] || []).length === PAYMENT_TYPES.length} onChange={(e) => setMap({ ...map, [r.id]: e.target.checked ? [...PAYMENT_TYPES] : [] })} /> Seleccione todo</label>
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
      <PageHeader title="Términos y Condiciones" subtitle="Términos y condiciones del comprobante de envío" />
      <Card title="Términos y Condiciones">
        <textarea rows="8" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row between">
          <Switch checked={qr} onChange={setQr} label="Habilitar QR de Términos y condiciones" />
          <button className="btn red" onClick={() => { setState({ terms: { text, qr } }, { module: 'Términos y Condiciones', action: 'Términos actualizados' }); toast('Términos actualizados') }}>Actualizar</button>
        </div>
      </Card>
    </>
  )
}
