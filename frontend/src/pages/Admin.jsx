import { useState } from 'react'
import { useStore, setState, getState, fmtDateTime, money, branchName, uid, localYmd, can } from '../data/store.js'
import { PRIVILEGE_GROUPS } from '../data/seed.js'
import { syncKonnect, KONNECT_DEFAULT_URL } from '../data/konnect.js'
import { Card, DataTable, Field, Select, Badge, Modal, PageHeader, Switch, Tabs, toast, EditButton, DeleteButton } from '../components/ui.jsx'

// Formulario genérico de alta/edición. fields: [{ key, label, type, options, required }]
function EditModal({ title, fields, value, onSave, onClose }) {
  const [v, setV] = useState(value)
  const save = () => {
    const missing = fields.find((f) => f.required && !String(v[f.key] ?? '').trim())
    if (missing) { toast(`Completa «${missing.label}»`, 'err'); return }
    onSave(v)
  }
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancelar</button>
      <button className="btn red" onClick={save}>Guardar</button>
    </>}>
      <div className="grid2">
        {fields.map((f) => (
          <Field key={f.key} label={f.label} required={f.required}>
            {f.options
              ? <Select value={v[f.key]} onChange={(x) => setV({ ...v, [f.key]: x })} options={f.options} placeholder={f.placeholder === undefined ? 'Seleccionar' : f.placeholder} />
              : f.type === 'switch'
                ? <Switch checked={v[f.key] === 'Active' || v[f.key] === 'Activo' || v[f.key] === true} onChange={(x) => setV({ ...v, [f.key]: f.values ? f.values[x ? 0 : 1] : x })} label={String(v[f.key])} />
                : <input type={f.type || 'text'} value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}
          </Field>
        ))}
      </div>
    </Modal>
  )
}

function useCrud(collection, module, label) {
  const [edit, setEdit] = useState(null)
  const save = (row) => {
    const isNew = !row.id
    const r = { ...row, id: row.id || uid(), updatedAt: new Date().toISOString(), createdAt: row.createdAt || new Date().toISOString() }
    setState((st) => ({ [collection]: isNew ? [...st[collection], r] : st[collection].map((x) => x.id === r.id ? r : x) }),
      { module, action: `${label} ${isNew ? 'creado' : 'actualizado'}`, record: `${label}(${r.name})` })
    toast(`${label} guardado`)
    setEdit(null)
  }
  return { edit, setEdit, save }
}

// Valores por defecto de los campos del formulario «Editar Configuración de Cuenta» de kargo
const ACCOUNT_DEFAULTS = {
  timezone: 'Lima (-05:00)', currency: 'PEN - Peruvian Sol', dateFormat: 'DD/MM/YYYY (15/03/2024)', timeFormat: '24 Hour (23:59)',
  language: 'Español', status: 'Active', invoiceProvider: 'Facto', boletaNcDays: 5, facturaNcDays: 3,
  operatorName: 'EMPRESA DEMO DE TRANSPORTES SAC', ruc: '20000000001', address: 'Av. Ejemplo 123, Chimbote',
  officeCopies: 1, porPagarCopies: 0, manifestHH: '', manifestMM: '',
  securityCodeByEmail: false, securityCodeOnEntry: true, skipBusPlate: false, skipCrew: false
}
const ACCOUNT_OPTIONS = {
  timezone: ['Lima (-05:00)', 'Bogotá (-05:00)', 'Santiago (-03:00)', 'São Paulo (-03:00)'],
  currency: ['PEN - Peruvian Sol', 'CLP - Chilean Peso', 'COP - Colombian Peso', 'USD - US Dollar'],
  dateFormat: ['DD/MM/YYYY (15/03/2024)', 'MM/DD/YYYY (03/15/2024)', 'YYYY-MM-DD (2024-03-15)'],
  timeFormat: ['24 Hour (23:59)', '12 Hour (11:59 PM)'],
  language: ['Español', 'English', 'Português'],
  status: ['Active', 'Inactive'],
  invoiceProvider: ['Facto', 'Bizlinks', 'Nubefact'],
  days: Array.from({ length: 8 }, (_, i) => String(i))
}
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'))

// Área de trabajo de Configuración de Cuenta: tabla de la cuenta + formulario de edición a la vista
export function Accounts() {
  const s = useStore()
  const c = { ...ACCOUNT_DEFAULTS, ...s.company }
  // Datos guardados con el formato anterior: se reemplazan por el valor por defecto
  ;['timezone', 'currency', 'dateFormat', 'timeFormat', 'language', 'status'].forEach((k) => {
    if (!ACCOUNT_OPTIONS[k].includes(c[k])) c[k] = ACCOUNT_DEFAULTS[k]
  })
  const [f, setF] = useState(c)
  const set = (p) => setF({ ...f, ...p })
  const sel = (key, opts) => <Select value={String(f[key])} onChange={(v) => set({ [key]: v })} options={opts} placeholder={null} />

  const save = (e) => {
    e.preventDefault()
    if (f.ruc && !/^\d{11}$/.test(f.ruc)) { toast('El RUC debe tener 11 dígitos', 'err'); return }
    const changed = Object.keys(ACCOUNT_DEFAULTS).filter((k) => String(f[k]) !== String(c[k]))
    setState({ company: { ...f, boletaNcDays: +f.boletaNcDays, facturaNcDays: +f.facturaNcDays, officeCopies: +f.officeCopies, porPagarCopies: +f.porPagarCopies, updatedAt: new Date().toISOString() } },
      { module: 'Cuentas', action: 'Configuración de cuenta actualizada', record: `Account(${f.name})`, after: changed.join(', ') || 'sin cambios' })
    toast('Configuración de cuenta actualizada')
  }

  return (
    <>
      <PageHeader title="Configuración de Cuenta" subtitle="Datos de la empresa, formatos, facturación electrónica e impresión." />
      <Card title="Editar Configuración de Cuenta">
        <form onSubmit={save}>
          <div className="grid2">
            <Field label="Zona horaria" required>{sel('timezone', ACCOUNT_OPTIONS.timezone)}</Field>
            <Field label="Moneda" required>{sel('currency', ACCOUNT_OPTIONS.currency)}</Field>
            <Field label="Formato de fecha" required>{sel('dateFormat', ACCOUNT_OPTIONS.dateFormat)}</Field>
            <Field label="Formato de hora">{sel('timeFormat', ACCOUNT_OPTIONS.timeFormat)}</Field>
            <Field label="Idioma">{sel('language', ACCOUNT_OPTIONS.language)}</Field>
            <Field label="Estado" required>{sel('status', ACCOUNT_OPTIONS.status)}</Field>
            <Field label="Proveedor de Factura Electronica">{sel('invoiceProvider', ACCOUNT_OPTIONS.invoiceProvider)}</Field>
            <Field label="Generacion de Boleta Nota de Crédito (dias)">{sel('boletaNcDays', ACCOUNT_OPTIONS.days)}</Field>
            <Field label="Generacion de Factura Nota de Crédito (dias)">{sel('facturaNcDays', ACCOUNT_OPTIONS.days)}</Field>
            <Field label="Nombre del Operador"><input value={f.operatorName} onChange={(e) => set({ operatorName: e.target.value })} /></Field>
            <Field label="RUC"><input inputMode="numeric" maxLength={11} value={f.ruc} onChange={(e) => set({ ruc: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Dirección de la empresa"><input value={f.address} onChange={(e) => set({ address: e.target.value })} /></Field>
            <Field label="Número de impresiones para la copia de oficina"><input type="number" min="0" value={f.officeCopies} onChange={(e) => set({ officeCopies: e.target.value })} /></Field>
            <Field label="Número de impresiones Por Pagar para la copia de oficina"><input type="number" min="0" value={f.porPagarCopies} onChange={(e) => set({ porPagarCopies: e.target.value })} /></Field>
            <Field label="Tiempo permitido para generar el manifiesto">
              <div className="row gap">
                <Select value={f.manifestHH} onChange={(v) => set({ manifestHH: v })} options={HOURS} placeholder="HH" />
                <span>:</span>
                <Select value={f.manifestMM} onChange={(v) => set({ manifestMM: v })} options={MINUTES} placeholder="MM" />
              </div>
            </Field>
          </div>
          <div className="switch-list">
            <Switch checked={f.securityCodeByEmail} onChange={(v) => set({ securityCodeByEmail: v })} label="Permitir enviar Código de Seguridad por Correo" />
            <Switch checked={f.securityCodeOnEntry} onChange={(v) => set({ securityCodeOnEntry: v })} label="Permitir el código de seguridad por ingreso" />
            <Switch checked={f.skipBusPlate} onChange={(v) => set({ skipBusPlate: v })} label="Omitir patente del bus" />
            <Switch checked={f.skipCrew} onChange={(v) => set({ skipCrew: v })} label="Omitir tripulación" />
          </div>
          <div className="row end">
            <button type="button" className="btn ghost" onClick={() => setF(c)}>Cancel</button>
            <button type="submit" className="btn red">Actualizar Configuración de Cuenta</button>
          </div>
        </form>
      </Card>
      {can(s, 'Can Access System Config') && <SystemConfigCard />}
      <KonnectCard />
    </>
  )
}

export function Users() {
  const s = useStore()
  const [role, setRole] = useState('')
  const [branch, setBranch] = useState('')
  const { edit, setEdit, save } = useCrud('users', 'Usuarios', 'Usuario')
  const rows = s.users.filter((u) => (!role || u.roleId === role) && (!branch || u.branchId === branch))
  const roleOpts = s.roles.map((r) => ({ value: r.id, label: r.name }))
  const branchOpts = s.branches.map((b) => ({ value: b.id, label: b.name }))
  const me = s.session
  const newUser = () => setEdit({ name: '', username: '', password: '', email: '', phone: '', roleId: '', branchId: '' })
  // No se puede eliminar al usuario con el que estás trabajando ni al último usuario Admin
  const isLastAdmin = (u) => u.roleId === 'r1' && s.users.filter((x) => x.roleId === 'r1').length === 1
  const remove = (u) => {
    if (u.id === me.id) { toast('No puedes eliminar el usuario con el que iniciaste sesión', 'err'); return }
    if (isLastAdmin(u)) { toast('Debe quedar al menos un usuario Admin', 'err'); return }
    if (!confirm(`¿Eliminar al usuario ${u.name} (${u.username})? Ya no podrá iniciar sesión.`)) return
    setState((st) => ({ users: st.users.filter((x) => x.id !== u.id) }), { module: 'Usuarios', action: 'Usuario eliminado', record: `User(${u.name})`, before: u.username })
    toast(`Usuario ${u.username} eliminado`)
  }
  const resetPwd = (u) => {
    const pwd = `demo${Math.floor(1000 + Math.random() * 9000)}`
    setState((st) => ({ users: st.users.map((x) => x.id === u.id ? { ...x, password: pwd } : x) }), { module: 'Usuarios', action: 'Contraseña restablecida', record: `User(${u.name})` })
    alert(`Nueva contraseña de práctica para ${u.username}: ${pwd}`)
  }
  return (
    <>
      <h1 className="h-page">Gestión de Usuarios</h1>
      <Card>
        <div className="filters">
          <Field label="Rol:"><Select value={role} onChange={setRole} options={roleOpts} /></Field>
          <Field label="Agencia:"><Select value={branch} onChange={setBranch} options={branchOpts} /></Field>
          <button className="btn red" onClick={newUser}>Crear nuevo usuario</button>
          <button className="btn ghost" onClick={() => toast('Usuarios sincronizados con konnect (simulado)')}>Sincronizar Usuarios</button>
        </div>
      </Card>
      <Card title="Usuarios" actions={<button className="btn red sm" onClick={newUser}>+ Nuevo usuario</button>}>
        <DataTable rows={rows} columns={[
          { label: 'Nombre', render: (u) => <div>{u.name}<button className="link block small" onClick={() => resetPwd(u)}>Restablecer contraseña</button></div> },
          { label: 'Usuario', key: 'username' }, { label: 'Correo', render: (u) => u.email || '-' }, { label: 'Teléfono', key: 'phone' },
          { label: 'Rol', render: (u) => s.roles.find((r) => r.id === u.roleId)?.name },
          { label: 'Agencia', render: (u) => branchName(s, u.branchId) },
          { label: 'Ciudad', render: (u) => s.cities.find((c) => c.id === s.branches.find((b) => b.id === u.branchId)?.cityId)?.name },
          { label: 'Acciones', render: (u) => <span className="row-actions"><EditButton onClick={() => setEdit(u)} /><DeleteButton onClick={() => remove(u)} disabled={u.id === me.id || isLastAdmin(u)} title={u.id === me.id ? 'No puedes eliminar tu propio usuario' : isLastAdmin(u) ? 'Debe quedar al menos un Admin' : 'Eliminar'} /></span> }
        ]} />
      </Card>
      {edit && <EditModal title={edit.id ? 'Editar usuario' : 'Crear nuevo usuario'} value={edit} onClose={() => setEdit(null)} onSave={(v) => {
        const username = v.username.trim().toLowerCase()
        if (!/^[a-z0-9._-]{3,}$/.test(username)) { toast('El usuario debe tener al menos 3 caracteres, sin espacios', 'err'); return }
        if (getState().users.some((u) => u.username === username && u.id !== v.id)) { toast('Ese nombre de usuario ya existe', 'err'); return }
        if (!v.id && v.password.length < 6) { toast('La contraseña debe tener al menos 6 caracteres', 'err'); return }
        if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) { toast('El correo no es válido', 'err'); return }
        v = { ...v, username }
        save(v)
      }} fields={[
        { key: 'name', label: 'Nombre completo', required: true }, { key: 'username', label: 'Usuario', required: true },
        { key: 'password', label: 'Contraseña', type: 'password', required: !edit.id }, { key: 'email', label: 'Correo', type: 'email' },
        { key: 'phone', label: 'Teléfono' }, { key: 'roleId', label: 'Rol', options: roleOpts, required: true },
        { key: 'branchId', label: 'Agencia', options: branchOpts, required: true }
      ]} />}
    </>
  )
}

export function Branches() {
  const s = useStore()
  const [status, setStatus] = useState('Todos')
  const [city, setCity] = useState('')
  const { edit, setEdit, save } = useCrud('branches', 'Agencia', 'Sucursal')
  const rows = s.branches.filter((b) => (status === 'Todos' || b.status === (status === 'Activo' ? 'Active' : 'Inactive')) && (!city || b.cityId === city))
  const cityOpts = s.cities.map((c) => ({ value: c.id, label: c.name }))
  return (
    <>
      <h1 className="h-page">Gestión de sucursales</h1>
      <Card>
        <div className="filters">
          <div className="seg">{['Todos', 'Activo', 'Inactivo'].map((x) => <button key={x} className={status === x ? 'on' : ''} onClick={() => setStatus(x)}>{x}</button>)}</div>
          <Field label="Filtro de ciudad"><Select value={city} onChange={setCity} options={cityOpts} placeholder="Todas" /></Field>
          <button className="btn red" onClick={() => setEdit({ name: '', cityId: '', contact: '', email: '', address: '', status: 'Active' })}>Crear nueva sucursal</button>
        </div>
        <DataTable rows={rows} columns={[
          { label: 'Sucursal', key: 'name' }, { label: 'Estado', render: (b) => <Badge>{b.status}</Badge> },
          { label: 'Contacto Sucursal', render: (b) => b.contact || '-' }, { label: 'Correo Sucursal', render: (b) => b.email || '-' },
          { label: 'Direccion 1', key: 'address' }, { label: 'Ciudad', render: (b) => s.cities.find((c) => c.id === b.cityId)?.name },
          { label: 'Acciones', render: (b) => <EditButton onClick={() => setEdit(b)} /> }
        ]} />
      </Card>
      {edit && <EditModal title={edit.id ? 'Editar sucursal' : 'Crear nueva sucursal'} value={edit} onClose={() => setEdit(null)} onSave={save} fields={[
        { key: 'name', label: 'Sucursal', required: true }, { key: 'cityId', label: 'Ciudad', options: cityOpts, required: true },
        { key: 'contact', label: 'Contacto' }, { key: 'email', label: 'Correo', type: 'email' },
        { key: 'address', label: 'Dirección', required: true }, { key: 'status', label: 'Estado', type: 'switch', values: ['Active', 'Inactive'] }
      ]} />}
    </>
  )
}

export function Destinations() {
  const s = useStore()
  const { edit, setEdit, save } = useCrud('cities', 'Destino', 'Destino')
  return (
    <>
      <h1 className="h-page">Gestion de Destino</h1>
      <Card title="Destinos" actions={<div className="row gap">
        <button className="btn red sm" onClick={() => setEdit({ name: '', region: '', status: 'Active' })}>Crear Nuevo Destino</button>
        <button className="btn ghost sm" onClick={() => toast('Destinos sincronizados con konnect (simulado)')}>Sincronizar Destino</button>
      </div>}>
        <DataTable rows={[...s.cities].sort((a, b) => a.name.localeCompare(b.name))} columns={[
          { label: 'Nombre Del Destino', key: 'name' }, { label: 'Fuente', render: (c) => c.source ? <span className="konnect-tag">konnect</span> : 'kargo' }, { label: 'Región', key: 'region' }, { label: 'Estado', render: (c) => <Badge>{c.status}</Badge> },
          { label: 'Creado En', render: (c) => fmtDateTime(c.createdAt) }, { label: 'Actualizado En', render: (c) => fmtDateTime(c.updatedAt) },
          { label: 'Acciones', render: (c) => <EditButton onClick={() => setEdit(c)} /> }
        ]} />
      </Card>
      {edit && <EditModal title={edit.id ? 'Editar destino' : 'Crear nuevo destino'} value={edit} onClose={() => setEdit(null)} onSave={save} fields={[
        { key: 'name', label: 'Nombre del destino', required: true }, { key: 'region', label: 'Región (código)', required: true },
        { key: 'status', label: 'Estado', type: 'switch', values: ['Active', 'Inactive'] }
      ]} />}
    </>
  )
}

export function Roles() {
  const s = useStore()
  const { edit, setEdit, save } = useCrud('roles', 'Roles', 'Rol')
  const [privs, setPrivs] = useState(null)
  const savePrivs = () => {
    setState((st) => ({ roles: st.roles.map((r) => r.id === privs.id ? { ...r, privileges: privs.privileges } : r) }),
      { module: 'Roles', action: 'Privilegios asignados', record: `Role(${privs.name})`, after: privs.privileges.join(', ') })
    toast('Privilegios guardados')
    setPrivs(null)
  }
  return (
    <>
      <PageHeader title="Roles"><button className="btn red" onClick={() => setEdit({ name: '', privileges: [] })}>Crear</button></PageHeader>
      <Card>
        <DataTable rows={s.roles} columns={[
          { label: 'Nombre', key: 'name' },
          { label: 'Asignar Privilegios', render: (r) => <button className="btn ghost xs" onClick={() => setPrivs({ ...r })}>Asignar Privilegios</button> },
          { label: 'Acciones', render: (r) => <EditButton onClick={() => setEdit(r)} /> }
        ]} />
      </Card>
      {edit && <EditModal title={edit.id ? 'Editar rol' : 'Crear rol'} value={edit} onClose={() => setEdit(null)} onSave={save} fields={[{ key: 'name', label: 'Nombre', required: true }]} />}
      {privs && (
        <Modal wide title={`Asignar Privilegios · ${privs.name}`} onClose={() => setPrivs(null)} footer={<>
          <button className="btn ghost" onClick={() => setPrivs(null)}>Cerrar</button>
          <button className="btn red" onClick={savePrivs}>Actualizar</button>
        </>}>
          {PRIVILEGE_GROUPS.map((g) => {
            const all = g.items.every((p) => privs.privileges.includes(p))
            const toggleAll = (on) => setPrivs({ ...privs, privileges: on ? [...new Set([...privs.privileges, ...g.items])] : privs.privileges.filter((p) => !g.items.includes(p)) })
            return (
              <section key={g.name} className="priv-group">
                <h4>{g.name}</h4>
                <label className="check"><input type="checkbox" checked={all} onChange={(e) => toggleAll(e.target.checked)} /> <b>Seleccione todo</b></label>
                <div className="check-grid">
                  {g.items.map((p) => (
                    <label key={p} className="check"><input type="checkbox" checked={privs.privileges.includes(p)} onChange={(e) => setPrivs({ ...privs, privileges: e.target.checked ? [...privs.privileges, p] : privs.privileges.filter((x) => x !== p) })} /> {p}</label>
                  ))}
                </div>
              </section>
            )
          })}
        </Modal>
      )}
    </>
  )
}

// Contenedor «Integración con konnect»: de konnect vienen destinos, servicios, buses y despacho
export function KonnectCard() {
  const s = useStore()
  const k = s.konnect || {}
  const [url, setUrl] = useState(k.baseUrl || KONNECT_DEFAULT_URL)
  const setK = (patch, action) => setState((st) => ({ konnect: { ...st.konnect, ...patch } }), action && { module: 'konnect', action, record: 'konnect', after: JSON.stringify(patch) })
  const sync = async () => {
    if (url.trim() !== k.baseUrl) setK({ baseUrl: url.trim().replace(/\/+$/, '') }, 'URL de konnect cambiada')
    try { const r = await syncKonnect(); toast(`konnect sincronizado: ${r.services} servicios`) } catch (e) { toast(e.message, 'err') }
  }
  const kc = s.cities.filter((c) => c.source).length
  const kt = s.serviceTypes.filter((t) => t.source).length
  return (
    <Card title="Integración con konnect">
      <p className="muted small">kargo vende encomiendas solo hacia los destinos con servicio en konnect y asigna cada encomienda a una salida de bus (servicio + fecha). Solo lee de konnect: no modifica sus datos.</p>
      <Switch checked={!!k.enabled} onChange={(v) => setK({ enabled: v }, v ? 'Vínculo con konnect activado' : 'Vínculo con konnect desactivado')} label={<strong>Usar destinos y servicios de konnect</strong>} />
      <div className="grid2" style={{ marginTop: 12 }}>
        <Field label="URL de la API de konnect"><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={KONNECT_DEFAULT_URL} /></Field>
        <Field label=" "><button type="button" className="btn red" disabled={k.syncing || !(can(s, 'Show Sync Destinations From Konnect') || can(s, 'Show Sync Service Types From Konnect'))} title="Requiere «Show Sync Destinations From Konnect» o «Show Sync Service Types From Konnect»" onClick={sync}>{k.syncing ? 'Sincronizando…' : 'Sincronizar ahora'}</button></Field>
      </div>
      <div className="konnect-status">
        <span><b>Última sincronización:</b> {k.syncedAt ? fmtDateTime(k.syncedAt) : 'nunca'}</span>
        <span><b>Servicios:</b> {(k.schedules || []).length}</span>
        <span><b>Destinos:</b> {kc}</span>
        <span><b>Tipos de servicio:</b> {kt}</span>
        <span><b>Buses:</b> {(k.buses || []).length}</span>
      </div>
      {k.error && <p className="konnect-error">No se pudo sincronizar: {k.error}. kargo sigue con los últimos datos descargados.</p>}
      <p className="muted small">En local, el backend de konnect corre en <code>http://localhost:3001</code>.</p>
    </Card>
  )
}

// Textos tal como aparecen en kargo › Configuración del Sistema
const CONFIG_TEXT = [
  ['newManifestFlow', 'Allow new Manifest creation flow while creating shipment', 'The shipment is assigned to a service, put on the manifest of that service and the GRT of its items is generated as the shipment is created'],
  ['skipGrt', 'Allow to skip GRT Generation', 'The manifest is generated and received without the GRT of its items. Applies only while the new Manifest creation flow above is off'],
  ['printerGroup', 'Allow to use printer group for CE/CP', 'Allow configuring internal series and sequence numbers for CE and CP documents.'],
  ['starsoftPush', 'Is enabled Starsoft entry push to Konnect', 'The Starsoft vouchers of the fiscal documents are recorded with the accounts of Settings > Starsoft Account Config and pushed to Konnect, every hour and from Manage > StarSoft Report Sync. Off, no voucher is recorded for the account.'],
  ['printOnDelivery', 'Print shipment details on every Delivery', 'The shipment details are printed on every delivery at the warehouse - cash, card and every other payment type - not only on the To be paid shipments.'],
  ['homeDelivery', 'Show the Home Delivery option in the Shipment', 'The shipment creation offers Home Delivery: the delivery address and its charge, added to the total and to the fiscal document as one more line after the items.'],
  ['accountingPush', 'Is enabled Accountable entry push to Konnect', 'The accounting entries of the fiscal documents are recorded and pushed to Konnect, every hour and from Manage > Accounting Report Sync. Off, no entry is recorded for the account.'],
  ['autoCloseCounters', 'Auto close open counters at the end of the day', 'Every counter still open at 23:59 is closed by the nightly job on behalf of the super.admin, so each user starts the next day on a new counter. Off, the counters stay open until their users close them.'],
  ['validateToBePaid', 'Validate the receiver name and document number on To be paid delivery', 'A To be paid shipment is delivered only with the name and the document number of the person paying it, and a DNI or RUC must be found in the customers (SUNAT lookup). Off, the delivery is not checked for them.']
]

// Contenedor «Configuración del Sistema»: interruptor a la izquierda, título y descripción debajo (como en kargo)
export function SystemConfigCard() {
  const s = useStore()
  const toggle = (k, v) => {
    setState((st) => ({ config: { ...st.config, [k]: v } }), { module: 'Configuración del Sistema', action: 'Configuración cambiada', record: k, before: String(!v), after: String(v) })
    toast(`${CONFIG_TEXT.find((c) => c[0] === k)[1]}: ${v ? 'activado' : 'desactivado'}`)
  }
  return (
    <Card title="Configuración del Sistema">
      <ul className="sys-config">
        {CONFIG_TEXT.map(([k, t, d]) => (
          <li key={k}>
            <Switch checked={!!s.config[k]} onChange={(v) => toggle(k, v)} label={<strong>{t}</strong>} />
            <p className="muted">{d}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function AuditLog() {
  const s = useStore()
  const [f, setF] = useState({ module: '', user: '', date: '' })
  const [applied, setApplied] = useState(f)
  const modules = [...new Set(s.audit.map((a) => a.module))]
  const users = [...new Set(s.audit.map((a) => a.user))]
  const rows = s.audit.filter((a) => (!applied.module || a.module === applied.module) && (!applied.user || a.user === applied.user) && (!applied.date || localYmd(a.at) === applied.date))
  return (
    <>
      <h1 className="h-page">Registro de auditoría</h1>
      <Card>
        <form className="filters" onSubmit={(e) => { e.preventDefault(); setApplied(f) }}>
          <Field label="Módulo"><Select value={f.module} onChange={(v) => setF({ ...f, module: v })} options={modules} placeholder="Todos" /></Field>
          <Field label="Usuario"><Select value={f.user} onChange={(v) => setF({ ...f, user: v })} options={users} placeholder="Todos" /></Field>
          <Field label="Fecha"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <button className="btn red" type="submit">Buscar</button>
        </form>
        <DataTable rows={rows} columns={[
          { label: 'Usuario', key: 'user' }, { label: 'Fecha Y Hora', render: (a) => fmtDateTime(a.at) }, { label: 'Dirección IP', key: 'ip' },
          { label: 'Módulo', key: 'module' }, { label: 'Acción Realizada', key: 'action' }, { label: 'Registro Afectado', key: 'record' },
          { label: 'Valor Anterior', key: 'before' }, { label: 'Valor Nuevo', key: 'after' }
        ]} />
      </Card>
    </>
  )
}

export function ServiceTypes() {
  const s = useStore()
  return (
    <>
      <PageHeader title="Tipo de Servico"><button className="btn red" onClick={() => toast('Tipos de servicio sincronizados con konnect (simulado)')}>Sincronizar Tipos de Servicio</button></PageHeader>
      <Card title="Tipo de Servico">
        <DataTable rows={s.serviceTypes} columns={[
          { label: 'Nombre', key: 'name' }, { label: 'ID De Tipo De Servicio Konnect', key: 'konnectId' },
          { label: 'Estado', render: (x) => <Badge>{x.status}</Badge> }
        ]} />
      </Card>
    </>
  )
}

export function ExpenseList() {
  const s = useStore()
  const [tab, setTab] = useState('Gastos')
  const kind = tab === 'Gastos' ? 'Gasto' : 'Ingreso'
  const { edit, setEdit, save } = useCrud('expenseCategories', 'Lista de gastos/ingresos', 'Concepto')
  return (
    <>
      <h1 className="h-page">Lista de gastos/ingresos</h1>
      <Card>
        <div className="row between">
          <Tabs tabs={['Gastos', 'Ingresos']} value={tab} onChange={setTab} />
          <button className="btn red sm" onClick={() => setEdit({ kind, name: '', description: '', status: 'Active' })}>Crear</button>
        </div>
        <DataTable rows={s.expenseCategories.filter((c) => c.kind === kind)} columns={[
          { label: 'Nombre', key: 'name' }, { label: 'Descripción', key: 'description' }, { label: 'Estado', render: (c) => <Badge>{c.status}</Badge> },
          { label: 'Creado En', render: (c) => fmtDateTime(c.createdAt) },
          { label: '', render: (c) => <EditButton onClick={() => setEdit(c)} /> }
        ]} />
      </Card>
      {edit && <EditModal title={`${edit.id ? 'Editar' : 'Crear'} ${edit.kind.toLowerCase()}`} value={edit} onClose={() => setEdit(null)} onSave={save} fields={[
        { key: 'name', label: 'Nombre', required: true }, { key: 'description', label: 'Descripción' },
        { key: 'status', label: 'Estado', type: 'switch', values: ['Active', 'Inactive'] }
      ]} />}
    </>
  )
}

export function AccountingSync() {
  const s = useStore()
  const rows = s.accounting.filter((a) => a.status !== 'Enviado')
  const sync = () => {
    if (!rows.length) { toast('No hay asientos pendientes'); return }
    setState((st) => ({ accounting: st.accounting.map((a) => a.status !== 'Enviado' ? { ...a, status: 'Enviado', retries: a.retries + 1 } : a) }),
      { module: 'Reporte Contable', action: 'Asientos enviados a konnect', record: `${rows.length} asientos` })
    toast(`${rows.length} asientos enviados a konnect (simulado)`)
  }
  return (
    <>
      <PageHeader title="Sincronización de Reporte Contable" subtitle="Asientos contables de los documentos fiscales pendientes de enviar a Konnect (pendientes o fallidos).">
        <button className="btn red" onClick={sync}>Sincronizar con Konnect</button>
      </PageHeader>
      <Card title="Asientos contables pendientes">
        <DataTable rows={rows} columns={[
          { label: 'Encomienda', key: 'shipment' }, { label: 'Documento', key: 'doc' }, { label: 'Tipo De Asiento', key: 'kind' },
          { label: 'Cliente', render: (a) => <div>{a.client}<small className="block muted">{a.clientDoc}</small></div> },
          { label: 'Monto', render: (a) => money(a.amount) }, { label: 'Fecha De Emisión', render: (a) => fmtDateTime(a.at) },
          { label: 'Estado', render: (a) => <Badge>{a.status}</Badge> }, { label: 'Reintentos', key: 'retries' }, { label: 'Último Error', key: 'error' }
        ]} />
      </Card>
    </>
  )
}
