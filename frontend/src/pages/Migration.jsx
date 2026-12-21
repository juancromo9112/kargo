/*
  Migración: importa desde un Excel o CSV las encomiendas que un operador tenía pendientes de entregar
  en su sistema anterior, y las entrega aquí igual que en Depósito (pagadas y por pagar).
  Formato del archivo: data/migration.js › COLUMNS (plantilla descargable desde la página).
*/
import { useRef, useState } from 'react'
import { useStore, setState, getState, money, uid, can } from '../data/store.js'
import { COLUMNS, analyze, downloadTemplate, readRows } from '../data/migration.js'
import { DataTable, Modal, PageHeader, downloadCsv, toast } from '../components/ui.jsx'
import DeliveryDesk from '../components/DeliveryDesk.jsx'

// Íconos (trazos 24x24) del modal de importación
const ICO_UPLOAD = 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12'
const ICO_DOWNLOAD = 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3'
const ICO_FILE = 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5'
const ICO_X = 'M18 6 6 18M6 6l12 12'
const ICO_ROWS = 'M3 6h18M3 12h18M3 18h18'
const ICO_SEP = 'M9 4 7 20M17 4l-2 16M4 9h16M3 15h16'
const ICO_XLS = 'M4 3h16v18H4zM4 9h16M4 15h16M10 3v18'
const ICO_TABLE = 'M3 3h18v18H3zM3 9h18M9 21V9'
function MigIco({ d, size = 16 }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
}
const fmtSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

export default function Migration() {
  const s = useStore()
  const canImport = can(s, 'Can Import Migration')
  const seeAll = canImport || can(s, 'Can See Other Branch Shipments') // si no, solo las de su agencia
  const [file, setFile] = useState(null)       // { name, size, rows }
  const [result, setResult] = useState(null)   // analyze()
  const [showFormat, setShowFormat] = useState(false)
  const [inputKey, setInputKey] = useState(0)  // para vaciar el <input type="file">
  const [open, setOpen] = useState(false)      // modal «Importar encomiendas»
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef(null)

  const pickFile = async (f) => {
    setResult(null)
    if (!f) { setFile(null); return }
    if (!/\.(csv|xlsx?)$/i.test(f.name)) { toast('Upload an Excel (.xlsx) or .csv file', 'err'); setInputKey((k) => k + 1); return }
    try {
      const rows = await readRows(await f.arrayBuffer())
      setFile({ name: f.name, size: f.size, rows })
      setResult(analyze(getState(), rows))
    } catch (e) { clear(); toast(e.message, 'err') }
  }
  const clear = () => { setFile(null); setResult(null); setInputKey((k) => k + 1) }
  const close = () => { clear(); setShowFormat(false); setDragging(false); setOpen(false) }

  const doImport = () => {
    // Se vuelve a validar contra el estado actual (por si otro lote entró mientras tanto)
    const fresh = analyze(getState(), file.rows)
    if (!fresh.shipments.length) { setResult(fresh); toast('There are no valid shipments to import', 'err'); return }
    const me = s.session
    const now = new Date().toISOString()
    const batch = { id: uid(), fileName: file.name, importedAt: now, importedBy: me.name, count: fresh.shipments.length, rejected: fresh.lines.filter((l) => l.errors.length).length }
    const items = fresh.shipments.map((x) => ({ ...x, legacy: { ...x.legacy, batchId: batch.id }, receivedAt: now, createdBy: 'Migración' }))
    setState((st) => ({ migrated: [...items, ...(st.migrated || [])], migrationBatches: [batch, ...(st.migrationBatches || [])] }),
      { module: 'Migración', action: 'Lote importado', record: `Batch(${file.name})`, after: `${items.length} encomiendas` })
    toast(`${items.length} shipments imported`)
    close()
  }

  const errorLines = result ? result.lines.filter((l) => l.errors.length) : []
  const exportErrors = () => downloadCsv('errores-migracion.csv', [
    { label: 'Fila', key: 'line' }, { label: 'codigo_legado', key: 'code' }, { label: 'Errores', csv: (l) => l.errors.join(' | ') }
  ], errorLines)

  return (
    <>
      <PageHeader title="Migración" />

      {canImport && open && (
        <Modal title="Import shipments" width={1180} onClose={close} footer={<>
          {errorLines.length > 0 && <button className="btn ghost" onClick={exportErrors}>Download errors</button>}
          <button className="btn ghost" onClick={close}>Cancel</button>
          <button className="btn red" disabled={!result?.shipments?.length} onClick={doImport}>
            {result?.shipments?.length ? `Confirm import (${result.shipments.length} ${result.shipments.length === 1 ? 'shipment' : 'shipments'})` : 'Confirm import'}
          </button>
        </>}>
          <input ref={fileInput} key={inputKey} id="mig-file" className="sr-only" type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => pickFile(e.target.files[0])} />
          {!file ? (
            <label htmlFor="mig-file" className={`mig-drop${dragging ? ' over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); pickFile(e.dataTransfer.files[0]) }}>
              <span className="mig-drop-ico"><MigIco d={ICO_UPLOAD} size={26} /></span>
              <b>Drag your Excel or CSV file here</b>
              <span className="muted small">or <u>click to choose it</u></span>
            </label>
          ) : (
            <div className="mig-file">
              <span className="mig-file-ico"><MigIco d={ICO_FILE} size={22} /></span>
              <div className="mig-file-info">
                <b>{file.name}</b>
                <span className="muted small">{fmtSize(file.size)}{result && !result.headerError ? ` · ${result.lines.length} rows` : ''}</span>
              </div>
              <button type="button" className="btn ghost sm" onClick={() => fileInput.current?.click()}>Change</button>
              <button type="button" className="icon-btn" aria-label="Remove file" title="Remove file" onClick={clear}><MigIco d={ICO_X} size={16} /></button>
            </div>
          )}

          <div className="mig-help">
            <ul>
              <li><MigIco d={ICO_ROWS} size={15} /><span>One row per item. Rows with the same <code>codigo_legado</code> form one shipment.</span></li>
              <li><MigIco d={ICO_SEP} size={15} /><span>CSV: separator ";" or ",".</span></li>
              <li><MigIco d={ICO_XLS} size={15} /><span>Excel: <b>.xlsx</b> file; the first sheet is read, with the same columns as the template.</span></li>
            </ul>
            <div className="mig-help-actions">
              <button type="button" className="btn outline sm btn-ico" onClick={downloadTemplate}><MigIco d={ICO_DOWNLOAD} size={15} /> Download template</button>
              <button type="button" className="btn outline sm btn-ico" aria-expanded={showFormat} onClick={() => setShowFormat(!showFormat)}><MigIco d={ICO_TABLE} size={15} /> {showFormat ? 'Hide format' : 'View format'}</button>
            </div>
          </div>

          {showFormat && (
            <div className="mig-format">
              <DataTable rows={COLUMNS.map((c, n) => ({ ...c, id: c.key, n: n + 1 }))} initialSize={50} pageSizes={[50]} columns={[
                { label: '#', key: 'n' },
                { label: 'Column', render: (c) => <code>{c.key}</code> },
                { label: 'Required', render: (c) => (c.req ? <b className="txt-red">Yes</b> : 'No') },
                { label: 'Description', key: 'desc' },
                { label: 'Example', render: (c) => c.ex || '-' }
              ]} />
            </div>
          )}

          {result?.headerError && <p className="form-error" role="alert">{result.headerError}</p>}
          {result && !result.headerError && (
            <div className="mig-preview">
              <div className="row gap mig-chips">
                <span className="chip ok">{result.shipments.length} valid shipments · {money(result.shipments.reduce((a, x) => a + x.total, 0))}</span>
                {errorLines.length > 0 && <span className="chip bad">{errorLines.length} rows with errors</span>}
              </div>
              {result.badBranch && <p className="mig-branches"><b>Active kargo branches</b> (use one of these in <code>sucursal_destino</code>): {s.branches.filter((b) => b.status === 'Active').map((b) => b.name).join(', ')}</p>}
              <DataTable rows={result.lines.map((l) => ({ ...l, id: `l${l.line}` }))} initialSize={10} columns={[
                { label: 'Row', key: 'line' },
                { label: 'Code', render: (l) => l.code || '-' },
                { label: 'Recipient', render: (l) => l.row.destinatario_nombre || '-' },
                { label: 'Destination', render: (l) => l.row.sucursal_destino || '-' },
                { label: 'Item', render: (l) => `${l.row.cantidad || '?'} ${l.row.descripcion || ''}` },
                { label: 'Payment', render: (l) => l.row.condicion_pago || '-' },
                { label: 'Amount', render: (l) => (l.amount > 0 ? money(l.amount) : l.row.importe || '-') },
                { label: 'Result', render: (l) => (l.errors.length ? <span className="txt-red">{l.errors.join(' · ')}</span> : <><span className="mig-ok">OK</span>{l.notes.length > 0 && <span className="muted small"> · {l.notes.join(' · ')}</span>}</>) }
              ]} />
            </div>
          )}
        </Modal>
      )}

      <DeliveryDesk collection="migrated" module="Migración" rowActions allBranches={seeAll}
        placeholder="Código anterior, nombre o documento"
        searchActions={canImport && <button type="button" className="btn orange btn-ico" onClick={() => setOpen(true)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>
          Importar</button>} />
    </>
  )
}
