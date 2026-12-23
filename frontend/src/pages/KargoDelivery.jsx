/*
  kargo app › Entrega al destinatario (botón «Entrega» de la barra inferior).
  No es la «Entrega» del final de la descarga (esa es al encargado de la oficina de destino, con nombre y firma):
  aquí el encargado entrega la encomienda a quien la retira, como en Depósito de la oficina.
  1) Busca por el DNI o RUC de quien retira, escrito o leído del código del DNI con la cámara.
  2) Ve las encomiendas de su agencia para ese documento y abre una.
  3) Pagada: ingresa el Pass Code (código de seguridad) y confirma → queda «Entregado».
     Por pagar: emite Boleta o Factura (mismo flujo que Depósito: serie de la agencia de destino,
     datos del cliente, Pass Code y tipo de pago) → se cobra y queda «Entregado».
  La grabación es la misma de Depósito (data/delivery.js), así que la oficina la ve entregada.
*/
import { Fragment, useState } from 'react'
import { getState, money, split, branchName, fmtDateTime } from '../data/store.js'
import { ID_TYPES } from '../data/seed.js'
import { cleanDoc, docProps } from '../components/ui.jsx'
import { extrasOf, pickupPeople, sameDoc, findPerson, nextDoc, noSeriesMsg, chargeError, commitDelivery } from '../data/delivery.js'

const MODULE = 'kargo app · Entrega al destinatario'
const describe = (x) => (x.items || []).map((i) => `${i.qty > 1 ? `${i.qty} × ` : ''}${i.desc}`).join(', ') || '-'
const articleCode = (x) => (x.legacy ? x.code : `${x.code}-01`)
const docsOf = (x) => [...pickupPeople(x), x.client].filter((p) => p?.doc)

/** Documento leído del DNI: el primer número de 11 cifras (RUC) o de 8 (DNI) que traiga el código. */
export function docFromScan(raw) {
  const v = String(raw || '')
  const ruc = v.match(/(?:^|\D)(\d{11})(?!\d)/)
  if (ruc) return ruc[1]
  const dni = v.match(/(?:^|\D)(\d{8})(?!\d)/)
  return dni ? dni[1] : ''
}

export default function DeliveryView({ s, account, payTypes, onScanDoc, notify, menuButton }) {
  const [q, setQ] = useState('')
  const [doc, setDoc] = useState('')          // documento buscado
  const [sel, setSel] = useState(null)        // código de la encomienda abierta
  const [done, setDone] = useState(null)      // resultado de la última entrega

  const mineBranch = (x) => !account.branchId || x.destBranchId === account.branchId
  // Encomiendas por entregar en la agencia para un documento (destinatario, autorizados o cliente)
  const pendingFor = (st, d) => st.shipments.filter((x) => mineBranch(x) && x.status === 'Destino' && docsOf(x).some((p) => sameDoc(p.doc, d)))
  const pending = doc ? pendingFor(s, doc) : []
  const x = sel ? s.shipments.find((y) => y.code === sel) : null
  const reset = () => { setDone(null); setSel(null); setDoc(''); setQ('') }

  // Buscar lleva directo a la siguiente pantalla: con una encomienda, su entrega; con varias, la lista para elegir
  const search = (raw) => {
    const v = cleanDoc('RUC', raw).slice(0, 11)
    if (!/^(\d{8}|\d{11})$/.test(v)) { notify('bad', 'Ingresa un DNI de 8 dígitos o un RUC de 11'); return }
    setQ(v); setDone(null)
    const st = getState()
    const list = pendingFor(st, v)
    if (!list.length) {
      const gone = st.shipments.some((x) => mineBranch(x) && x.status === 'Entregado' && docsOf(x).some((p) => sameDoc(p.doc, v)))
      notify('warn', gone ? `Las encomiendas de ${v} ya fueron entregadas` : `No hay encomiendas por entregar para ${v}${account.branchId ? ` en ${branchName(st, account.branchId)}` : ''}`)
      return
    }
    setDoc(v)
    setSel(list.length === 1 ? list[0].code : null)
  }
  const scan = () => onScanDoc((raw) => {
    const v = docFromScan(raw)
    if (!v) { notify('bad', 'No se encontró un número de DNI en el código leído'); return false }
    search(v)
    return true
  })

  if (done) return (
    <div className="ka-home">
      <header className="ka-hero"><div className="ka-hero-row"><div className="ka-hero-l">{menuButton}<h2 className="ka-hero-co">Entrega al destinatario</h2></div></div></header>
      <div className="ka-dv">
        <div className="ka-dv-ok">
          <div className="ka-alert-ico">✓</div>
          <h4>Encomienda entregada</h4>
          <p><b>{articleCode(done.x)}</b> entregada a <b>{done.x.deliveredTo}</b>.</p>
          {done.x.docNumber && done.charged && <p>Se emitió la {String(done.x.docType).toLowerCase()} <b>{done.x.docNumber}</b> por {money(done.x.total)} ({done.x.paymentType}).</p>}
          <button className="ka-btn" onClick={reset}>Nueva búsqueda</button>
          {pending.length > 0 && <button className="ka-btn ghost" onClick={() => { setDone(null); setSel(pending.length === 1 ? pending[0].code : null) }}>Entregar otra de {doc} ({pending.length})</button>}
        </div>
      </div>
    </div>
  )

  if (x) return <DeliverScreen s={s} x={x} doc={doc} account={account} payTypes={payTypes} onBack={() => (pending.length > 1 ? setSel(null) : reset())} backLabel={pending.length > 1 ? 'Volver a la lista' : 'Volver a la búsqueda'} menuButton={menuButton}
    onDone={(updated, charged) => { setDone({ x: updated, charged }); notify('ok', `${updated.code} entregada`) }} />

  // Varias encomiendas para el documento: pantalla propia para elegir cuál entregar
  if (doc && pending.length) return (
    <div className="ka-home">
      <header className="ka-hero"><div className="ka-hero-row"><div className="ka-hero-l"><BackButton onClick={reset} label="Volver a la búsqueda" /><h2 className="ka-hero-co">Entrega al destinatario</h2></div></div></header>
      <div className="ka-dv">
        <h4 className="ka-sec">Encomiendas de {doc} <span>{pending.length}</span></h4>
        {pending.map((y) => <ShipmentRow key={y.code} s={s} x={y} onOpen={() => setSel(y.code)} />)}
      </div>
    </div>
  )

  return (
    <div className="ka-home">
      <header className="ka-hero"><div className="ka-hero-row"><div className="ka-hero-l">{menuButton}<h2 className="ka-hero-co">Entrega al destinatario</h2></div></div></header>
      <div className="ka-dv">
        <form className="ka-dv-search" onSubmit={(e) => { e.preventDefault(); search(q) }}>
          <label htmlFor="ka-dv-q">DNI o RUC de quien retira</label>
          <div className="ka-dv-row">
            <input id="ka-dv-q" inputMode="numeric" maxLength={11} autoComplete="off" value={q} onChange={(e) => setQ(cleanDoc('RUC', e.target.value).slice(0, 11))} placeholder="N° de documento" />
            <button type="submit" className="ka-dv-go" aria-label="Buscar" title="Buscar">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            </button>
          </div>
          {/* Escanear el código del DNI: solo el ícono, cuadrado y grande, debajo del buscador */}
          <button type="button" className="ka-dv-scan" onClick={scan} aria-label="Escanear código del DNI" title="Escanear código del DNI">
            <svg viewBox="0 0 24 24" width="84" height="84" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" /><rect x="7" y="8" width="10" height="8" rx="1.5" /><path d="M9.5 11h2M9.5 13.5h5" /></svg>
          </button>
        </form>

      </div>
    </div>
  )
}

// Dentro del proceso de entrega, «Volver» ocupa el lugar del menú (esquina superior izquierda)
function BackButton({ onClick, label }) {
  return (
    <button type="button" className="ka-hero-menu" onClick={onClick} aria-label={label} title={label}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
  )
}

function PayPill({ x }) {
  return x.status === 'Entregado' ? <em className="ka-dv-pill done">ENTREGADA</em>
    : x.paid ? <em className="ka-dv-pill paid">PAGADA</em> : <em className="ka-dv-pill due">POR PAGAR</em>
}

function ShipmentRow({ s, x, onOpen }) {
  return (
    <button type="button" className="ka-dv-item" onClick={onOpen}>
      <div>
        <b>{articleCode(x)}</b>
        <small>{describe(x)}</small>
        <small>De {x.sender?.name || '-'} · {x.originLabel || branchName(s, x.originBranchId)}</small>
      </div>
      <div className="ka-dv-item-r"><PayPill x={x} /><strong>{money(x.total)}</strong></div>
    </button>
  )
}

function DeliverScreen({ s, x, doc, account, payTypes, onBack, backLabel, onDone, menuButton }) {
  // Quien retira: la persona registrada cuyo documento se buscó; si se buscó por el RUC del cliente, se pide su documento
  const byDoc = pickupPeople(x).find((p) => sameDoc(p.doc, doc))
  const [pickDoc, setPickDoc] = useState('')
  const [secret, setSecret] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [pay, setPay] = useState(() => ({ fiscal: doc.length === 11 ? 'Factura' : 'Boleta', ...billingFor(doc.length === 11 ? 'Factura' : 'Boleta', byDoc, doc), payType: payTypes[0] }))
  const t = split(x.total)
  const setP = (patch) => { setPay((p) => ({ ...p, ...patch })); setErr('') }
  const picked = () => byDoc || pickupPeople(x).find((p) => sameDoc(p.doc, pickDoc))

  const confirm = () => {
    const who = picked()
    if (!who) { setErr(pickDoc ? 'El documento no corresponde al destinatario ni a una persona autorizada.' : 'Ingresa el documento de la persona que retira.'); return }
    const cur = getState().shipments.find((y) => y.code === x.code)
    if (!cur || cur.status !== 'Destino') { setErr('Esta encomienda ya no está por entregar.'); return }
    if (cur.paid) {
      if (cur.securityCode && !secret) { setErr('Ingresa el Pass Code que te da el destinatario.'); return }
      if (cur.securityCode && secret !== cur.securityCode) { setErr('El Pass Code no coincide. Pídeselo de nuevo al destinatario.'); return }
      onDone(commitDelivery({ module: MODULE, by: account.name, x: cur, picked: who }), false)
      return
    }
    const invoice = pay.fiscal === 'Factura'
    const bad = chargeError(getState(), cur, { ...pay, secret })
    if (bad) { setErr(bad.replace('código de seguridad', 'Pass Code')); return }
    onDone(commitDelivery({ module: MODULE, by: account.name, x: cur, picked: who,
      charge: { fiscal: pay.fiscal, idType: invoice ? 'RUC' : pay.idType, doc: pay.doc.trim(), name: pay.name.trim(), address: pay.address.trim(), payType: pay.payType } }), true)
  }

  const setFiscal = (fiscal) => setP({ fiscal, ...billingFor(fiscal, picked(), doc) })
  const setPayDoc = (raw) => {
    const d = cleanDoc(pay.fiscal === 'Factura' ? 'RUC' : pay.idType, raw)
    const f = (pay.fiscal === 'Factura' ? d.length === 11 : d.length >= 8) ? findPerson(d) : null
    setP({ doc: d, ...(f && { name: f.name, ...(pay.fiscal === 'Factura' && f.address ? { address: f.address } : {}) }) })
  }
  const passCode = x.securityCode && (
    <label>Pass Code
      <div className="ka-dv-pwd">
        <input type={show ? 'text' : 'password'} inputMode="numeric" autoComplete="off" value={secret} onChange={(e) => { setSecret(e.target.value.trim()); setErr('') }} placeholder="Código que te da el destinatario" />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar Pass Code' : 'Mostrar Pass Code'}>{show ? 'Ocultar' : 'Ver'}</button>
      </div>
    </label>
  )

  return (
    <div className="ka-home">
      <header className="ka-hero"><div className="ka-hero-row">
        <div className="ka-hero-l"><BackButton onClick={onBack} label={backLabel} /><h2 className="ka-hero-co">Entrega al destinatario</h2></div>
      </div></header>
      <div className="ka-dv">
        <div className="ka-dv-card">
          <div className="ka-dv-card-h"><b>{articleCode(x)}</b><PayPill x={x} /></div>
          <p className="ka-dv-desc">{describe(x)}</p>
          <dl>
            <dt>Remitente</dt><dd>{x.sender?.name || '-'}</dd>
            <dt>Origen</dt><dd>{x.originLabel || branchName(s, x.originBranchId)}</dd>
            <dt>Destinatario</dt><dd>{x.receiver?.name}{x.receiver?.doc ? ` · ${x.receiver.idType || 'Doc.'} ${x.receiver.doc}` : ''}</dd>
            {extrasOf(x).map((p) => <Fragment key={p.doc}><dt>También recibe</dt><dd>{p.name} · {p.idType || 'Doc.'} {p.doc}</dd></Fragment>)}
            <dt>Precio</dt><dd><b>{money(x.total)}</b></dd>
          </dl>
        </div>

        {x.status === 'Entregado' ? (
          <p className="ka-dv-note">Esta encomienda ya fue entregada el {fmtDateTime(x.deliveredAt)}{x.deliveredTo ? ` a ${x.deliveredTo}` : ''}.</p>
        ) : (
          <div className="ka-form ka-dv-form">
            {byDoc ? <p className="ka-dv-who">Retira: <b>{byDoc.name}</b> ({byDoc.idType || 'Doc.'} {byDoc.doc})</p> : (
              <label>N° de documento de quien retira
                <input inputMode="numeric" maxLength={12} autoComplete="off" value={pickDoc} onChange={(e) => { setPickDoc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setErr('') }} />
              </label>
            )}
            {x.paid ? (
              <>
                {passCode}
                {!x.securityCode && <p className="ka-dv-hint">Esta encomienda no tiene Pass Code: se entrega validando el documento de quien retira.</p>}
                {err && <p className="ka-err" role="alert">{err}</p>}
                <button className="ka-btn" onClick={confirm}>Confirmar entrega</button>
              </>
            ) : (
              <>
                <div className="ka-dv-sum">
                  <p><span>Subtotal</span><span>{money(t.gravada)}</span></p>
                  <p><span>I.G.V (18%)</span><span>{money(t.igv)}</span></p>
                  <p className="total"><span>Total a cobrar</span><span>{money(t.total)}</span></p>
                </div>
                <div className="ka-dv-seg" role="radiogroup" aria-label="Tipo de comprobante">
                  {['Boleta', 'Factura'].map((f) => <button key={f} type="button" role="radio" aria-checked={pay.fiscal === f} className={pay.fiscal === f ? 'on' : ''} onClick={() => setFiscal(f)}>{f}</button>)}
                </div>
                {nextDoc(s, x, pay.fiscal)
                  ? <p className="ka-dv-hint">Se emitirá la {pay.fiscal.toLowerCase()} <b>{nextDoc(s, x, pay.fiscal)}</b>.</p>
                  : <p className="ka-err">{noSeriesMsg(s, x, pay.fiscal)}</p>}
                {pay.fiscal === 'Boleta' && (
                  <label>Tipo de documento
                    <select value={pay.idType} onChange={(e) => setP({ idType: e.target.value, doc: cleanDoc(e.target.value, pay.doc) })}>
                      {ID_TYPES.filter((v) => v !== 'RUC').map((v) => <option key={v}>{v}</option>)}
                    </select>
                  </label>
                )}
                <label>{pay.fiscal === 'Factura' ? 'RUC' : 'Número de documento'}
                  <input {...docProps(pay.fiscal === 'Factura' ? 'RUC' : pay.idType)} value={pay.doc} onChange={(e) => setPayDoc(e.target.value)} />
                </label>
                <label>{pay.fiscal === 'Factura' ? 'Razón social' : 'Nombre'}
                  <input value={pay.name} onChange={(e) => setP({ name: e.target.value })} />
                </label>
                {pay.fiscal === 'Factura' && <label>Dirección fiscal<input value={pay.address} onChange={(e) => setP({ address: e.target.value })} /></label>}
                {passCode}
                <div className="ka-dv-lbl">Tipo de pago</div>
                <div className="ka-dv-seg" role="radiogroup" aria-label="Tipo de pago">
                  {payTypes.map((v) => <button key={v} type="button" role="radio" aria-checked={pay.payType === v} className={pay.payType === v ? 'on' : ''} onClick={() => setP({ payType: v })}>{v}</button>)}
                </div>
                {err && <p className="ka-err" role="alert">{err}</p>}
                <button className="ka-btn" onClick={confirm}>Cobrar y entregar</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// Datos iniciales del comprobante: Boleta con quien retira; Factura con el RUC buscado (y su razón social si se conoce)
function billingFor(fiscal, person, doc) {
  if (fiscal === 'Factura') {
    const ruc = doc.length === 11 ? doc : ''
    const f = ruc ? findPerson(ruc) : null
    return { idType: 'RUC', doc: ruc, name: f?.name || '', address: f?.address || '' }
  }
  return { idType: person?.idType && person.idType !== 'RUC' ? person.idType : 'DNI', doc: person && person.idType !== 'RUC' ? person.doc : '', name: person && person.idType !== 'RUC' ? person.name : '', address: '' }
}
