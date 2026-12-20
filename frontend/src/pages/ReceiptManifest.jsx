import { useState } from 'react'
import { useStore, setState, getState, fmtDate, fmtDateTime, branchName } from '../data/store.js'
import { Card, DataTable, Field, Badge, Modal, PageHeader, toast } from '../components/ui.jsx'
import { ManifestDetail } from './NewManifest.jsx'
import ManifestPrint from '../components/ManifestPrint.jsx'

const CHECK = 'm5 12.5 4.5 4.5L19 7.5'
const PRINT = 'M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z'
const RmIco = ({ d, size = 13 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>

export default function ReceiptManifest() {
  const s = useStore()
  const me = s.session
  const [q, setQ] = useState('')
  const [applied, setApplied] = useState('')
  const [open, setOpen] = useState(null)
  const [checked, setChecked] = useState([])
  const [detail, setDetail] = useState(null)
  const [printing, setPrinting] = useState(null)
  const [photo, setPhoto] = useState(null)   // novedad cuya foto se amplía
  const city = (id) => s.cities.find((c) => c.id === id)?.name

  // Un manifiesto se ve y se recibe si trae encomiendas hacia mi agencia; cada agencia recibe solo las suyas
  const destOf = new Map(s.shipments.map((x) => [x.code, x.destBranchId]))
  const mine = (m) => m.shipmentCodes.filter((c) => destOf.get(c) === me.branchId)
  const minePending = (m) => mine(m).filter((c) => !(m.receivedCodes || []).includes(c))
  const rows = s.manifests.filter((m) => m.status !== 'Anulado' && mine(m).length > 0 &&
    (!applied || m.code.toLowerCase().includes(applied.toLowerCase())))

  const pending = open ? minePending(open) : []

  const start = (m) => {
    if (m.status === 'Creado') { toast('El manifiesto aún no fue despachado desde origen', 'err'); return }
    setOpen(m)
    setChecked([])
  }

  const receive = () => {
    if (!checked.length) { toast('Marca las encomiendas que llegaron físicamente', 'err'); return }
    const st = getState()
    const cur = st.manifests.find((m) => m.code === open.code) || open
    const received = [...new Set([...(cur.receivedCodes || []), ...checked])]
    const complete = received.length === open.shipmentCodes.length
    const now = new Date().toISOString()
    setState({
      manifests: st.manifests.map((m) => m.code === open.code ? { ...m, receivedCodes: received, receivedAt: now, status: complete ? 'Recibido' : 'Recibido parcial' } : m),
      shipments: st.shipments.map((x) => checked.includes(x.code) ? { ...x, status: 'Destino', receivedAt: now } : x)
    }, { module: 'Recepción', action: complete ? 'Manifiesto recibido' : 'Manifiesto recibido parcialmente', record: `Manifest(${open.code})`, after: `recibidas: ${received.length}/${open.shipmentCodes.length}` })
    const mineLeft = mine(open).filter((c) => !received.includes(c)).length
    toast(complete ? `Manifiesto ${open.code} recibido completo`
      : mineLeft ? `Recepción parcial: ${mineLeft === 1 ? 'falta 1' : `faltan ${mineLeft}`} de tu agencia`
      : `Recibiste todas las encomiendas de tu agencia; el resto (${open.shipmentCodes.length - received.length}) es de otras agencias`)
    setOpen(null)
  }

  return (
    <>
      <PageHeader title="Recepción de Envíos" />
      <Card title="Buscar Manifiesto">
        <form className="filters" onSubmit={(e) => { e.preventDefault(); setApplied(q) }}>
          <Field label="Codigo del Manifiesto"><input value={q} onChange={(e) => setQ(e.target.value)} /></Field>
          <button className="btn orange" type="submit">Buscar</button>
        </form>
      </Card>
      <Card>
        <DataTable rows={rows} columns={[
          { label: 'Codigo', render: (m) => <button className="link" onClick={() => setDetail(m)}>{m.code}</button> },
          { label: 'Sucursal De Origen', render: (m) => branchName(s, m.originBranchId) },
          { label: 'Origen', render: (m) => city(m.originCityId) },
          { label: 'Fecha De Emisión', render: (m) => fmtDate(m.date) },
          { label: 'Conductor1', key: 'driver1' },
          { label: 'Conductor2', key: 'driver2' },
          { label: 'Vehículo', key: 'vehicle' },
          { label: 'Cant', render: (m) => <span title={`${mine(m).length} para tu agencia de ${m.shipmentCodes.length} en el manifiesto`}>{mine(m).length}{mine(m).length !== m.shipmentCodes.length && <small className="muted"> / {m.shipmentCodes.length}</small>}</span> },
          { label: 'Estado', render: (m) => <Badge>{m.status}</Badge> },
          { label: 'Destino', render: (m) => city(m.destCityId) },
          { label: 'Fecha De Entrega', render: (m) => fmtDate(m.receivedAt) },
          { label: 'Acciones', render: (m) => {
            const done = minePending(m).length === 0
            return (
              <span className="rm-actions">
                <button className="btn orange xs" disabled={done} onClick={() => start(m)} title={done ? 'Ya recibiste las encomiendas de tu agencia' : 'Recepcionar manifiesto'} aria-label="Recepcionar manifiesto"><RmIco d={CHECK} /></button>
                <button className="btn orange xs" onClick={() => setPrinting(m)} title="Imprimir manifiesto" aria-label="Imprimir manifiesto"><RmIco d={PRINT} /></button>
              </span>
            )
          } }
        ]} />
      </Card>

      {open && (() => {
        const ships = s.shipments.filter((x) => pending.includes(x.code))
        const originBranch = s.branches.find((b) => b.id === open.originBranchId)
        const destBranch = s.branches.find((b) => b.id === me.branchId)
        const where = (cityId, b) => `${city(cityId) || '-'} | ${b?.name || '-'}`
        const items = ships.flatMap((x) => x.items.map((i, n) => ({ x, i, code: `${x.code}-${String(n + 1).padStart(2, '0')}` })))
        const nItems = items.filter((r) => checked.includes(r.x.code)).length
        const toggle = (code) => setChecked(checked.includes(code) ? checked.filter((c) => c !== code) : [...checked, code])
        const all = checked.length === pending.length && pending.length > 0
        return (
          <Modal wide width={1140} title={`Recepción de Manifiesto ${open.code}`} onClose={() => setOpen(null)}>
            <section className="rm-box">
              <h4>Información de Manifiesto</h4>
              <div className="rm-info">
                <div><b>Codigo</b>{open.code}</div>
                <div><b>Origen</b>{where(open.originCityId, originBranch)}</div>
                <div><b>Destino</b>{where(open.destCityId, destBranch)}</div>
                <div><b>{open.type === 'Bus' ? 'N° de Bus' : 'Tipo'}</b>{open.type === 'Bus' ? (open.service?.bus || s.services.find((v) => String(v.id) === String(open.serviceId))?.bus || '-') : open.type}</div>
                <div><b>Conductor</b>{open.driver1 || '-'}</div>
                <div><b>Placa</b>{open.vehicle || '-'}</div>
                <div><b>Número de licencia de conducir</b>{open.driverLicense || '-'}</div>
              </div>
            </section>

            {(() => {
              // Descarga del conductor en esta agencia (kargo app) y sus novedades
              const u = open.driverUnload?.[me.branchId]
              if (!u?.done && !(u?.scan || []).length) return null
              const d = u.done
              const incs = d ? d.incidents || [] : u.incidents || []
              return (
                <section className="rm-box rm-unload">
                  <h4>Descarga del conductor</h4>
                  <div className="rm-unload-h">
                    {d ? <>
                      <Badge>{d.ok ? 'Completa' : 'Con diferencias'}</Badge>
                      <span><b>{d.scanned.length}</b> de <b>{d.total}</b> encomiendas descargadas · {d.driver} · {fmtDateTime(d.at)}</span>
                    </> : <span className="muted">El conductor está descargando: {(u.scan || []).length} escaneadas, aún sin finalizar.</span>}
                  </div>
                  {incs.length === 0 ? (d && <p className="muted small">Sin novedades.</p>) : (
                    <div className="rm-incs">
                      {incs.map((x) => (
                        <div key={x.id} className={`rm-inc t-${x.type === 'Faltante' ? 'f' : x.type === 'Dañada' ? 'd' : 's'}`}>
                          {x.photo ? <img src={x.photo} alt={`Foto de ${x.code}`} onClick={() => setPhoto(x)} /> : <span className="rm-nophoto">Sin foto</span>}
                          <div>
                            <em>{x.type}</em>
                            <p><b>{x.code}</b></p>
                            {x.note && <p className="muted">{x.note}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )
            })()}

            <section className="rm-box">
              <div className="row between rm-items-h">
                <h4>Items en el envío</h4>
                <button type="button" className="btn red sm" disabled={!pending.length} onClick={() => setChecked(all ? [] : pending)}>{all ? 'Quitar selección' : 'Seleccione todo'}</button>
              </div>
              {items.length === 0 && <p className="empty">No quedan encomiendas por recibir en este manifiesto.</p>}
              {items.map(({ x, i, code }) => {
                const on = checked.includes(x.code)
                return (
                  <label key={code} className={`rm-item ${on ? 'on' : ''}`}>
                    <div className="rm-item-h">
                      <input type="checkbox" checked={on} onChange={() => toggle(x.code)} />
                      <span className="rm-code">{code}</span>
                      {on && <span className="rm-ok" aria-hidden="true"><RmIco d={CHECK} size={22} /></span>}
                    </div>
                    <div className="rm-grid">
                      <p><b>Origen:</b> {where(open.originCityId, originBranch)}</p>
                      <p><b>Destino:</b> {where(s.branches.find((b) => b.id === x.destBranchId)?.cityId, s.branches.find((b) => b.id === x.destBranchId))}</p>
                      <p><b>Código de Envío:</b> {x.code}</p>
                      <p><b>Descripción:</b> {i.desc}</p>
                      {x.docNumber && <p><b>Número de folio:</b> {x.docNumber}</p>}
                    </div>
                  </label>
                )
              })}
              <div className="rm-bar">
                <span><RmIco d={CHECK} /> {nItems} {nItems === 1 ? 'Item seleccionado' : 'Items seleccionados'}</span>
                <button className="btn red" disabled={!checked.length} onClick={receive}>Confirmar</button>
              </div>
              {checked.length > 0 && checked.length < pending.length && <p className="muted small">Lo que no marques queda pendiente y el manifiesto pasa a «Recibido parcial».</p>}
            </section>
          </Modal>
        )
      })()}
      {photo && (
        <Modal title={`${photo.type} · ${photo.code}`} onClose={() => setPhoto(null)}>
          <img className="rm-photo-big" src={photo.photo} alt={`Foto de ${photo.code}`} />
          {photo.note && <p>{photo.note}</p>}
        </Modal>
      )}
      {detail && <ManifestDetail manifest={detail} onClose={() => setDetail(null)} />}
      {printing && <ManifestPrint manifest={printing} onClose={() => setPrinting(null)} />}
    </>
  )
}
