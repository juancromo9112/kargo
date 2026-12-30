import { useEffect, useState } from 'react'
import { useStore, setState, getState, fmtDateTime, money, branchName, uid, localYmd, can } from '../data/store.js'
import { PRIVILEGE_GROUPS } from '../data/seed.js'
import { syncKonnect, syncKonnectUsers, syncKonnectDrivers, refreshStaff, staffNames, konnectOn, norm, KONNECT_DEFAULT_URL } from '../data/konnect.js'
import { Card, DataTable, Field, Select, Badge, Modal, PageHeader, Switch, Tabs, toast, EditButton, DeleteButton, DateInput } from '../components/ui.jsx'

// Restablecer contraseña: el administrador escribe la nueva y la confirma
function ResetPasswordModal({ user, onClose }) {
  const [pwd, setPwd] = useState('')
  const [pwd2, setPwd2] = useState('')
  const [show, setShow] = useState(false)
  const save = () => {
    if (pwd.length < 6) { toast('La contraseña debe tener al menos 6 caracteres', 'err'); return }
    if (pwd !== pwd2) { toast('Las contraseñas no coinciden', 'err'); return }
    setState((st) => ({ users: st.users.map((x) => x.id === user.id ? { ...x, password: pwd } : x) }),
      { module: 'Usuarios', action: 'Contraseña restablecida', record: `User(${user.name})` })
    toast(`Contraseña de ${user.username} actualizada`)
    onClose()
  }
  const mismatch = pwd2 && pwd !== pwd2
  return (
    <Modal title={`Restablecer contraseña · ${user.username}`} onClose={onClose} footerCenter footer={<>
      <button className="btn ghost" onClick={onClose}>Cancelar</button>
      <button className="btn red" onClick={save} disabled={!pwd || !pwd2}>Guardar</button>
    </>}>
      <form className="pwd-form" onSubmit={(e) => { e.preventDefault(); save() }}>
        <Field label="Nueva contraseña" required>
          <input type={show ? 'text' : 'password'} value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete="new-password" autoFocus minLength={6} placeholder="Mínimo 6 caracteres" />
        </Field>
        <Field label="Confirmar contraseña" required>
          <input type={show ? 'text' : 'password'} value={pwd2} onChange={(e) => setPwd2(e.target.value)} autoComplete="new-password" aria-invalid={mismatch || undefined} />
          {mismatch && <small className="txt-red">Las contraseñas no coinciden</small>}
        </Field>
        <label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Mostrar contraseñas</label>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

// Formulario genérico de alta/edición. fields: [{ key, label, type, options, required }]
function EditModal({ title, fields, value, onSave, onClose, en = false }) {
  const [v, setV] = useState(value)
  const save = () => {
    const missing = fields.find((f) => f.required && !String(v[f.key] ?? '').trim())
    if (missing) { toast(en ? `Fill in «${missing.label}»` : `Completa «${missing.label}»`, 'err'); return }
    onSave(v)
  }
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>{en ? 'Cancel' : 'Cancelar'}</button>
      <button className="btn red" onClick={save}>{en ? 'Save' : 'Guardar'}</button>
    </>}>
      <div className="grid2">
        {fields.map((f) => (
          <Field key={f.key} label={f.label} required={f.required}>
            {f.options
              ? <Select value={v[f.key]} onChange={(x) => setV({ ...v, [f.key]: x })} options={f.options} placeholder={f.placeholder === undefined ? 'Seleccionar' : f.placeholder} />
              : f.type === 'switch'
                ? <Switch checked={v[f.key] === 'Active' || v[f.key] === 'Activo' || v[f.key] === true} onChange={(x) => setV({ ...v, [f.key]: f.values ? f.values[x ? 0 : 1] : x })} label={en ? String(v[f.key]).replace('Activo', 'Active').replace('Inactivo', 'Inactive') : String(v[f.key])} />
                : <input type={f.type || 'text'} value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}
          </Field>
        ))}
      </div>
    </Modal>
  )
}

// Estados guardados en español; en las páginas de Configuración se muestran en inglés
const statusEn = (st) => ({ Activo: 'Active', Inactivo: 'Inactive', Pendiente: 'Pending', Enviado: 'Sent', Error: 'Error' }[st] || st)

function useCrud(collection, module, label, savedMsg) {
  const [edit, setEdit] = useState(null)
  const save = (row) => {
    const isNew = !row.id
    const r = { ...row, id: row.id || uid(), updatedAt: new Date().toISOString(), createdAt: row.createdAt || new Date().toISOString() }
    setState((st) => ({ [collection]: isNew ? [...st[collection], r] : st[collection].map((x) => x.id === r.id ? r : x) }),
      { module, action: `${label} ${isNew ? 'creado' : 'actualizado'}`, record: `${label}(${r.name})` })
    toast(savedMsg || `${label} guardado`)
    setEdit(null)
  }
  return { edit, setEdit, save }
}

// Valores por defecto de los campos del formulario «Editar Configuración de Cuenta» de kargo
import { ACCOUNT_DEFAULTS } from '../data/company.js'
export { ACCOUNT_DEFAULTS }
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
    if (f.ruc && !/^\d{11}$/.test(f.ruc)) { toast('RUC must have 11 digits', 'err'); return }
    const changed = Object.keys(ACCOUNT_DEFAULTS).filter((k) => String(f[k]) !== String(c[k]))
    setState({ company: { ...f, boletaNcDays: +f.boletaNcDays, facturaNcDays: +f.facturaNcDays, officeCopies: +f.officeCopies, porPagarCopies: +f.porPagarCopies, updatedAt: new Date().toISOString() } },
      { module: 'Cuentas', action: 'Configuración de cuenta actualizada', record: `Account(${f.name})`, after: changed.join(', ') || 'sin cambios' })
    toast('Account configuration updated')
  }

  return (
    <>
      <PageHeader title="Account Configuration" />
      <Card title="Edit Account Configuration">
        <form onSubmit={save}>
          <div className="grid2">
            <Field label="Time zone" required>{sel('timezone', ACCOUNT_OPTIONS.timezone)}</Field>
            <Field label="Currency" required>{sel('currency', ACCOUNT_OPTIONS.currency)}</Field>
            <Field label="Date format" required>{sel('dateFormat', ACCOUNT_OPTIONS.dateFormat)}</Field>
            <Field label="Time format">{sel('timeFormat', ACCOUNT_OPTIONS.timeFormat)}</Field>
            <Field label="Language">{sel('language', ACCOUNT_OPTIONS.language)}</Field>
            <Field label="Status" required>{sel('status', ACCOUNT_OPTIONS.status)}</Field>
            <Field label="Electronic invoice provider">{sel('invoiceProvider', ACCOUNT_OPTIONS.invoiceProvider)}</Field>
            <Field label="Boleta credit note generation (days)">{sel('boletaNcDays', ACCOUNT_OPTIONS.days)}</Field>
            <Field label="Factura credit note generation (days)">{sel('facturaNcDays', ACCOUNT_OPTIONS.days)}</Field>
            <Field label="Operator name"><input value={f.operatorName} onChange={(e) => set({ operatorName: e.target.value })} /></Field>
            <Field label="RUC"><input inputMode="numeric" maxLength={11} value={f.ruc} onChange={(e) => set({ ruc: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Company address"><input value={f.address} onChange={(e) => set({ address: e.target.value })} /></Field>
            <Field label="Company phone"><input inputMode="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="+51 900 000 000" /></Field>
            <Field label="MTC registration (GRT)"><input value={f.mtc} onChange={(e) => set({ mtc: e.target.value.toUpperCase() })} placeholder="1577984CNG" /></Field>
            <Field label="Number of prints for the office copy"><input type="number" min="0" value={f.officeCopies} onChange={(e) => set({ officeCopies: e.target.value })} /></Field>
            <Field label="Number of To be paid prints for the office copy"><input type="number" min="0" value={f.porPagarCopies} onChange={(e) => set({ porPagarCopies: e.target.value })} /></Field>
            <Field label="Time allowed to generate the manifest">
              <div className="row gap">
                <Select value={f.manifestHH} onChange={(v) => set({ manifestHH: v })} options={HOURS} placeholder="HH" />
                <span>:</span>
                <Select value={f.manifestMM} onChange={(v) => set({ manifestMM: v })} options={MINUTES} placeholder="MM" />
              </div>
            </Field>
          </div>
          <div className="switch-list">
            <Switch checked={f.securityCodeByEmail} onChange={(v) => set({ securityCodeByEmail: v })} label="Allow sending the security code by email" />
            <Switch checked={f.securityCodeOnEntry} onChange={(v) => set({ securityCodeOnEntry: v })} label="Allow security code on entry" />
            <Switch checked={f.skipBusPlate} onChange={(v) => set({ skipBusPlate: v })} label="Skip bus plate" />
            <Switch checked={f.skipCrew} onChange={(v) => set({ skipCrew: v })} label="Skip crew" />
          </div>
          <div className="row end">
            <button type="button" className="btn ghost" onClick={() => setF(c)}>Cancel</button>
            <button type="submit" className="btn red">Update Account Configuration</button>
          </div>
        </form>
      </Card>
      <KonnectCard />
    </>
  )
}

export function Users() {
  const s = useStore()
  const [role, setRole] = useState('')
  const [branch, setBranch] = useState('')
  const [kind, setKind] = useState('regular') // 'regular' | 'officer'
  const { edit, setEdit, save } = useCrud('users', 'Usuarios', 'Usuario')
  const officerRole = s.roles.find((r) => r.name === 'Kargo Officer')
  // Empleados regulares: rol Kargo Officer, acceso creado desde un conductor, o usuario que konnect creó para un empleado regular
  const staff = staffNames(s)
  const isOfficer = (u) => (!!officerRole && u.roleId === officerRole.id) || (u.roleId !== 'r1' && (u.konnectDriverId != null || (u.konnectId != null && staff.has(norm(u.name)))))
  // La lista de empleados se actualiza al entrar; sin konnect se usa la última guardada
  useEffect(() => { if (konnectOn(getState())) refreshStaff().catch(() => {}) }, [])
  const rows = s.users.filter((u) => !isOfficer(u) && (!role || u.roleId === role) && (!branch || u.branchId === branch))
  // Kargo Officer: conductores de konnect (Empleado regular) y su acceso a kargo app
  const officers = s.users.filter(isOfficer)
  const accessOf = (d) => officers.find((u) => u.konnectDriverId === d.konnectId) || officers.find((u) => u.konnectDriverId == null && norm(u.name.replace(/\(demo\)/i, '')) === norm(d.name))
  const drivers = s.konnectDrivers || []
  const linked = new Set(drivers.map(accessOf).filter(Boolean).map((u) => u.id))
  const officerRows = [
    ...drivers.map((d) => ({ key: `k-${d.konnectId}`, driver: d, user: accessOf(d), branchId: accessOf(d)?.branchId || d.branchId })),
    ...officers.filter((u) => !linked.has(u.id)).map((u) => ({ key: u.id, driver: null, user: u, branchId: u.branchId }))
  ].filter((r) => !branch || r.branchId === branch)
  const [syncingDrivers, setSyncingDrivers] = useState(false)
  const syncDrivers = async () => {
    setSyncingDrivers(true)
    try { const d = await syncKonnectDrivers(); toast(d.length ? `${d.length} conductores de konnect` : 'konnect no tiene conductores en Empleado regular') }
    catch (e) { toast(`No se pudo sincronizar: ${e.message}`, 'err') } finally { setSyncingDrivers(false) }
  }
  const createAccess = (d) => setEdit({ name: d.name, username: '', password: '', email: '', phone: '', roleId: officerRole?.id || '', branchId: d.branchId || '', konnectDriverId: d.konnectId })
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
  // Trae de konnect solo los usuarios que kargo aún no tiene; los existentes no se tocan
  const [syncing, setSyncing] = useState(false)
  const [pwdUser, setPwdUser] = useState(null)
  const syncUsers = async () => {
    setSyncing(true)
    try {
      const r = await syncKonnectUsers()
      if (!r.added.length) toast(`No hay usuarios nuevos en konnect (${r.existing} ya estaban en kargo)`)
      else toast(`${r.added.length} usuarios nuevos desde konnect${r.noBranch ? ` · ${r.noBranch} sin agencia: asígnala al editarlos` : ''} · asígnales contraseña con «Restablecer contraseña»`)
      if (r.skipped) toast(`${r.skipped} usuarios de konnect no se agregaron: su nombre de usuario no es válido en kargo`, 'err')
    } catch (e) {
      toast(`No se pudo sincronizar: ${e.message}`, 'err')
    } finally { setSyncing(false) }
  }
  return (
    <>
      <h1 className="h-page">Gestión de Usuarios</h1>
      <Card>
        <div className="filters">
          <Field label="Tipo de Usuario:"><Select value={kind} onChange={(v) => { setKind(v); setRole('') }} options={[{ value: 'regular', label: 'Regulares' }, { value: 'officer', label: 'Kargo Officer' }]} placeholder={null} search={false} /></Field>
          {kind === 'regular' && <Field label="Rol:"><Select value={role} onChange={setRole} options={roleOpts.filter((o) => o.value !== officerRole?.id)} /></Field>}
          <Field label="Agencia:"><Select value={branch} onChange={setBranch} options={branchOpts} /></Field>
          <div className="filters-actions">
            {kind === 'regular' ? <>
              <button className="btn ghost" onClick={syncUsers} disabled={syncing}>{syncing ? 'Sincronizando…' : 'Sincronizar Usuarios'}</button>
              <button className="btn red" onClick={newUser}>Crear nuevo usuario</button>
            </> : <button className="btn ghost" onClick={syncDrivers} disabled={syncingDrivers}>{syncingDrivers ? 'Sincronizando…' : 'Sincronizar Conductores'}</button>}
          </div>
        </div>
      </Card>
      {kind === 'officer' ? (
      <Card>
        {s.konnectDriversAt && <p className="muted small ko-sync">Conductores de konnect (Empleado regular) · sincronizado {fmtDateTime(s.konnectDriversAt)}</p>}
        <DataTable rows={officerRows} rowKey={(r) => r.key} empty={drivers.length ? 'No hay conductores para esta agencia' : 'Pulsa «Sincronizar Conductores» para traer los conductores de Empleado regular de konnect'} columns={[
          { label: 'Conductor', render: (r) => <div>{r.driver?.name || r.user.name}{r.driver && <span className="tag-konnect" title={r.driver.sucursal ? `Sucursal en konnect: ${r.driver.sucursal}` : 'Empleado regular de konnect'}>konnect</span>}</div> },
          { label: 'Licencia', render: (r) => r.driver?.license || '-' },
          { label: 'Agencia', render: (r) => branchName(s, r.branchId) || r.driver?.sucursal || '-' },
          { label: 'Usuario kargo app', render: (r) => r.user ? <div>{r.user.username}{r.user.roleId !== officerRole?.id && <span className="muted small"> · rol {s.roles.find((x) => x.id === r.user.roleId)?.name || 'sin asignar'}</span>}<button className="link block small" onClick={() => setPwdUser(r.user)}>Restablecer contraseña</button></div> : <span className="muted">Sin acceso</span> },
          { label: 'Acciones', render: (r) => r.user
            ? <span className="row-actions filled"><EditButton onClick={() => setEdit(r.user)} /><DeleteButton onClick={() => remove(r.user)} disabled={r.user.id === me.id} /></span>
            : <button className="btn orange xs" onClick={() => createAccess(r.driver)} disabled={!officerRole} title={officerRole ? 'Crear su usuario de kargo app (rol Kargo Officer)' : 'Falta el rol Kargo Officer'}>Crear acceso</button> }
        ]} />
      </Card>
      ) : (
      <Card>
        <DataTable rows={rows} columns={[
          { label: 'Nombre', render: (u) => <div>{u.name}<button className="link block small" onClick={() => setPwdUser(u)}>Restablecer contraseña</button></div> },
          { label: 'Usuario', render: (u) => <div>{u.username}{u.konnectId != null && <span className="tag-konnect" title={`Traído de konnect${u.konnectSucursal ? ` · sucursal ${u.konnectSucursal}` : ''}`}>konnect</span>}</div> },
          { label: 'Correo', render: (u) => u.email || '-' }, { label: 'Teléfono', key: 'phone' },
          { label: 'Rol', render: (u) => s.roles.find((r) => r.id === u.roleId)?.name },
          { label: 'Agencia', render: (u) => branchName(s, u.branchId) },
          { label: 'Ciudad', render: (u) => s.cities.find((c) => c.id === s.branches.find((b) => b.id === u.branchId)?.cityId)?.name },
          { label: 'Acciones', render: (u) => <span className="row-actions filled"><EditButton onClick={() => setEdit(u)} /><DeleteButton onClick={() => remove(u)} disabled={u.id === me.id || isLastAdmin(u)} title={u.id === me.id ? 'No puedes eliminar tu propio usuario' : isLastAdmin(u) ? 'Debe quedar al menos un Admin' : 'Eliminar'} /></span> }
        ]} />
      </Card>
      )}
      {pwdUser && <ResetPasswordModal user={pwdUser} onClose={() => setPwdUser(null)} />}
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
          <div className="filters-actions">
            <Field label="Filtro de ciudad" className="inline"><Select value={city} onChange={setCity} options={cityOpts} placeholder="Todas" /></Field>
            <button className="btn red" onClick={() => setEdit({ name: '', cityId: '', contact: '', email: '', address: '', status: 'Active' })}>Crear nueva sucursal</button>
          </div>
        </div>
        <DataTable rows={rows} columns={[
          { label: 'Sucursal', key: 'name' }, { label: 'Estado', render: (b) => <Badge>{b.status}</Badge> },
          { label: 'Contacto Sucursal', render: (b) => b.contact || '-' }, { label: 'Correo Sucursal', render: (b) => b.email || '-' },
          { label: 'Direccion 1', key: 'address' }, { label: 'Ciudad', render: (b) => s.cities.find((c) => c.id === b.cityId)?.name },
          { label: 'Acciones', render: (b) => <span className="row-actions filled"><EditButton onClick={() => setEdit(b)} /></span> }
        ]} />
      </Card>
      {edit && <EditModal title={edit.id ? 'Editar sucursal' : 'Crear nueva sucursal'} value={edit} onClose={() => setEdit(null)} onSave={save} fields={[
        { key: 'name', label: 'Sucursal', required: true }, { key: 'cityId', label: 'Ciudad', options: s.cities.filter((c) => c.status === 'Active' || c.id === edit.cityId).map((c) => ({ value: c.id, label: c.name })), required: true },
        { key: 'contact', label: 'Contacto' }, { key: 'email', label: 'Correo', type: 'email' },
        { key: 'address', label: 'Dirección', required: true }, { key: 'status', label: 'Estado', type: 'switch', values: ['Active', 'Inactive'] }
      ]} />}
    </>
  )
}

export function Destinations() {
  const s = useStore()
  const { edit, setEdit, save } = useCrud('cities', 'Destino', 'Destino')
  // Inactivar en vez de borrar: el historial (encomiendas, manifiestos, sucursales) sigue apuntando a la ciudad,
  // pero deja de ofrecerse para vender o crear manifiestos
  const toggle = (c) => {
    const off = c.status === 'Active'
    if (off && !confirm(`¿Inactivar el destino ${c.name}? Dejará de aparecer al vender encomiendas y crear manifiestos. Lo ya registrado no cambia.`)) return
    const status = off ? 'Inactive' : 'Active'
    setState((st) => ({ cities: st.cities.map((x) => x.id === c.id ? { ...x, status, updatedAt: new Date().toISOString() } : x) }),
      { module: 'Destino', action: off ? 'Destino inactivado' : 'Destino activado', record: `Destino(${c.name})`, before: c.status, after: status })
    toast(`Destino ${c.name} ${off ? 'inactivado' : 'activado'}`)
  }
  return (
    <>
      <h1 className="h-page">Gestion de Destino</h1>
      <Card title="Destinos" className="dest-card" actions={<div className="row gap">
        <button className="btn red sm" onClick={() => setEdit({ name: '', region: '', status: 'Active' })}>Crear Nuevo Destino</button>
        <button className="btn ghost sm" onClick={() => toast('Destinos sincronizados con konnect (simulado)')}>Sincronizar Destino</button>
      </div>}>
        <DataTable rows={[...s.cities].sort((a, b) => a.name.localeCompare(b.name))} columns={[
          { label: 'Nombre Del Destino', key: 'name' }, { label: 'Fuente', render: (c) => c.source ? 'konnect' : 'kargo' }, { label: 'Región', key: 'region' },
          { label: 'Status', render: (c) => <Switch checked={c.status === 'Active'} onChange={() => toggle(c)} label={c.status === 'Active' ? 'Activo' : 'Inactivo'} /> },
          { label: 'Creado En', render: (c) => fmtDateTime(c.createdAt) }, { label: 'Actualizado En', render: (c) => fmtDateTime(c.updatedAt) },
          { label: 'Acciones', render: (c) => <span className="row-actions filled"><EditButton onClick={() => setEdit(c)} /></span> }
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
  const { edit, setEdit, save } = useCrud('roles', 'Roles', 'Rol', 'Role saved')
  const [privs, setPrivs] = useState(null)
  const savePrivs = () => {
    setState((st) => ({ roles: st.roles.map((r) => r.id === privs.id ? { ...r, privileges: privs.privileges } : r) }),
      { module: 'Roles', action: 'Privilegios asignados', record: `Role(${privs.name})`, after: privs.privileges.join(', ') })
    toast('Privileges saved')
    setPrivs(null)
  }
  return (
    <>
      <PageHeader title="Roles"><button className="btn red" onClick={() => setEdit({ name: '', privileges: [] })}>Create</button></PageHeader>
      <Card>
        <DataTable rows={s.roles} columns={[
          { label: 'Name', key: 'name' },
          { label: 'Assign Privileges', render: (r) => <button className="btn ghost xs" onClick={() => setPrivs({ ...r })}>Assign Privileges</button> },
          { label: 'Actions', render: (r) => <EditButton title="Edit" onClick={() => setEdit(r)} /> }
        ]} />
      </Card>
      {edit && <EditModal en title={edit.id ? 'Edit role' : 'Create role'} value={edit} onClose={() => setEdit(null)} onSave={save} fields={[{ key: 'name', label: 'Name', required: true }]} />}
      {privs && (
        <Modal wide title={`Assign Privileges · ${privs.name}`} onClose={() => setPrivs(null)} footer={<>
          <button className="btn ghost" onClick={() => setPrivs(null)}>Close</button>
          <button className="btn red" onClick={savePrivs}>Update</button>
        </>}>
          {PRIVILEGE_GROUPS.map((g) => {
            const all = g.items.every((p) => privs.privileges.includes(p))
            const toggleAll = (on) => setPrivs({ ...privs, privileges: on ? [...new Set([...privs.privileges, ...g.items])] : privs.privileges.filter((p) => !g.items.includes(p)) })
            return (
              <section key={g.name} className="priv-group">
                <h4>{g.name}</h4>
                <label className="check"><input type="checkbox" checked={all} onChange={(e) => toggleAll(e.target.checked)} /> <b>Select all</b></label>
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
    try { const r = await syncKonnect(); toast(`konnect synced: ${r.services} services`) } catch (e) { toast(e.message, 'err') }
  }
  const kc = s.cities.filter((c) => c.source).length
  const kt = s.serviceTypes.filter((t) => t.source).length
  return (
    <Card title="konnect integration">
      <p className="muted small">kargo sells shipments only to destinations with a konnect service and assigns each shipment to a bus departure (service + date). It only reads from konnect: it never changes its data.</p>
      <Switch checked={!!k.enabled} onChange={(v) => setK({ enabled: v }, v ? 'Vínculo con konnect activado' : 'Vínculo con konnect desactivado')} label={<strong>Use konnect destinations and services</strong>} />
      <div className="grid2" style={{ marginTop: 12 }}>
        <Field label="konnect API URL"><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={KONNECT_DEFAULT_URL} /></Field>
        <Field label=" "><button type="button" className="btn red" disabled={k.syncing || !(can(s, 'Show Sync Destinations From Konnect') || can(s, 'Show Sync Service Types From Konnect'))} title="Requires «Show Sync Destinations From Konnect» or «Show Sync Service Types From Konnect»" onClick={sync}>{k.syncing ? 'Syncing…' : 'Sync now'}</button></Field>
      </div>
      <div className="konnect-status">
        <span><b>Last sync:</b> {k.syncedAt ? fmtDateTime(k.syncedAt) : 'never'}</span>
        <span><b>Services:</b> {(k.schedules || []).length}</span>
        <span><b>Destinations:</b> {kc}</span>
        <span><b>Service types:</b> {kt}</span>
        <span><b>Buses:</b> {(k.buses || []).length}</span>
      </div>
      {k.error && <p className="konnect-error">Sync failed: {k.error}. kargo keeps using the last downloaded data.</p>}
      <p className="muted small">Locally, the konnect backend runs at <code>http://localhost:3001</code>.</p>
    </Card>
  )
}

// Textos tal como aparecen en kargo › Configuración del Sistema
const CONFIG_TEXT = [
  ['newManifestFlow', 'Allow new Manifest creation flow while creating shipment', 'The shipment is assigned to a service, put on the manifest of that service and the GRT of its items is generated as the shipment is created'],
  ['skipGrt', 'Allow to skip GRT Generation', 'The manifest is generated and received without the GRT of its items. Applies only while the new Manifest creation flow above is off'],
  ['shipmentFlow', 'Allow to use new Shipments generation flow', 'The shipment is created for a type of service, Buses or Carguero, without service or GRT. Buses: the service is assigned from New Manifest and no GRT is generated. Carguero: the GRTs are generated and sent to the invoicing provider in the background once the manifest is created. Works only with the two options above disabled: enabling it disables them'],
  ['printerGroup', 'Allow to use printer group for CE/CP', 'Allow configuring internal series and sequence numbers for CE and CP documents.'],
  ['starsoftPush', 'Is enabled Starsoft entry push to Konnect', 'The Starsoft vouchers of the fiscal documents are recorded with the accounts of Settings > Starsoft Account Config and pushed to Konnect, every hour and from Manage > StarSoft Report Sync. Off, no voucher is recorded for the account.'],
  ['printOnDelivery', 'Print shipment details on every Delivery', 'The shipment details are printed on every delivery at the warehouse - cash, card and every other payment type - not only on the To be paid shipments.'],
  ['homeDelivery', 'Show the Home Delivery option in the Shipment', 'The shipment creation offers Home Delivery: the delivery address and its charge, added to the total and to the fiscal document as one more line after the items.'],
  ['accountingPush', 'Is enabled Accountable entry push to Konnect', 'The accounting entries of the fiscal documents are recorded and pushed to Konnect, every hour and from Manage > Accounting Report Sync. Off, no entry is recorded for the account.'],
  ['autoCloseCounters', 'Auto close open counters at the end of the day', 'Every counter still open at 23:59 is closed by the nightly job on behalf of the super.admin, so each user starts the next day on a new counter. Off, the counters stay open until their users close them.'],
  ['validateToBePaid', 'Validate the receiver name and document number on To be paid delivery', 'A To be paid shipment is delivered only with the name and the document number of the person paying it, and a DNI or RUC must be found in the customers (SUNAT lookup). Off, the delivery is not checked for them.']
]

// Contenedor «Configuración del Sistema»: interruptor a la izquierda, título y descripción debajo (como en kargo)
// «new Shipments generation flow» no convive con estos dos: al habilitarlo se deshabilitan y quedan bloqueados
const FLOW_OFF = ['newManifestFlow', 'skipGrt']
export function SystemConfigCard() {
  const s = useStore()
  const locked = (k) => !!s.config.shipmentFlow && FLOW_OFF.includes(k) && !s.config[k]
  const toggle = (k, v) => {
    if (k === 'shipmentFlow' && v) FLOW_OFF.filter((x) => s.config[x]).forEach((x) => toggle(x, false))
    setState((st) => ({ config: { ...st.config, [k]: v } }), { module: 'Configuración del Sistema', action: 'Configuración cambiada', record: k, before: String(!v), after: String(v) })
    toast(`${CONFIG_TEXT.find((c) => c[0] === k)[1]}: ${v ? 'enabled' : 'disabled'}`)
  }
  return (
    <Card title="System Settings">
      <ul className="sys-config">
        {CONFIG_TEXT.map(([k, t, d]) => (
          <li key={k}>
            <Switch checked={!!s.config[k]} disabled={locked(k)} onChange={(v) => toggle(k, v)} label={<strong>{t}</strong>} />
            <p className="muted">{d}</p>
            {locked(k) && <p className="sys-lock">Disabled while «Allow to use new Shipments generation flow» is on.</p>}
          </li>
        ))}
      </ul>
    </Card>
  )
}

// Página propia de Configuración del Sistema (enlace en la barra lateral derecha de Configuración)
export function SystemConfig() {
  return (
    <>
      <PageHeader title="System Configuration" />
      <SystemConfigCard />
    </>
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
      <h1 className="h-page">Audit Log</h1>
      <Card>
        <form className="filters" onSubmit={(e) => { e.preventDefault(); setApplied(f) }}>
          <Field label="Module"><Select value={f.module} onChange={(v) => setF({ ...f, module: v })} options={modules} placeholder="All" /></Field>
          <Field label="User"><Select value={f.user} onChange={(v) => setF({ ...f, user: v })} options={users} placeholder="All" /></Field>
          <Field label="Date"><DateInput value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <button className="btn red" type="submit">Search</button>
        </form>
        <DataTable rows={rows} columns={[
          { label: 'User', key: 'user' }, { label: 'Date And Time', render: (a) => fmtDateTime(a.at) }, { label: 'IP Address', key: 'ip' },
          { label: 'Module', key: 'module' }, { label: 'Action Taken', key: 'action' }, { label: 'Affected Record', key: 'record' },
          { label: 'Previous Value', key: 'before' }, { label: 'New Value', key: 'after' }
        ]} />
      </Card>
    </>
  )
}

export function ServiceTypes() {
  const s = useStore()
  return (
    <>
      <PageHeader title="Service Types"><button className="btn red" onClick={() => toast('Service types synced with konnect (simulated)')}>Sync Service Types</button></PageHeader>
      <Card title="Service Types">
        <DataTable rows={s.serviceTypes} columns={[
          { label: 'Name', key: 'name' }, { label: 'Konnect Service Type ID', key: 'konnectId' },
          { label: 'Status', render: (x) => <Badge>{statusEn(x.status)}</Badge> }
        ]} />
      </Card>
    </>
  )
}

export function ExpenseList() {
  const s = useStore()
  const [tab, setTab] = useState('Expenses')
  const kind = tab === 'Expenses' ? 'Gasto' : 'Ingreso'
  const { edit, setEdit, save } = useCrud('expenseCategories', 'Lista de gastos/ingresos', 'Concepto', 'Item saved')
  return (
    <>
      <h1 className="h-page">Expense/Income List</h1>
      <Card>
        <div className="row between">
          <Tabs tabs={['Expenses', 'Income']} value={tab} onChange={setTab} />
          <button className="btn red sm" onClick={() => setEdit({ kind, name: '', description: '', status: 'Active' })}>Create</button>
        </div>
        <DataTable rows={s.expenseCategories.filter((c) => c.kind === kind)} columns={[
          { label: 'Name', key: 'name' }, { label: 'Description', key: 'description' }, { label: 'Status', render: (c) => <Badge>{statusEn(c.status)}</Badge> },
          { label: 'Created At', render: (c) => fmtDateTime(c.createdAt) },
          { label: '', render: (c) => <EditButton title="Edit" onClick={() => setEdit(c)} /> }
        ]} />
      </Card>
      {edit && <EditModal en title={`${edit.id ? 'Edit' : 'Create'} ${edit.kind === 'Gasto' ? 'expense' : 'income'}`} value={edit} onClose={() => setEdit(null)} onSave={save} fields={[
        { key: 'name', label: 'Name', required: true }, { key: 'description', label: 'Description' },
        { key: 'status', label: 'Status', type: 'switch', values: ['Active', 'Inactive'] }
      ]} />}
    </>
  )
}

export function AccountingSync() {
  const s = useStore()
  const rows = s.accounting.filter((a) => a.status !== 'Enviado')
  const sync = () => {
    if (!rows.length) { toast('No pending entries'); return }
    setState((st) => ({ accounting: st.accounting.map((a) => a.status !== 'Enviado' ? { ...a, status: 'Enviado', retries: a.retries + 1 } : a) }),
      { module: 'Reporte Contable', action: 'Asientos enviados a konnect', record: `${rows.length} asientos` })
    toast(`${rows.length} entries sent to konnect (simulated)`)
  }
  return (
    <>
      <PageHeader title="Accounting Report Sync" subtitle="Accounting entries of fiscal documents not yet sent to Konnect (pending or failed).">
        <button className="btn red" onClick={sync}>Sync with Konnect</button>
      </PageHeader>
      <Card title="Pending accounting entries">
        <DataTable rows={rows} columns={[
          { label: 'Shipment', key: 'shipment' }, { label: 'Document', key: 'doc' }, { label: 'Entry Type', key: 'kind' },
          { label: 'Customer', render: (a) => <div>{a.client}<small className="block muted">{a.clientDoc}</small></div> },
          { label: 'Amount', render: (a) => money(a.amount) }, { label: 'Issue Date', render: (a) => fmtDateTime(a.at) },
          { label: 'Status', render: (a) => <Badge>{statusEn(a.status)}</Badge> }, { label: 'Retries', key: 'retries' }, { label: 'Last Error', key: 'error' }
        ]} />
      </Card>
    </>
  )
}
