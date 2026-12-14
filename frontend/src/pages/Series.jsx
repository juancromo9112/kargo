import { useState } from 'react'
import { useStore, setState, uid } from '../data/store.js'
import { Card, DataTable, Field, Select, Badge, Modal, Switch, toast, EditButton } from '../components/ui.jsx'

const DOCS = ['Boleta', 'Factura', 'Manifiesto', 'GRT', 'Nota de crédito']

export default function Series() {
  const s = useStore()
  const [city, setCity] = useState('')
  const [branch, setBranch] = useState('')
  const [applied, setApplied] = useState(null)
  const [edit, setEdit] = useState(null)
  const branches = s.branches.filter((b) => !city || b.cityId === city)
  const rows = applied ? s.series.filter((x) => x.branchId === applied) : []

  const save = () => {
    if (!/^[A-Z0-9]{3,6}$/.test(edit.serie)) { toast('La serie debe tener de 3 a 6 letras o números en mayúscula', 'err'); return }
    if (!(+edit.next >= 1)) { toast('El correlativo debe ser 1 o mayor', 'err'); return }
    const isNew = !edit.id
    const row = { ...edit, id: edit.id || uid(), next: +edit.next }
    setState((st) => ({ series: isNew ? [...st.series, row] : st.series.map((x) => x.id === row.id ? row : x) }),
      { module: 'Series y Correlativos', action: isNew ? 'Serie creada' : 'Serie actualizada', record: `Series(${row.serie})`, after: `${row.docType} ${row.serie}-${row.next}` })
    toast('Serie guardada')
    setEdit(null)
  }

  return (
    <>
      <h1 className="h-page">Series y Correlativos</h1>
      <Card title="Configuración De La Sucursal">
        <form className="filters" onSubmit={(e) => { e.preventDefault(); if (!branch) { toast('Selecciona una agencia', 'err'); return } setApplied(branch) }}>
          <Field label="Ciudad"><Select value={city} onChange={(v) => { setCity(v); setBranch('') }} options={s.cities.map((c) => ({ value: c.id, label: c.name }))} /></Field>
          <Field label="Agencia"><Select value={branch} onChange={setBranch} options={branches.map((b) => ({ value: b.id, label: b.name }))} /></Field>
          <button className="btn red" type="submit">Buscar</button>
        </form>
      </Card>
      {applied && (
        <Card title={s.branches.find((b) => b.id === applied)?.name} actions={<button className="btn red sm" onClick={() => setEdit({ branchId: applied, docType: 'Boleta', serie: '', next: 1, active: true })}>+ Agregar serie</button>}>
          <DataTable rows={rows} columns={[
            { label: 'Documento', key: 'docType' },
            { label: 'Serie', key: 'serie' },
            { label: 'Siguiente correlativo', key: 'next' },
            { label: 'Próximo número', render: (x) => x.docType === 'Manifiesto' ? `${x.serie}-${String(x.next).padStart(10, '0')}` : `${x.serie}-${x.next}` },
            { label: 'Estado', render: (x) => <Badge>{x.active ? 'Activo' : 'Inactivo'}</Badge> },
            { label: 'Acciones', render: (x) => <EditButton onClick={() => setEdit({ ...x })} /> }
          ]} />
        </Card>
      )}
      {edit && (
        <Modal title={edit.id ? 'Editar serie' : 'Nueva serie'} onClose={() => setEdit(null)} footer={<>
          <button className="btn ghost" onClick={() => setEdit(null)}>Cancelar</button>
          <button className="btn red" onClick={save}>Guardar</button>
        </>}>
          <div className="grid2">
            <Field label="Documento" required><Select value={edit.docType} onChange={(v) => setEdit({ ...edit, docType: v })} options={DOCS} placeholder={null} /></Field>
            <Field label="Serie" required><input value={edit.serie} onChange={(e) => setEdit({ ...edit, serie: e.target.value.toUpperCase() })} placeholder="BB01" /></Field>
            <Field label="Siguiente correlativo" required><input type="number" min="1" value={edit.next} onChange={(e) => setEdit({ ...edit, next: e.target.value })} /></Field>
            <Field label="Estado"><Switch checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label={edit.active ? 'Activo' : 'Inactivo'} /></Field>
          </div>
        </Modal>
      )}
    </>
  )
}
