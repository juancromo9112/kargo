import { useEffect, useState } from 'react'
import { useStore, setState, getState, branchName } from '../data/store.js'
import { konnectOn, norm, refreshFleet } from '../data/konnect.js'
import { allDrivers, plateKey } from '../data/fleet.js'
import { Card, DataTable, Field, Select, Switch, toast, EditButton, DeleteButton } from '../components/ui.jsx'
import { EditModal, useCrud } from './Admin.jsx'

const branchOpts = (s, current) => s.branches.filter((b) => b.status === 'Active' || b.id === current).map((b) => ({ value: b.id, label: b.name }))
const STATUS = { key: 'status', label: 'Estado', type: 'switch', values: ['Active', 'Inactive'] }

// Activar / inactivar y eliminar, iguales en las dos secciones. Los manifiestos guardan su propia copia de los datos
function useRowActions(collection, module, label) {
  const toggle = (r) => {
    const status = r.status === 'Active' ? 'Inactive' : 'Active'
    setState((st) => ({ [collection]: st[collection].map((x) => x.id === r.id ? { ...x, status, updatedAt: new Date().toISOString() } : x) }),
      { module, action: `${label} ${status === 'Active' ? 'activado' : 'inactivado'}`, record: `${label}(${r.name})`, before: r.status, after: status })
  }
  const remove = (r) => {
    if (!confirm(`¿Eliminar ${r.name}? Los manifiestos ya creados no cambian.`)) return
    setState((st) => ({ [collection]: st[collection].filter((x) => x.id !== r.id) }), { module, action: `${label} eliminado`, record: `${label}(${r.name})` })
    toast(`${label} eliminado`)
  }
  return { toggle, remove }
}

const StatusSwitch = ({ row, onChange }) => <Switch checked={row.status === 'Active'} onChange={onChange} label={row.status === 'Active' ? 'Activo' : 'Inactivo'} />

export function Drivers() {
  const s = useStore()
  const [q, setQ] = useState('')
  const [branch, setBranch] = useState('')
  const [syncing, setSyncing] = useState(false)
  const { edit, setEdit, save } = useCrud('drivers', 'Conductores', 'Conductor')
  const { toggle, remove } = useRowActions('drivers', 'Conductores', 'Conductor')
  const linked = konnectOn(s)
  const sync = async (quiet) => {
    if (!konnectOn(getState())) return
    setSyncing(true)
    try { await refreshFleet(); if (!quiet) toast(`${(getState().konnectDrivers || []).length} conductores de konnect`) }
    catch (e) { if (!quiet) toast(`No se pudo sincronizar: ${e.message}`, 'err') } finally { setSyncing(false) }
  }
  useEffect(() => { sync(true) }, [])
  const rows = allDrivers(s, true).filter((d) => (!branch || d.branchId === branch) && (!q || [d.name, d.doc, d.license].some((v) => norm(v).includes(norm(q)))))
  const submit = (v) => {
    const r = { ...v, name: v.name.trim().toUpperCase(), doc: v.doc.trim(), license: v.license.trim().toUpperCase(), category: v.category.trim().toUpperCase(), phone: v.phone.trim() }
    if (!/^(\d{8}|[A-Za-z0-9]{9,12})$/.test(r.doc)) { toast('El documento debe ser un DNI de 8 dígitos o un carnet de extranjería', 'err'); return }
    const others = allDrivers(getState(), true).filter((d) => d.id !== r.id)
    if (others.some((d) => d.doc === r.doc)) { toast('Ya existe un conductor con ese documento', 'err'); return }
    if (others.some((d) => plateKey(d.license) === plateKey(r.license))) { toast('Ya existe un conductor con esa licencia', 'err'); return }
    save(r)
  }
  return (
    <>
      <h1 className="h-page">Conductores</h1>
      <Card>
        <div className="filters">
          <Field label="Buscar"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, documento o licencia" /></Field>
          <Field label="Agencia"><Select value={branch} onChange={setBranch} options={branchOpts(s)} placeholder="Todas" /></Field>
          <div className="filters-actions">
            {linked && <button className="btn ghost" onClick={() => sync()} disabled={syncing}>{syncing ? 'Sincronizando…' : 'Sincronizar Conductores'}</button>}
            <button className="btn red" onClick={() => setEdit({ name: '', doc: '', license: '', category: '', phone: '', branchId: '', status: 'Active' })}>Crear nuevo conductor</button>
          </div>
        </div>
      </Card>
      <Card>
        <DataTable rows={rows} rowKey={(d) => d.id} empty="No hay conductores" columns={[
          { label: 'Conductor', render: (d) => <>{d.name}{d.konnect && <span className="tag-konnect" title="Empleado regular de konnect: se edita allá">konnect</span>}</> },
          { label: 'Documento', render: (d) => d.doc || '-' },
          { label: 'Licencia', render: (d) => d.license || '-' },
          { label: 'Categoría', render: (d) => d.category || '-' },
          { label: 'Teléfono', render: (d) => d.phone || '-' },
          { label: 'Agencia', render: (d) => branchName(s, d.branchId) || d.sucursal || '-' },
          { label: 'Estado', render: (d) => d.konnect ? 'Activo' : <StatusSwitch row={d} onChange={() => toggle(d)} /> },
          { label: 'Acciones', render: (d) => d.konnect ? '-' : <span className="row-actions filled"><EditButton onClick={() => setEdit(d)} /><DeleteButton onClick={() => remove(d)} /></span> }
        ]} />
      </Card>
      {edit && <EditModal title={edit.id ? 'Editar conductor' : 'Crear nuevo conductor'} value={edit} onClose={() => setEdit(null)} onSave={submit} fields={[
        { key: 'name', label: 'Nombre completo', required: true }, { key: 'doc', label: 'DNI / Carnet de extranjería', required: true },
        { key: 'license', label: 'N° de licencia', required: true }, { key: 'category', label: 'Categoría de licencia' },
        { key: 'phone', label: 'Teléfono' }, { key: 'branchId', label: 'Agencia', options: branchOpts(s, edit.branchId), required: true }, STATUS
      ]} />}
    </>
  )
}

export function CargoVehicles() {
  const s = useStore()
  const [q, setQ] = useState('')
  const [branch, setBranch] = useState('')
  const { edit, setEdit, save } = useCrud('cargoVehicles', 'Vehículos Cargueros', 'Vehículo')
  const { toggle, remove } = useRowActions('cargoVehicles', 'Vehículos Cargueros', 'Vehículo')
  const rows = [...s.cargoVehicles].sort((a, b) => a.plate.localeCompare(b.plate))
    .filter((v) => (!branch || v.branchId === branch) && (!q || plateKey(v.plate).includes(plateKey(q)) || [v.brand, v.model].some((x) => norm(x).includes(norm(q)))))
  const submit = (v) => {
    const plate = v.plate.trim().toUpperCase()
    if (!/^[A-Z0-9]{2,4}-?[A-Z0-9]{2,4}$/.test(plate) || plateKey(plate).length < 6) { toast('La placa no es válida (ejemplo: ABC-123)', 'err'); return }
    if (getState().cargoVehicles.some((x) => x.id !== v.id && plateKey(x.plate) === plateKey(plate))) { toast('Ya existe un vehículo con esa placa', 'err'); return }
    if (v.capacity !== '' && !(Number(v.capacity) > 0)) { toast('La capacidad debe ser mayor que 0', 'err'); return }
    save({ ...v, plate, name: plate, brand: v.brand.trim().toUpperCase(), model: v.model.trim().toUpperCase(), permit: v.permit.trim().toUpperCase() })
  }
  return (
    <>
      <h1 className="h-page">Vehículos Cargueros</h1>
      <Card>
        <div className="filters">
          <Field label="Buscar"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Placa, marca o modelo" /></Field>
          <Field label="Agencia"><Select value={branch} onChange={setBranch} options={branchOpts(s)} placeholder="Todas" /></Field>
          <div className="filters-actions">
            <button className="btn red" onClick={() => setEdit({ plate: '', brand: '', model: '', capacity: '', permit: '', branchId: '', status: 'Active' })}>Crear nuevo vehículo</button>
          </div>
        </div>
      </Card>
      <Card>
        <DataTable rows={rows} rowKey={(v) => v.id} empty="No hay vehículos cargueros" columns={[
          { label: 'Placa', key: 'plate' }, { label: 'Marca', render: (v) => v.brand || '-' }, { label: 'Modelo', render: (v) => v.model || '-' },
          { label: 'Capacidad (kg)', render: (v) => v.capacity ? Number(v.capacity).toLocaleString('es-PE') : '-' },
          { label: 'Permiso de circulación', render: (v) => v.permit || '-' },
          { label: 'Agencia', render: (v) => branchName(s, v.branchId) || '-' },
          { label: 'Estado', render: (v) => <StatusSwitch row={v} onChange={() => toggle(v)} /> },
          { label: 'Acciones', render: (v) => <span className="row-actions filled"><EditButton onClick={() => setEdit(v)} /><DeleteButton onClick={() => remove(v)} /></span> }
        ]} />
      </Card>
      {edit && <EditModal title={edit.id ? 'Editar vehículo carguero' : 'Crear nuevo vehículo carguero'} value={edit} onClose={() => setEdit(null)} onSave={submit} fields={[
        { key: 'plate', label: 'Placa', required: true }, { key: 'brand', label: 'Marca', required: true }, { key: 'model', label: 'Modelo' },
        { key: 'capacity', label: 'Capacidad (kg)', type: 'number' }, { key: 'permit', label: 'Permiso de circulación' },
        { key: 'branchId', label: 'Agencia', options: branchOpts(s, edit.branchId), required: true }, STATUS
      ]} />}
    </>
  )
}
