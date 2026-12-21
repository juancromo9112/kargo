import { useRef, useState } from 'react'
import { branchName } from '../data/store.js'

/*
  kargo app · DESCARGA (separada de la carga).
  - Se habilita cuando el conductor ya finalizó la carga del manifiesto (driverCheck).
  - Se descarga una agencia (parada) por vez: solo se escanea lo que baja en esa agencia.
  - Cada parada se cierra con su conteo y sus novedades (faltante, dañada, sobrante) con foto opcional.
  Datos en el manifiesto, por agencia de destino:
    driverUnload[branchId] = { scan: [códigos], incidents: [novedad], done: { at, driver, scanned, total, ok, missing, incidents, receiver: { name, signature (PNG) } } }
  Recepción de Manifiesto muestra a cada agencia la descarga del conductor y sus novedades.
*/

export const INCIDENT_TYPES = ['Faltante', 'Dañada', 'Sobrante']

// Paradas del manifiesto: sus encomiendas agrupadas por agencia de destino (en el orden del manifiesto)
export function stopsOf(s, m) {
  const stops = []
  m.shipmentCodes.forEach((c) => {
    const b = s.shipments.find((x) => x.code === c)?.destBranchId || '-'
    let st = stops.find((x) => x.branchId === b)
    if (!st) stops.push(st = { branchId: b, name: branchName(s, b) || 'Sin agencia', codes: [] })
    st.codes.push(c)
  })
  return stops
}
export const unloadOf = (m, branchId) => (m.driverUnload || {})[branchId] || {}
export const unloadPending = (s, m) => stopsOf(s, m).some((st) => !unloadOf(m, st.branchId).done)
export const stopOfCode = (s, m, code) => stopsOf(s, m).find((st) => st.codes.includes(code))

// Foto de la novedad: se reduce a 800 px en JPEG para no cargar el manifiesto
export function photoToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const k = Math.min(1, 800 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/jpeg', 0.6))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la foto')) }
    img.src = url
  })
}

/* ---------- Tablero: tarjeta de un manifiesto por descargar ---------- */
// collapsible: las paradas quedan ocultas hasta tocar la flecha (pestaña Histórico)
export function UnloadCard({ s, m, onOpenStop, hot, cityName, collapsible = false }) {
  const ck = m.driverCheck
  const [shown, setShown] = useState(!collapsible)
  return (
    <div className={`ka-mcard ka-ucard${hot ? ' hot' : ''}`}>
      <div className="ka-ucard-head">
        <div>
          <span className="ka-mcard-top"><span>{m.code}</span></span>
          <span className="ka-mroute"><b>{cityName(s, m.originCityId)}</b><svg width="40" height="12" viewBox="0 0 40 12" fill="none" aria-hidden="true"><circle cx="3" cy="6" r="2.5" fill="currentColor" /><path d="M8 6h26" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" /><path d="M32 2l5 4-5 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg><b>{cityName(s, m.destCityId)}</b></span>        </div>
        <div className="ka-ucard-num">
          <b>{ck?.total || m.shipmentCodes.length}</b>
          <small>{(ck?.total || m.shipmentCodes.length) === 1 ? 'encomienda' : 'encomiendas'}</small>        </div>
        {collapsible && (
          <button className={`ka-ucard-tog${shown ? ' on' : ''}`} onClick={() => setShown((v) => !v)} aria-expanded={shown} aria-label={shown ? 'Ocultar paradas' : 'Ver paradas'}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </button>
        )}
      </div>
      {shown && <ul className="ka-stops">
        {stopsOf(s, m).map((st) => {
          const u = unloadOf(m, st.branchId)
          const n = (u.done ? u.done.scanned : u.scan || []).length
          const inc = (u.done ? u.done.incidents : u.incidents || []).length
          return (
            <li key={st.branchId}>
              <button className={u.done ? (u.done.ok && !inc ? 'done' : 'done bad') : ''} onClick={() => onOpenStop(m.code, st.branchId)} disabled={!!u.done}>
                <span className="ka-stop-dot">{u.done ? (u.done.ok && !inc ? '✓' : '!') : ''}</span>
                <span className="ka-stop-t"><b>{st.name}</b><small>
                  {u.done ? `${n} de ${st.codes.length} descargadas · ${new Date(u.done.at).toTimeString().slice(0, 5)}${inc ? ` · ${inc === 1 ? '1 novedad' : `${inc} novedades`}` : ''}`
                    : n > 0 ? `${n} de ${st.codes.length} descargadas` : `${st.codes.length} ${st.codes.length === 1 ? 'encomienda' : 'encomiendas'}`}
                </small></span>
                {!u.done && <span className="ka-stop-go">{n > 0 ? 'Continuar' : 'Descargar'}</span>}
              </button>
            </li>
          )
        })}
      </ul>}
    </div>
  )
}

/* ---------- Pantalla de descarga de una parada ---------- */
export function UnloadScreen({ s, m, stop, onScan, onReport, onRemoveIncident, onDetails, onFinish }) {
  const [manual, setManual] = useState('')
  const u = unloadOf(m, stop.branchId)
  const n = (u.scan || []).length
  const total = stop.codes.length
  const incidents = u.incidents || []
  return (
    <div className="ka-scan">
      <div className="ka-uhead"><span>Descarga</span><b>{stop.name}</b></div>
      <div className="ka-count">
        <strong>{n}</strong><span>/ {total}</span>
        <small>encomiendas descargadas</small>
        <div className="ka-bar"><i style={{ width: `${total ? Math.min(100, (n / total) * 100) : 0}%` }} /></div>
      </div>
      <form className="ka-manual" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { onScan(manual); setManual('') } }}>
        <input value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} placeholder="Código de la encomienda" />
        <button>OK</button>
      </form>
      {incidents.length > 0 && (
        <div className="ka-incs">
          <h5>Novedades</h5>
          {incidents.map((x) => <IncidentRow key={x.id} x={x} onRemove={() => onRemoveIncident(x.id)} />)}
        </div>
      )}
      <div className="ka-btn-row">
        <button className="ka-btn ghost" onClick={onReport}>Reportar novedad</button>
        <button className="ka-btn coral" onClick={onDetails}>Ver detalles</button>
      </div>
      <button className="ka-btn" onClick={onFinish}>Finalizar descarga</button>
    </div>
  )
}

export function IncidentRow({ x, onRemove }) {
  return (
    <div className={`ka-inc t-${x.type === 'Faltante' ? 'f' : x.type === 'Dañada' ? 'd' : 's'}`}>
      {x.photo ? <img src={x.photo} alt={`Foto de ${x.code}`} /> : <span className="ka-inc-nophoto">Sin foto</span>}
      <div>
        <em>{x.type}</em>
        <b>{x.code || '-'}</b>
        {x.note && <small>{x.note}</small>}
      </div>
      {onRemove && <button onClick={onRemove} aria-label="Quitar novedad">×</button>}
    </div>
  )
}

/* ---------- Formulario de novedad: tipo, encomienda, comentario y foto ---------- */
export function IncidentForm({ stop, scanned, stray, onSave, onClose }) {
  const [type, setType] = useState(stray ? 'Sobrante' : 'Dañada')
  const missing = stop.codes.filter((c) => !scanned.includes(c))
  const options = type === 'Faltante' ? missing : stop.codes
  const [code, setCode] = useState(stray || '')
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState(null)
  const [err, setErr] = useState('')
  const pick = (t) => { setType(t); setErr(''); setCode(t === 'Sobrante' ? (stray || '') : '') }
  const onPhoto = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try { setPhoto(await photoToDataUrl(f)) } catch (ex) { setErr(ex.message) }
  }
  const save = () => {
    const c = code.trim().toUpperCase()
    if (!c) return setErr(type === 'Sobrante' ? 'Escribe el código del paquete que sobra' : 'Elige la encomienda')
    if (type === 'Dañada' && !photo) return setErr('Toma una foto del daño')
    onSave({ id: `i${Date.now().toString(36)}`, type, code: c, note: note.trim(), photo, at: new Date().toISOString() })
  }
  return (
    <div className="ka-alert-bg" onClick={onClose}>
      <div className="ka-det ka-incf" role="dialog" aria-label="Reportar novedad" onClick={(e) => e.stopPropagation()}>
        <div className="ka-det-h"><h4>Reportar novedad</h4><button onClick={onClose} aria-label="Cerrar">×</button></div>
        <p className="ka-det-sub">Descarga en {stop.name}</p>
        <div className="ka-det-body">
          <div className="ka-seg">
            {INCIDENT_TYPES.map((t) => <button key={t} className={type === t ? 'on' : ''} onClick={() => pick(t)} disabled={t === 'Faltante' && missing.length === 0}>{t}</button>)}
          </div>
          <p className="ka-incf-help">{type === 'Faltante' ? 'Una encomienda de esta agencia que no está en el bus.' : type === 'Dañada' ? 'Una encomienda que llegó dañada (la foto es obligatoria).' : 'Un paquete que bajó aquí pero no es de esta agencia o no está en el manifiesto.'}</p>
          <label className="ka-incf-l">Encomienda
            {type === 'Sobrante'
              ? <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Código del paquete" />
              : <select value={code} onChange={(e) => setCode(e.target.value)}>
                <option value="">Elige…</option>
                {options.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>}
          </label>
          <label className="ka-incf-l">Comentario<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Qué pasó (opcional)" /></label>
          <div className="ka-incf-photo">
            {photo ? <img src={photo} alt="Foto de la novedad" /> : null}
            <label className="ka-btn ghost">
              {photo ? 'Cambiar foto' : 'Tomar foto'}
              <input type="file" accept="image/*" capture="environment" onChange={onPhoto} hidden />
            </label>
            {photo && <button className="ka-link" onClick={() => setPhoto(null)}>Quitar foto</button>}
          </div>
          {err && <p className="ka-err">{err}</p>}
        </div>
        <button className="ka-btn" onClick={save}>Guardar novedad</button>
      </div>
    </div>
  )
}

/* ---------- Entrega: nombre y firma de quien recibe (último paso de la descarga) ---------- */
const SIGN_W = 640
const SIGN_H = 360
export function ReceiverScreen({ stop, result, onSave, onBack }) {
  const [name, setName] = useState('')
  const [signed, setSigned] = useState(false)
  const [err, setErr] = useState('')
  const canvas = useRef(null)
  const pen = useRef({ last: null, ink: 0 }) // último punto y largo trazado (un toque suelto no es una firma)
  const point = (e) => {
    const r = canvas.current.getBoundingClientRect()
    return { x: (e.clientX - r.left) * SIGN_W / r.width, y: (e.clientY - r.top) * SIGN_H / r.height }
  }
  const down = (e) => {
    e.preventDefault()
    document.activeElement?.blur?.() // cierra el teclado antes de firmar
    e.currentTarget.setPointerCapture?.(e.pointerId)
    pen.current.last = point(e)
  }
  const move = (e) => {
    const a = pen.current.last
    if (!a) return
    const b = point(e)
    const g = canvas.current.getContext('2d')
    g.strokeStyle = '#1d1d1f'; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round'
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke()
    pen.current.last = b
    pen.current.ink += Math.hypot(b.x - a.x, b.y - a.y)
    if (!signed && pen.current.ink > 60) { setSigned(true); setErr('') }
  }
  const up = () => { pen.current.last = null }
  const clear = () => {
    canvas.current.getContext('2d').clearRect(0, 0, SIGN_W, SIGN_H)
    pen.current = { last: null, ink: 0 }
    setSigned(false)
  }
  const save = () => {
    const n = name.trim().replace(/\s+/g, ' ')
    if (!n) return setErr('Escribe el nombre de la persona que recibe')
    if (!signed) return setErr('Falta la firma de la persona que recibe')
    onSave({ name: n, signature: canvas.current.toDataURL('image/png') })
  }
  return (
    <div className="ka-scan ka-recv">
      <div className="ka-uhead"><span>Entrega</span><b>{stop.name}</b></div>
      <p className="ka-recv-sum"><b>{result.n}</b> de <b>{result.total}</b> encomiendas descargadas</p>
      <label className="ka-incf-l">Nombre de la persona que recibe
        <input value={name} onChange={(e) => { setName(e.target.value); setErr('') }} placeholder="Nombre y apellido" maxLength={80} autoComplete="off" autoCapitalize="words" />
      </label>
      <div className="ka-sign-h"><span>Firma</span>{signed && <button type="button" className="ka-link" onClick={clear}>Borrar firma</button>}</div>
      <div className="ka-sign">
        <canvas ref={canvas} width={SIGN_W} height={SIGN_H} aria-label="Espacio para firmar" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        {!signed && <small>Firma aquí con el dedo</small>}
      </div>
      {err && <p className="ka-err" role="alert">{err}</p>}
      <button className="ka-btn" onClick={save}>Guardar</button>
      <button className="ka-btn ghost" onClick={onBack}>Volver a la descarga</button>
    </div>
  )
}

/* ---------- Cierre de la parada: resultado del conteo y novedades ---------- */
export function UnloadClose({ result, stop, onContinue, onReport, onSave }) {
  const { ok, n, total, missing, incidents } = result
  const auto = missing.filter((c) => !incidents.some((x) => x.type === 'Faltante' && x.code === c))
  return (
    <div className="ka-alert-bg">
      <div className={`ka-alert ${ok && !incidents.length ? 'ok' : 'bad'}`} role="alertdialog">
        <div className="ka-alert-ico">{ok && !incidents.length ? '✓' : '!'}</div>
        <h4>{ok ? (incidents.length ? 'Descarga completa con novedades' : 'Descarga completa') : 'La descarga no coincide'}</h4>
        <p>Descargaste <b>{n}</b> de <b>{total}</b> encomiendas en {stop.name}.</p>
        {auto.length > 0 && <p className="ka-missing">{auto.length === 1 ? 'Falta 1' : `Faltan ${auto.length}`}: {auto.join(', ')}. Se reportarán como faltantes.</p>}
        {incidents.length > 0 && <p className="ka-muted">{incidents.length === 1 ? '1 novedad reportada' : `${incidents.length} novedades reportadas`}</p>}
        <div className="ka-alert-b">
          <button className="ka-btn ghost" onClick={onContinue}>Seguir escaneando</button>
          {!ok && <button className="ka-btn ghost" onClick={onReport}>Reportar novedad</button>}
          <button className="ka-btn" onClick={onSave}>{ok ? 'Finalizar descarga' : 'Finalizar así'}</button>
        </div>
      </div>
    </div>
  )
}
