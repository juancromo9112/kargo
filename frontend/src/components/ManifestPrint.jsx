import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useStore } from '../data/store.js'
import { Modal } from './ui.jsx'
import { serviceLabel } from '../data/konnect.js'
import { ACCOUNT_DEFAULTS } from '../pages/Admin.jsx'

/*
  Impresión del «Manifiesto de Encomiendas», como en el sistema real.
  Una página por agencia de destino: si el manifiesto lleva encomiendas a dos agencias
  de la misma ciudad (o de ciudades distintas), cada agencia sale en su propia hoja,
  con sus totales y firmas.
*/
const num = (n) => (Math.round((+n || 0) * 100) / 100).toFixed(2)
const PRINT = 'M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z'

// QR real con el texto dado (el número de manifiesto)
export function Qr({ text, size = 84 }) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let alive = true
    QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })
      .then((s) => alive && setSvg(s)).catch(() => alive && setSvg(''))
    return () => { alive = false }
  }, [text])
  return <div className="mp-qr" style={{ width: size, height: size }} role="img" aria-label={`QR ${text}`} title={text} dangerouslySetInnerHTML={{ __html: svg }} />
}

export default function ManifestPrint({ manifest: m, onClose }) {
  const s = useStore()
  const company = { ...ACCOUNT_DEFAULTS, ...s.company }
  const city = (id) => s.cities.find((c) => c.id === id)?.name || '-'
  const sv = m.service || s.services.find((v) => String(v.id) === String(m.serviceId))
  const time = sv?.time || m.departTime || ''
  const travel = m.travelDate || (m.date || '').slice(0, 10)
  const isCar = m.type !== 'Bus'
  const issuer = m.createdBy || s.session?.name || '-'  // quien creó el manifiesto entrega la carga al piloto

  // Encomiendas del manifiesto agrupadas por agencia de destino
  const ships = s.shipments.filter((x) => m.shipmentCodes.includes(x.code))
  const groups = []
  ships.forEach((x) => {
    let g = groups.find((v) => v.branchId === x.destBranchId)
    if (!g) groups.push(g = { branchId: x.destBranchId, branch: s.branches.find((b) => b.id === x.destBranchId), rows: [] })
    g.rows.push(x)
  })

  const weight = (x) => x.items.reduce((a, i) => a + (+i.weight || 0) * (+i.qty || 1), 0)
  const bultos = (x) => x.items.reduce((a, i) => a + (+i.qty || 0), 0)

  return (
    <Modal wide width={1300} footerCenter title={`Detalles del manifiesto ${m.code}`} onClose={onClose}
      headerExtra={<button className="icon-btn mp-print" onClick={() => window.print()} title="Imprimir" aria-label="Imprimir">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PRINT} /></svg>
      </button>}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Cerrar</button>
        <button className="btn orange" onClick={() => window.print()}>Imprimir{groups.length > 1 ? ` (${groups.length} páginas)` : ''}</button>
      </>}>
      <div className="print-area mp">
        {groups.length === 0 && <p className="empty">El manifiesto no tiene encomiendas.</p>}
        {groups.map((g) => {
          const porCobrar = g.rows.filter((x) => !x.paid && !x.collectedAt).reduce((a, x) => a + x.total, 0)
          const totalGeneral = g.rows.reduce((a, x) => a + x.total, 0)
          const totalWeight = g.rows.reduce((a, x) => a + weight(x), 0)
          const detalles = g.rows.reduce((a, x) => a + x.items.length, 0)
          const totalBultos = g.rows.reduce((a, x) => a + bultos(x), 0)
          return (
            <section className="mp-page" key={g.branchId}>
              <header className="mp-head">
                <div className="mp-company">
                  <b>{company.operatorName || company.name}</b>
                  <span>RUC: {company.ruc || '-'}</span>
                  <span>Dirección: {company.address || '-'}</span>
                </div>
                <div className="mp-dates">
                  <h2 className="mp-title">Manifiesto de Encomiendas</h2>
                  <p className="mp-code">{m.code}</p>
                </div>
              </header>

              <div className="mp-box">
                <div>
                  <p><b>PILOTO:</b> {m.driver1 || '-'}{m.driverLicense ? ` (${m.driverLicense})` : ''}</p>
                  <p><b>COPILOTO:</b> {m.driver2 && m.driver2 !== '-' ? m.driver2 : '-'}</p>
                </div>
                <div>
                  <p>{isCar ? <><b>VEHÍCULO:</b> {m.type === 'Carguero' ? m.type : 'Particular'}</> : <><b>BUS:</b> {sv?.bus || '-'}</>} &nbsp;<b>PLACA:</b> {m.vehicle || '-'}</p>
                  <p><b>CERT. HABILIT.:</b> {m.permit || '-'}</p>
                  <p><b>MARCA:</b> {m.busBrand || '-'}</p>
                </div>
                <div>
                  <p><b>ORIGEN:</b> {city(m.originCityId)} &nbsp;<b>DESTINO:</b> {city(m.destCityId)}</p>
                  <p><b>SALIDA:</b> {travel || '-'}{time ? ` ${time}` : ''}</p>
                  <p><b>SERVICIO:</b> {isCar ? (m.type === 'Carguero' ? m.type : 'Vehículo particular') : serviceLabel(s, sv, m.serviceId)}</p>
                </div>
              </div>

              <h3 className="mp-office">Ciudad - Oficina de Destino: {city(g.branch?.cityId)}, {g.branch?.name || '-'}</h3>
              <table className="mp-table">
                <thead><tr>
                  <th>Documento</th><th>Consignado</th><th>Referencia de Envío</th><th className="r">Peso</th>
                  <th>Tipo de pago</th><th className="r">Importe Cobrado</th><th>Guía de Remisión</th>
                </tr></thead>
                <tbody>{g.rows.map((x) => (
                  <tr key={x.code}>
                    <td className="mp-doc"><span>{x.code}</span>{x.docNumber && <span>{x.docNumber}</span>}</td>
                    <td>{String(x.receiver.name).toUpperCase()}</td>
                    <td>{x.items.map((i, n) => <div key={n}>{i.qty} / {i.desc}</div>)}</td>
                    <td className="r">{num(weight(x))}</td>
                    <td>{x.paid ? x.paymentType : 'Por pagar'}</td>
                    <td className="r">{num(x.paid || x.collectedAt ? x.total : 0)}</td>
                    <td>{x.grtNumber || '-'}</td>
                  </tr>
                ))}</tbody>
              </table>

              <div className="mp-totals">
                <b>Totales :</b>
                <div><span>Por Cobrar</span>{num(porCobrar)}</div>
                <div><span>Detalles</span>{detalles}</div>
                <div><span>Peso</span>{num(totalWeight)}</div>
                <div><span>Encomiendas</span>{g.rows.length}</div>
                <div><span>Bultos</span>{totalBultos}</div>
                <div><span>Total General</span>{num(totalGeneral)}</div>
              </div>

              <footer className="mp-foot">
                <Qr text={m.code} />
                <div className="mp-sign"><span>RECIBÍ CONFORME (PILOTO)</span><b>{String(m.driver1 || '-').toUpperCase()}</b></div>
                <div className="mp-sign"><span>ENTREGUÉ CONFORME</span><b>{String(issuer).toUpperCase()}</b></div>
              </footer>
              {groups.length > 1 && <p className="mp-pageno">Página {groups.indexOf(g) + 1} de {groups.length}</p>}
            </section>
          )
        })}
      </div>
    </Modal>
  )
}
