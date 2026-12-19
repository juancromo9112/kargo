import { useState } from 'react'
import { useStore, setState, uid } from '../data/store.js'
import { Card, DataTable, Field, Select, Badge, Modal, Switch, toast, EditButton } from '../components/ui.jsx'

const DOCS = ['Boleta', 'Factura', 'Manifiesto', 'GRT', 'Nota de crédito']
// Tipos guardados en español; se muestran en inglés (Boleta y Factura son nombres propios de SUNAT)
const docEn = (d) => ({ Manifiesto: 'Manifest', 'Nota de crédito': 'Credit note' }[d] || d)

export default function Series() {
  const s = useStore()
  const [city, setCity] = useState('')
  const [branch, setBranch] = useState('')
  const [applied, setApplied] = useState(null)
  const [edit, setEdit] = useState(null)
  const branches = s.branches.filter((b) => !city || b.cityId === city)
  const rows = applied ? s.series.filter((x) => x.branchId === applied) : []

  const save = () => {
    if (!/^[A-Z0-9]{3,6}$/.test(edit.serie)) { toast('The series must have 3 to 6 uppercase letters or numbers', 'err'); return }
    if (!(+edit.next >= 1)) { toast('The correlative must be 1 or greater', 'err'); return }
    const isNew = !edit.id
    const row = { ...edit, id: edit.id || uid(), next: +edit.next }
    setState((st) => ({ series: isNew ? [...st.series, row] : st.series.map((x) => x.id === row.id ? row : x) }),
      { module: 'Series y Correlativos', action: isNew ? 'Serie creada' : 'Serie actualizada', record: `Series(${row.serie})`, after: `${row.docType} ${row.serie}-${row.next}` })
    toast('Series saved')
    setEdit(null)
  }

  return (
    <>
      <h1 className="h-page">Series and Correlatives</h1>
      <Card title="Branch Configuration">
        <form className="filters" onSubmit={(e) => { e.preventDefault(); if (!branch) { toast('Select a branch', 'err'); return } setApplied(branch) }}>
          <Field label="City"><Select value={city} onChange={(v) => { setCity(v); setBranch('') }} options={s.cities.map((c) => ({ value: c.id, label: c.name }))} /></Field>
          <Field label="Branch"><Select value={branch} onChange={setBranch} options={branches.map((b) => ({ value: b.id, label: b.name }))} /></Field>
          <button className="btn red" type="submit">Search</button>
        </form>
      </Card>
      {applied && (
        <Card title={s.branches.find((b) => b.id === applied)?.name} actions={<button className="btn red sm" onClick={() => setEdit({ branchId: applied, docType: 'Boleta', serie: '', next: 1, active: true })}>+ Add series</button>}>
          <DataTable rows={rows} columns={[
            { label: 'Document', render: (x) => docEn(x.docType) },
            { label: 'Series', key: 'serie' },
            { label: 'Next correlative', key: 'next' },
            { label: 'Next number', render: (x) => x.docType === 'Manifiesto' ? `${x.serie}-${String(x.next).padStart(10, '0')}` : `${x.serie}-${x.next}` },
            { label: 'Status', render: (x) => <Badge>{x.active ? 'Active' : 'Inactive'}</Badge> },
            { label: 'Actions', render: (x) => <EditButton title="Edit" onClick={() => setEdit({ ...x })} /> }
          ]} />
        </Card>
      )}
      {edit && (
        <Modal title={edit.id ? 'Edit series' : 'New series'} onClose={() => setEdit(null)} footer={<>
          <button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button>
          <button className="btn red" onClick={save}>Save</button>
        </>}>
          <div className="grid2">
            <Field label="Document" required><Select value={edit.docType} onChange={(v) => setEdit({ ...edit, docType: v })} options={DOCS.map((d) => ({ value: d, label: docEn(d) }))} placeholder={null} /></Field>
            <Field label="Series" required><input value={edit.serie} onChange={(e) => setEdit({ ...edit, serie: e.target.value.toUpperCase() })} placeholder="BB01" /></Field>
            <Field label="Next correlative" required><input type="number" min="1" value={edit.next} onChange={(e) => setEdit({ ...edit, next: e.target.value })} /></Field>
            <Field label="Status"><Switch checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label={edit.active ? 'Active' : 'Inactive'} /></Field>
          </div>
        </Modal>
      )}
    </>
  )
}
