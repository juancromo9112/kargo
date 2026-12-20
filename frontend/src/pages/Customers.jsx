import { useState } from 'react'
import { useStore, setState, fmtDateTime, customerKey } from '../data/store.js'
import { ID_TYPES } from '../data/seed.js'
import { Card, DataTable, Field, Select, Modal, toast, EditButton, DeleteButton } from '../components/ui.jsx'

/*
  Configuración › Clientes (como en konnect): fichas guardadas por documento.
  Se llenan solas al crear encomiendas; al repetir un documento en Envíos, nombre y teléfono se completan desde aquí.
*/
const DOC_LEN = { DNI: 8, RUC: 11 }
const digits = (v) => v.replace(/\D/g, '')
const EMPTY = { idType: 'DNI', doc: '', name: '', phone: '', address: '' }

function CustomerModal({ initial, onClose, customers }) {
  const [f, setF] = useState(initial || EMPTY)
  const len = DOC_LEN[f.idType]
  const set = (patch) => setF({ ...f, ...patch })
  const save = () => {
    const c = { ...f, doc: f.doc.trim(), name: f.name.trim(), phone: f.phone.trim(), address: (f.address || '').trim() }
    if (!c.doc) return toast('Ingresa el número de documento', 'err')
    if (len && c.doc.length !== len) return toast(`El ${c.idType} debe tener ${len} dígitos`, 'err')
    if (!c.name) return toast('Ingresa el nombre', 'err')
    if (c.phone && !/^\d{9}$/.test(c.phone)) return toast('El teléfono debe tener 9 dígitos', 'err')
    if (customers.some((x) => x.id !== c.id && customerKey(x) === customerKey(c))) return toast(`Ya existe un cliente con ${c.idType} ${c.doc}`, 'err')
    const now = new Date().toISOString()
    setState((s) => ({
      customers: c.id
        ? s.customers.map((x) => x.id === c.id ? { ...x, ...c } : x)
        : [{ ...c, id: `cu-${Math.random().toString(36).slice(2, 10)}`, shipments: 0, lastAt: null, createdAt: now }, ...(s.customers || [])]
    }), { module: 'Clientes', action: c.id ? 'Cliente editado' : 'Cliente creado', record: `Customer(${c.idType} ${c.doc})`, after: `${c.name}, ${c.phone || 'sin teléfono'}` })
    toast(c.id ? 'Cliente actualizado' : 'Cliente creado')
    onClose()
  }
  return (
    <Modal title={initial ? 'Editar cliente' : 'Nuevo cliente'} onClose={onClose} footerCenter footer={<>
      <button className="btn ghost" onClick={onClose}>Cancelar</button>
      <button className="btn orange" onClick={save}>Guardar</button>
    </>}>
      <div className="grid2">
        <Field label="Tipo ID" required><Select value={f.idType} onChange={(v) => set({ idType: v, doc: '' })} options={ID_TYPES} placeholder={null} search={false} /></Field>
        <Field label="N° Documento" required>
          <input value={f.doc} inputMode={len ? 'numeric' : 'text'} maxLength={len || 12} onChange={(e) => set({ doc: len ? digits(e.target.value) : e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Nombre completo" required><input value={f.name} onChange={(e) => set({ name: e.target.value.toUpperCase() })} /></Field>
        <Field label="Teléfono"><input value={f.phone} inputMode="tel" maxLength={9} onChange={(e) => set({ phone: digits(e.target.value) })} /></Field>
      </div>
      <Field label="Dirección"><input value={f.address || ''} onChange={(e) => set({ address: e.target.value })} /></Field>
    </Modal>
  )
}

export default function Customers() {
  const s = useStore()
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState(null) // null | 'new' | cliente
  const list = s.customers || []
  const term = q.trim().toLowerCase()
  const rows = list
    .filter((c) => !term || [c.doc, c.name, c.phone, c.idType].some((v) => String(v || '').toLowerCase().includes(term)))
    .sort((a, b) => String(b.lastAt || b.createdAt).localeCompare(String(a.lastAt || a.createdAt)))

  const remove = (c) => {
    if (!window.confirm(`¿Eliminar al cliente ${c.name} (${c.idType} ${c.doc})? Sus encomiendas no se modifican.`)) return
    setState((st) => ({ customers: st.customers.filter((x) => x.id !== c.id) }), { module: 'Clientes', action: 'Cliente eliminado', record: `Customer(${c.idType} ${c.doc})`, before: c.name })
    toast('Cliente eliminado')
  }

  return (
    <>
      <h1 className="h-page">Clientes</h1>
      <Card>
        <div className="row between cu-bar">
          <input type="search" className="cu-search" placeholder="Buscar por documento, nombre o teléfono" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn orange" onClick={() => setEdit('new')}>+ Nuevo cliente</button>
        </div>
        <DataTable rows={rows} empty={term ? 'Ningún cliente coincide con la búsqueda' : 'Aún no hay clientes. Se agregan solos al crear encomiendas.'} columns={[
          { label: 'Tipo ID', key: 'idType' },
          { label: 'N° Documento', render: (c) => <b>{c.doc}</b> },
          { label: 'Nombre', key: 'name' },
          { label: 'Teléfono', render: (c) => c.phone || '-' },
          { label: 'Envíos', render: (c) => c.shipments || 0 },
          { label: 'Último envío', render: (c) => c.lastAt ? fmtDateTime(c.lastAt) : '-' },
          { label: '', render: (c) => <div className="row-actions filled"><EditButton onClick={() => setEdit(c)} /><DeleteButton onClick={() => remove(c)} /></div> }
        ]} />
      </Card>
      {edit && <CustomerModal initial={edit === 'new' ? null : edit} customers={list} onClose={() => setEdit(null)} />}
    </>
  )
}
