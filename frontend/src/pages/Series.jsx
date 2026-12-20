import { useState } from 'react'
import { useStore, setState, uid } from '../data/store.js'
import { Card, Field, Select, Modal, toast, EditButton, DeleteButton } from '../components/ui.jsx'

/*
  Series y Correlativos, como en el sistema real: al elegir ciudad y sucursal se muestra
  una tabla por «Grupo de impresoras». Cada fila es un tipo de documento del grupo, con su
  rango (inicio/final), su serie («Tipo de código»), el siguiente número y los usuarios
  asociados. Al emitir, se usa la serie del grupo que tiene al usuario conectado
  (ver takeCorrelative en data/store.js).
*/
// value = cómo se guarda (los envíos ya usan «Boleta»); label = cómo se muestra
const DOCS = [
  { value: 'Factura', label: 'Factura' },
  { value: 'Boleta', label: 'Recibo' },
  { value: 'GRE', label: 'GRE' },
  { value: 'Nota de crédito factura', label: 'Nota de Crédito Factura' },
  { value: 'Nota de crédito boleta', label: 'Nota Crédito Boleta' },
  { value: 'GRT', label: 'GRT' },
  { value: 'Manifiesto', label: 'Manifiesto' },
  { value: 'Vale de gastos', label: 'Vale de Gastos' }
]
const docLabel = (v) => DOCS.find((d) => d.value === v)?.label || v
const withDefaults = (x) => ({ group: 'Principal', start: 1, end: 99999999, userIds: [], ...x })

const CHECK = <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
const UNDO = <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>

export default function Series() {
  const s = useStore()
  const [city, setCity] = useState('')
  const [branch, setBranch] = useState('')
  const [applied, setApplied] = useState(null)
  const [drafts, setDrafts] = useState({}) // id → fila en edición (las nuevas tienen id «new-…»)
  const [usersOf, setUsersOf] = useState(null) // id de la fila cuyos usuarios se eligen
  const [find, setFind] = useState('')
  const branches = s.branches.filter((b) => !city || b.cityId === city)
  const saved = applied ? s.series.filter((x) => x.branchId === applied).map(withDefaults) : []
  const fresh = Object.values(drafts).filter((d) => d.id.startsWith('new-'))
  const rows = [...saved, ...fresh]
  // Buscador: serie, grupo de impresoras, tipo de documento o usuario asociado (las filas en edición siempre se ven)
  const term = find.trim().toLowerCase()
  const userText = (ids) => (ids || []).map((id) => s.users.find((u) => u.id === id)).filter(Boolean).map((u) => `${u.name} ${u.username}`).join(' ')
  const shown = !term ? rows : rows.filter((x) => drafts[x.id] ||
    [x.serie, x.group, docLabel(x.docType), x.docType, userText(x.userIds)].some((v) => String(v || '').toLowerCase().includes(term)))
  const lastGroup = rows.length ? rows[rows.length - 1].group : ''

  const edit = (x) => setDrafts((d) => ({ ...d, [x.id]: { ...x } }))
  const patch = (id, p) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...p } }))
  const drop = (id) => setDrafts((d) => { const n = { ...d }; delete n[id]; return n })
  const add = () => {
    const used = rows.filter((r) => r.group === lastGroup).map((r) => r.docType)
    const id = `new-${uid()}`
    const docType = (DOCS.find((x) => !used.includes(x.value)) || DOCS[0]).value
    setDrafts((d) => ({ ...d, [id]: withDefaults({ id, branchId: applied, group: lastGroup, docType, serie: '', next: 1, active: true }) }))
  }

  const save = (id) => {
    const r = drafts[id]
    const start = +r.start, end = +r.end, next = +r.next
    const group = String(r.group || '').trim()
    if (!group) { toast('Indica el nombre del grupo de impresoras', 'err'); return }
    if (!/^[A-Z0-9]{3,6}$/.test(r.serie)) { toast('El tipo de código debe tener de 3 a 6 letras mayúsculas o números', 'err'); return }
    if (!(start >= 1) || !(end >= start)) { toast('El número final debe ser mayor o igual al de inicio', 'err'); return }
    if (!(next >= start && next <= end + 1)) { toast(`El siguiente número debe estar entre ${start} y ${end}`, 'err'); return }
    if (s.series.some((x) => x.branchId === applied && x.serie === r.serie && x.id !== id)) { toast(`La serie ${r.serie} ya existe en esta sucursal`, 'err'); return }
    if (saved.some((x) => x.id !== id && x.group === group && x.docType === r.docType)) { toast(`El grupo ${group} ya tiene ${docLabel(r.docType)}`, 'err'); return }
    const isNew = id.startsWith('new-')
    const row = { ...r, id: isNew ? uid() : id, group, start, end, next }
    setState((st) => ({ series: isNew ? [...st.series, row] : st.series.map((x) => x.id === id ? row : x) }),
      { module: 'Series y Correlativos', action: isNew ? 'Serie creada' : 'Serie actualizada', record: `Series(${row.serie})`, after: `${group} · ${docLabel(row.docType)} ${row.serie} ${start}-${end} · siguiente ${next}` })
    drop(id)
    toast('Serie guardada')
  }

  const remove = (x) => {
    if (x.id.startsWith('new-')) { drop(x.id); return }
    if (!confirm(`¿Eliminar la serie ${x.serie} (${docLabel(x.docType)}) del grupo ${x.group}?`)) return
    setState((st) => ({ series: st.series.filter((y) => y.id !== x.id) }),
      { module: 'Series y Correlativos', action: 'Serie eliminada', record: `Series(${x.serie})`, before: `${x.group} · ${docLabel(x.docType)} · siguiente ${x.next}` })
    drop(x.id)
  }

  const saveUsers = (id, userIds) => {
    if (drafts[id]) patch(id, { userIds })
    if (!id.startsWith('new-')) {
      const x = s.series.find((y) => y.id === id)
      setState((st) => ({ series: st.series.map((y) => y.id === id ? { ...y, userIds } : y) }),
        { module: 'Series y Correlativos', action: 'Usuarios de la serie actualizados', record: `Series(${x?.serie})`, after: `${userIds.length} usuarios` })
    }
    setUsersOf(null)
  }

  return (
    <>
      <h1 className="h-page">Series and Correlatives</h1>
      <Card title="Branch Configuration">
        <form className="filters" onSubmit={(e) => { e.preventDefault(); if (!branch) { toast('Select a branch', 'err'); return } setDrafts({}); setApplied(branch) }}>
          <Field label="City"><Select value={city} onChange={(v) => { setCity(v); setBranch('') }} options={s.cities.map((c) => ({ value: c.id, label: c.name }))} /></Field>
          <Field label="Branch"><Select value={branch} onChange={setBranch} options={branches.map((b) => ({ value: b.id, label: b.name }))} /></Field>
          <button className="btn orange" type="submit">Search</button>
          {applied && <div className="filters-actions"><Field label="Buscar"><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Serie, usuario, grupo o documento" /></Field></div>}
        </form>
      </Card>
      {applied && (
        <Card title={s.branches.find((b) => b.id === applied)?.name} actions={<button className="btn orange sm" onClick={add}>+ Agregar documento</button>}>
          <div className="table-wrap">
            <table className="tbl sc-tbl">
              <thead><tr>
                <th>Grupo De Impresoras</th><th>Tipo De Documento</th><th>Número De Inicio</th><th>Número Final</th>
                <th>Tipo De Código</th><th>Siguiente Número</th><th>Usuarios</th><th />
              </tr></thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan="8" className="empty">{rows.length ? 'Ninguna serie coincide con la búsqueda.' : 'Sin series. Usa «+ Agregar documento» para crear el primer grupo.'}</td></tr>}
                {shown.map((x) => {
                  const d = drafts[x.id]
                  const v = d || x
                  const ro = !d
                  const isNew = x.id.startsWith('new-')
                  return (
                    <tr key={x.id} className={d ? 'sc-editing' : ''}>
                      <td><input value={v.group} readOnly={ro} onChange={(e) => patch(x.id, { group: e.target.value })} placeholder="Nombre del grupo" /></td>
                      <td><select value={v.docType} disabled={!isNew} onChange={(e) => patch(x.id, { docType: e.target.value })}>
                        {DOCS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        {!DOCS.some((o) => o.value === v.docType) && <option value={v.docType}>{v.docType}</option>}
                      </select></td>
                      <td><input type="number" min="1" value={v.start} readOnly={ro} onChange={(e) => patch(x.id, { start: e.target.value })} /></td>
                      <td><input type="number" min="1" value={v.end} readOnly={ro} onChange={(e) => patch(x.id, { end: e.target.value })} /></td>
                      <td><input value={v.serie} readOnly={ro} onChange={(e) => patch(x.id, { serie: e.target.value.toUpperCase() })} placeholder="BB01" /></td>
                      <td><input type="number" min="1" value={v.next} readOnly={ro} onChange={(e) => patch(x.id, { next: e.target.value })} /></td>
                      <td><button type="button" className="sc-users" onClick={() => setUsersOf(x.id)} title="Elegir usuarios asociados">{v.userIds.length} Users</button></td>
                      <td><span className="row-actions">
                        <DeleteButton onClick={() => remove(x)} title={isNew ? 'Quitar' : 'Eliminar'} />
                        {d
                          ? <>
                              <button type="button" className="icon-action edit" onClick={() => save(x.id)} title="Guardar" aria-label="Guardar">{CHECK}</button>
                              {!isNew && <button type="button" className="icon-action" onClick={() => drop(x.id)} title="Cancelar" aria-label="Cancelar">{UNDO}</button>}
                            </>
                          : <EditButton onClick={() => edit(x)} />}
                      </span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="muted sc-note">Cada grupo de impresoras reúne los documentos que emite un puesto o caja. Al emitir, se usa la serie del grupo donde está el usuario; si el usuario no está en ningún grupo, la de un grupo sin usuarios.</p>
        </Card>
      )}
      {usersOf && (() => {
        const r = drafts[usersOf] || rows.find((x) => x.id === usersOf)
        return <UsersModal row={r} users={s.users} branches={s.branches} branchId={applied} onClose={() => setUsersOf(null)} onSave={(ids) => saveUsers(usersOf, ids)} />
      })()}
    </>
  )
}

function UsersModal({ row, users, branches, branchId, onClose, onSave }) {
  const [sel, setSel] = useState(row.userIds)
  const [q, setQ] = useState('')
  const bName = (id) => branches.find((b) => b.id === id)?.name || '-'
  const list = [...users]
    .sort((a, b) => (b.branchId === branchId) - (a.branchId === branchId) || a.name.localeCompare(b.name))
    .filter((u) => !q || `${u.name} ${u.username}`.toLowerCase().includes(q.toLowerCase()))
  const toggle = (id) => setSel((x) => x.includes(id) ? x.filter((y) => y !== id) : [...x, id])
  return (
    <Modal width={620} footerCenter title={`Usuarios · ${row.group || 'Grupo'} · ${docLabel(row.docType)}`} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancelar</button>
      <button className="btn orange" onClick={() => onSave(sel)}>Guardar ({sel.length})</button>
    </>}>
      <Field label="Buscar"><input value={q} onChange={(e) => setQ(e.target.value)} /></Field>
      <div className="row between sc-users-bar">
        <button type="button" className="link" onClick={() => setSel(list.map((u) => u.id))}>Seleccionar todos</button>
        <button type="button" className="link" onClick={() => setSel([])}>Quitar todos</button>
      </div>
      <div className="sc-users-list">
        {list.map((u) => (
          <label key={u.id} className="check">
            <input type="checkbox" checked={sel.includes(u.id)} onChange={() => toggle(u.id)} />
            <span>{u.name} <small className="muted">({u.username} · {bName(u.branchId)})</small></span>
          </label>
        ))}
      </div>
    </Modal>
  )
}
