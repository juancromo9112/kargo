import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useStore, setState, getState, branchName, fmtDateTime, checkCredentials, remote, login as storeLogin, logout as storeLogout, reloadData } from '../data/store.js'
import { Qr } from '../components/ManifestPrint.jsx'
import pkg from '../../package.json'

/*
  kargo app: módulo de los conductores (celular o web). Aquí se muestra dentro de un celular simulado.
  1) El conductor inicia sesión con su usuario y contraseña de kargo (rol con acceso a kargo app, p. ej. Kargo Officer).  2) En su inicio ve los manifiestos «En ruta» asignados a él (si no hay, nada).
  3) Abre uno y escanea el QR de cada encomienda (el QR del ticket = código de la encomienda); se va contando.
  4) Al Finalizar, una alerta dice si lo escaneado corresponde al total de encomiendas del manifiesto.
  El resultado queda guardado en el manifiesto (driverCheck) y en la auditoría.
*/
const SESSION = 'kargo-driver-user'
const APP_PRIV = 'Show kargo app Tab'
const NATIVE = Capacitor.isNativePlatform() // APK de Android (Capacitor)
const APP_VERSION = pkg.version
const LOGO = 'https://ts-reports-development.s3.amazonaws.com/uploads/aac1a13b-7bb2-4d26-89f2-ec4271ebc1aa/kupos-logo2.png'
const PREFS = 'kargo-driver-prefs'
const readPrefs = () => { try { return { vibrate: true, ...JSON.parse(localStorage.getItem(PREFS) || '{}') } } catch { return { vibrate: true } } }

// El conductor del manifiesto se reconoce por su nombre (sin mayúsculas, tildes ni «(demo)»)
const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(demo\)/gi, '').replace(/\s+/g, ' ').trim().toLowerCase()
// Visibilidad en el Tablero: el manifiesto se muestra hasta 2 horas después de terminado su servicio
const GRACE_MS = 2 * 60 * 60 * 1000
const toMin = (hh, mm) => (Number(hh) || 0) * 60 + (Number(mm) || 0)
// Minutos de viaje del servicio de konnect: suma de la duración y la espera de cada etapa (ciudadesEtapas)
function tripMinutes(s, sv) {
  const sch = (s.konnect?.schedules || []).find((x) => String(x.id) === String(sv?.konnectId))
  const min = (sch?.ciudadesEtapas || []).flatMap((c) => c.etapas || [])
    .reduce((a, e) => a + toMin(e.duracionHH, e.duracionMM) + toMin(e.tiempoEsperaHH, e.tiempoEsperaMM), 0)
  return min > 0 ? min : null
}
// Fin del servicio: salida + duración del viaje; sin horario conocido (vehículo particular), el fin del día de viaje
function serviceEnd(s, m) {
  const day = m.travelDate || m.service?.date || (m.date || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const [y, mo, d] = day.split('-').map(Number)
  const time = /^\d{1,2}:\d{2}/.test(m.service?.time || '') ? m.service.time : null
  const trip = time ? tripMinutes(s, m.service) : null
  if (trip) { const [h, mi] = time.split(':').map(Number); return new Date(y, mo - 1, d, h, mi + trip) }
  return new Date(y, mo - 1, d, 23, 59)
}
const visible = (s, m, now) => { const end = serviceEnd(s, m); return !end || now <= end.getTime() + GRACE_MS }
const assigned = (s, driver, now = Date.now()) => s.manifests.filter((m) => m.status === 'En ruta' && [m.driver1, m.driver2].some((d) => d && d !== '-' && norm(d) === norm(driver)) && visible(s, m, now))
const cityName = (s, id) => s.cities.find((c) => c.id === id)?.name || '-'

/* ---------- Pantallas del celular ---------- */

function Login({ s, onLogin, standalone }) {
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const demo = !remote && s.users.some((u) => u.username === 'conductor')
  const submit = async (e) => {
    e.preventDefault()
    if (!user.trim() || !pass) return setErr('Ingresa tu usuario y contraseña')
    setBusy(true)
    try {
      // App del conductor (APK): sesión real para traer los datos del servidor; en el simulador solo se validan las credenciales
      const u = standalone ? await storeLogin(user, pass) : await checkCredentials(user, pass)
      const role = getState().roles.find((r) => r.id === u.roleId)
      if (!role?.privileges.includes(APP_PRIV)) {
        if (standalone && remote) await storeLogout()
        throw new Error('Tu usuario no tiene acceso a kargo app')
      }
      if (standalone && !remote) setState({ session: { id: u.id, name: u.name, roleId: u.roleId, branchId: u.branchId } }) // modo práctica local
      onLogin({ id: u.id, name: u.name, username: u.username })
    } catch (ex) { setErr(ex.message || 'No se pudo iniciar sesión') } finally { setBusy(false) }
  }
  return (
    <div className="ka-login">
      <div className="ka-brand"><span>kupos</span>.cl<small>kargo app · Conductores</small></div>
      <form onSubmit={submit} className="ka-form">
        <label>Usuario<input value={user} onChange={(e) => { setUser(e.target.value); setErr('') }} placeholder="Usuario" autoComplete="username" autoCapitalize="none" /></label>
        <label>Contraseña<input type="password" value={pass} onChange={(e) => { setPass(e.target.value); setErr('') }} placeholder="Contraseña" autoComplete="current-password" /></label>
        {err && <p className="ka-err">{err}</p>}
        <button className="ka-btn" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar'}</button>
      </form>
      {demo && (
        <div className="ka-practice">
          <p>Usuario de práctica (rol Kargo Officer):</p>
          <button type="button" onClick={() => { setUser('conductor'); setPass('conductor123'); setErr('') }}>conductor · Jorge Huamán (demo)</button>
        </div>
      )}
    </div>
  )
}

// Inicio del conductor (diseño en Figma: «kargo app · Home conductor»)
const ICON_SCAN = 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16'

function ManifestCard({ s, m, onOpen, hot }) {
  const ck = m.driverCheck
  const n = Array.isArray(ck?.scanned) ? ck.scanned.length : Number(ck?.scanned) || 0
  const prog = !ck ? (m.driverScan || []).length : 0 // escaneadas aún sin finalizar
  const total = m.shipmentCodes.length
  return (
    <button className={`ka-mcard${hot ? ' hot' : ''}`} onClick={() => onOpen(m.code)}>
      <span className="ka-mcard-top"><span>{m.code}</span><em className={ck ? (ck.ok ? 'ok' : 'bad') : ''}>{ck ? (ck.ok ? 'Verificado' : 'Con diferencias') : 'En ruta'}</em></span>
      <span className="ka-mroute"><b>{cityName(s, m.originCityId)}</b><svg width="40" height="12" viewBox="0 0 40 12" fill="none" aria-hidden="true"><circle cx="3" cy="6" r="2.5" fill="currentColor" /><path d="M8 6h26" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" /><path d="M32 2l5 4-5 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg><b>{cityName(s, m.destCityId)}</b></span>
      {ck
        ? <span className={`ka-mdone${ck.ok ? '' : ' bad'}`}><span className="ka-mdone-ico">{ck.ok ? '✓' : '!'}</span>{n} de {ck.total} escaneadas · {new Date(ck.at).toTimeString().slice(0, 5)}</span>
        : <>
          {prog > 0 && <span className="ka-mprog"><span><b>{prog}</b> de {total} escaneadas</span><i><em style={{ width: `${Math.min(100, (prog / total) * 100)}%` }} /></i></span>}
          <span className="ka-mbtn"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={ICON_SCAN} /></svg>{prog > 0 ? 'Continuar escaneo' : 'Escanear encomiendas'}</span>
        </>}
    </button>
  )
}

// Deslizar hacia abajo para actualizar: con la lista arriba del todo, arrastrar hacia abajo
// (dedo en el celular, mouse en el simulador) y soltar pasado el umbral vuelve a traer los datos
const PULL_MAX = 96
const PULL_GO = 64
function usePullRefresh(ref, enabled, onRefresh) {
  const [pull, setPull] = useState(0)
  const [busy, setBusy] = useState(false)
  const g = useRef({ y: null, pull: 0, busy: false })
  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return
    const set = (v) => { g.current.pull = v; setPull(v) }
    const start = (y) => { if (!g.current.busy && el.scrollTop <= 0) g.current.y = y }
    const move = (y, e) => {
      if (g.current.y == null) return
      const dy = y - g.current.y
      if (dy <= 0) { if (g.current.pull) set(0); return }
      if (e.cancelable) e.preventDefault()   // evita el rebote/scroll del navegador mientras se tira
      set(Math.min(PULL_MAX, dy * 0.5))
    }
    const end = async () => {
      if (g.current.y == null) return
      g.current.y = null
      if (g.current.pull < PULL_GO) { set(0); return }
      g.current.busy = true; setBusy(true); set(PULL_GO * 0.75)
      const t0 = Date.now()
      try { await onRefresh() } finally {
        await new Promise((r) => setTimeout(r, Math.max(0, 600 - (Date.now() - t0))))
        g.current.busy = false; setBusy(false); set(0)
      }
    }
    const ts = (e) => start(e.touches[0].clientY)
    const tm = (e) => move(e.touches[0].clientY, e)
    const md = (e) => { if (e.button === 0 && !e.target.closest('button, a, input, label')) start(e.clientY) }
    const mm = (e) => move(e.clientY, e)
    el.addEventListener('touchstart', ts, { passive: true })
    el.addEventListener('touchmove', tm, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    el.addEventListener('mousedown', md)
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', end)
    return () => {
      el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm)
      el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end)
      el.removeEventListener('mousedown', md); window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', end)
      g.current.y = null
    }
  }, [ref, enabled, onRefresh])
  return { pull, busy }
}

function PullIndicator({ pull, busy }) {
  if (!pull && !busy) return null
  const ready = pull >= PULL_GO
  return (
    <div className="ka-ptr" style={{ height: pull }} aria-live="polite">
      <span className={`ka-ptr-ico${busy ? ' spin' : ''}`} style={busy ? undefined : { transform: `rotate(${pull * 3}deg)`, opacity: Math.min(1, pull / PULL_GO) }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4.5h-4.5" /></svg>
      </span>
      <small>{busy ? 'Actualizando…' : ready ? 'Suelta para actualizar' : 'Desliza para actualizar'}</small>
    </div>
  )
}

function Home({ s, account, onOpen, hot }) {
  const list = assigned(s, account.name)
  const pending = list.filter((m) => !m.driverCheck)
  const done = list.filter((m) => m.driverCheck)
  const total = list.reduce((a, m) => a + m.shipmentCodes.length, 0)
  return (
    <div className="ka-home">
      <header className="ka-hero">
        <div className="ka-stats">
          <div><b>{list.length}</b><small>{list.length === 1 ? 'Manifiesto' : 'Manifiestos'}</small></div>
          <div><b>{total}</b><small>{total === 1 ? 'Encomienda' : 'Encomiendas'}</small></div>
          <div><b>{done.length}</b><small>{done.length === 1 ? 'Verificado' : 'Verificados'}</small></div>
        </div>
      </header>
      <div className="ka-body">
        {list.length === 0 ? (
          <div className="ka-empty">
            <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 7l9-4 9 4-9 4-9-4Zm0 0v10l9 4 9-4V7M12 11v10" /></svg>
            <p>No tienes encomiendas asignadas en ruta.</p>
          </div>
        ) : <>
          {pending.length > 0 && <h4 className="ka-sec">Por escanear<span>{pending.length}</span></h4>}
          {[...pending, ...done].map((m) => <ManifestCard key={m.code} s={s} m={m} onOpen={onOpen} hot={hot === m.code} />)}
        </>}
      </div>
    </div>
  )
}

function Scanner({ s, driver, code, scanned, onScan, onBack, onFinish }) {
  const m = s.manifests.find((x) => x.code === code)
  const [manual, setManual] = useState('')
  const [details, setDetails] = useState(false)
  const total = m?.shipmentCodes.length || 0
  const n = scanned.length

  if (!m) return <div className="ka-home"><p>El manifiesto ya no está disponible.</p><button className="ka-btn" onClick={onBack}>Volver</button></div>
  // La cámara se abre con el botón central de la barra de abajo; aquí se ve el avance
  return (
    <div className="ka-scan">
      <div className="ka-count">
        <strong>{n}</strong><span>/ {total}</span>
        <small>encomiendas escaneadas</small>
        <div className="ka-bar"><i style={{ width: `${total ? Math.min(100, (n / total) * 100) : 0}%` }} /></div>
      </div>
      <form className="ka-manual" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { onScan(manual); setManual('') } }}>
        <input value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} placeholder="Código de la encomienda" />
        <button>OK</button>
      </form>
      <button className="ka-btn coral" onClick={() => setDetails(true)}>Ver detalles</button>
      <button className="ka-btn" onClick={onFinish}>Finalizar</button>
      {details && <ScanDetails s={s} m={m} scanned={scanned} onClose={() => setDetails(false)} />}
    </div>
  )
}

// Lector del botón central (web). En el APK se usa directamente el lector nativo.
// progress: dentro de un manifiesto, { code, n, total } para ver el avance mientras se escanea
function QuickScan({ onScan, onClose, flash, progress }) {
  const video = useRef(null)
  const last = useRef({ v: '', at: 0 })
  const [manual, setManual] = useState('')
  const [err, setErr] = useState(null)
  const canCam = 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia
  useEffect(() => {
    if (!canCam) return
    let stream, stop = false
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then((st) => {
      stream = st
      if (!video.current) return
      video.current.srcObject = st
      video.current.play()
      const loop = async () => {
        if (stop) return
        try {
          const r = await detector.detect(video.current)
          const v = r[0]?.rawValue
          // El mismo QR frente a la cámara se lee una sola vez cada 2,5 s
          if (v && (v !== last.current.v || Date.now() - last.current.at > 2500)) { last.current = { v, at: Date.now() }; onScan(v) }
        } catch { /* cuadro sin QR */ }
        setTimeout(loop, 350)
      }
      loop()
    }).catch(() => setErr('No se pudo abrir la cámara'))
    return () => { stop = true; stream?.getTracks().forEach((tr) => tr.stop()) }
  }, [])
  return (
    <div className="ka-qs" role="dialog" aria-label="Escanear QR">
      <div className="ka-qs-h"><b>Escanear QR</b><button onClick={onClose} aria-label="Cerrar">×</button></div>
      <div className="ka-view">
        {canCam && !err ? <video ref={video} playsInline muted /> : (
          <div className="ka-view-ph"><span className="ka-line" /><p>{err || 'Escanea con el panel de la derecha o ingresa el código'}</p></div>
        )}
        <span className="ka-corner tl" /><span className="ka-corner tr" /><span className="ka-corner bl" /><span className="ka-corner br" />
      </div>
      {progress ? (
        <div className="ka-qs-prog">
          <span><b>{progress.n}</b> / {progress.total} encomiendas escaneadas</span>
          <i><em style={{ width: `${progress.total ? Math.min(100, (progress.n / progress.total) * 100) : 0}%` }} /></i>
        </div>
      ) : <p className="ka-qs-hint">Apunta al QR de una encomienda para sumarla a su manifiesto, o al QR del manifiesto para abrirlo.</p>}
      {flash && <div className={`ka-qs-last ${flash.kind}`}>{flash.text}</div>}
      <form className="ka-manual" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { onScan(manual); setManual('') } }}>
        <input value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} placeholder={progress ? 'Código de la encomienda' : 'Código de encomienda o manifiesto'} />
        <button>OK</button>
      </form>
      <button className="ka-btn" onClick={onClose}>Listo</button>
    </div>
  )
}

// Ajustes de la app (se guardan en este dispositivo)
function Settings({ prefs, setPrefs, account, roleName }) {
  const toggle = (k) => { const next = { ...prefs, [k]: !prefs[k] }; localStorage.setItem(PREFS, JSON.stringify(next)); setPrefs(next) }
  return (
    <div className="ka-set">
      <h4 className="ka-sec">Ajustes</h4>
      <div className="ka-set-card">
        <label className="ka-set-row">
          <span><b>Vibrar al escanear</b><small>Aviso en el celular al leer cada QR</small></span>
          <input type="checkbox" checked={prefs.vibrate} onChange={() => toggle('vibrate')} />
        </label>
      </div>
      <h4 className="ka-sec">Cuenta</h4>
      <div className="ka-set-card">
        <div className="ka-set-row"><span><b>{account.name}</b><small>{[account.username, roleName].filter(Boolean).join(' · ')}</small></span></div>
      </div>
      <p className="ka-set-ver">kargo app · versión {APP_VERSION}</p>
    </div>
  )
}

// Menú (hamburguesa): logo, usuario, Ajustes, Cerrar Sesión y versión
function Menu({ account, roleName, onSettings, onLogout, onClose }) {
  return (
    <div className="ka-menu-bg" onClick={onClose}>
      <div className="ka-menu" role="dialog" aria-label="Menú" onClick={(e) => e.stopPropagation()}>
        <span className="ka-menu-grip" />
        <img className="ka-menu-logo" src={LOGO} alt="kupos" decoding="async" />
        <div className="ka-menu-user">
          <span className="ka-avatar">{(account.name || '?').trim().charAt(0).toUpperCase()}</span>
          <div><b>{account.name}</b><small>{roleName || 'Conductor'}</small></div>
        </div>
        <button className="ka-menu-item" onClick={onSettings}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
          Ajustes
        </button>
        <button className="ka-menu-item danger" onClick={onLogout}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
          Cerrar Sesión
        </button>
        <p className="ka-menu-ver">Versión {APP_VERSION}</p>
      </div>
    </div>
  )
}

/* ---------- Página: celular simulado + paquetes para escanear ---------- */

// Detalle de las encomiendas del manifiesto: escaneadas y pendientes
function ScanDetails({ s, m, scanned, onClose }) {
  const ships = m.shipmentCodes.map((c) => s.shipments.find((x) => x.code === c) || { code: c, items: [] })
  const done = ships.filter((x) => scanned.includes(x.code))
  const left = ships.filter((x) => !scanned.includes(x.code))
  const row = (x, ok) => (
    <li key={x.code} className={ok ? 'ok' : ''}>
      <span className="ka-det-ico">{ok ? '✓' : ''}</span>
      <div>
        <b>{x.code}</b>
        <small>{(x.items || []).map((i) => `${i.qty > 1 ? `${i.qty} × ` : ''}${i.desc}`).join(', ') || '-'}</small>
        <small>{[branchName(s, x.destBranchId), x.receiver?.name].filter(Boolean).join(' · ')}</small>
      </div>
    </li>
  )
  return (
    <div className="ka-alert-bg" onClick={onClose}>
      <div className="ka-det" role="dialog" aria-label="Detalle de encomiendas" onClick={(e) => e.stopPropagation()}>
        <div className="ka-det-h"><h4>Encomiendas escaneadas</h4><button onClick={onClose} aria-label="Cerrar">×</button></div>
        <p className="ka-det-sub">{done.length} de {ships.length} · {m.code}</p>
        <div className="ka-det-body">
          {done.length === 0 ? <p className="ka-muted">Aún no escaneaste ninguna encomienda.</p> : <ul>{done.map((x) => row(x, true))}</ul>}
          {left.length > 0 && <><h5>{left.length === 1 ? 'Falta 1' : `Faltan ${left.length}`}</h5><ul>{left.map((x) => row(x, false))}</ul></>}
        </div>
        <button className="ka-btn" onClick={onClose}>Cerrar</button>
      </div>
    </div>
  )
}

// standalone: app del conductor a pantalla completa (APK); sin él, simulación del celular dentro de kargo
export default function KargoApp({ standalone = false }) {
  const s = useStore()
  const [simAccount, setAccount] = useState(() => { try { return JSON.parse(sessionStorage.getItem(SESSION)) } catch { return null } })
  // En el APK solo entra una sesión cuyo rol tenga acceso a kargo app
  const appUser = standalone && s.session && s.roles.find((r) => r.id === s.session.roleId)?.privileges.includes(APP_PRIV)
  const account = standalone ? (appUser ? { id: s.session.id, name: s.session.name, branchId: s.session.branchId } : null) : simAccount
  const driver = account?.name || ''
  const [open, setOpen] = useState(null)       // código del manifiesto abierto
  const [scanned, setScanned] = useState([])
  const [flash, setFlash] = useState(null)     // { kind, text }
  const [alert, setAlert] = useState(null)     // resultado de Finalizar
  const [clock, setClock] = useState(() => new Date())
  const [menu, setMenu] = useState(false)       // menú hamburguesa abierto
  const [view, setView] = useState('home')      // 'home' (Tablero) | 'settings' (Ajustes)
  const [prefs, setPrefs] = useState(readPrefs)
  const [quick, setQuick] = useState(false)     // lector del botón central abierto (web)
  const [hot, setHot] = useState(null)          // manifiesto recién actualizado en el Tablero
  const hotTimer = useRef(null)
  const flashTimer = useRef(null)
  const scannedRef = useRef([])
  useEffect(() => { scannedRef.current = scanned }, [scanned])
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 30000); return () => clearInterval(t) }, [])

  const login = (u) => { if (!standalone) { sessionStorage.setItem(SESSION, JSON.stringify(u)); setAccount(u) } }
  const logout = () => {
    if (standalone) storeLogout()
    else { sessionStorage.removeItem(SESSION); setAccount(null) }
    setOpen(null); setScanned([]); setAlert(null); setMenu(false); setView('home')
  }
  // Tablero: vuelve al inicio (si hay un conteo en curso, se confirma antes de dejarlo)
  // El avance de escaneo queda guardado en el manifiesto, así que se puede salir y volver
  const goBoard = () => { setOpen(null); setScanned([]); setAlert(null); setMenu(false); setQuick(false); setView('home') }
  const openSettings = () => { setOpen(null); setScanned([]); setMenu(false); setQuick(false); setView('settings') }
  const roleOf = (id) => s.roles.find((r) => r.id === s.users.find((u) => u.id === id)?.roleId)?.name || ''
  const openManifest = (c) => {
    const prev = getState().manifests.find((x) => x.code === c)?.driverScan || []
    scannedRef.current = prev
    setOpen(c); setScanned(prev); setAlert(null); setView('home'); setMenu(false); setQuick(false)
  }
  const closeManifest = () => { setOpen(null); setScanned([]) }
  const m = open ? s.manifests.find((x) => x.code === open) : null

  const notify = (kind, text) => {
    setFlash({ kind, text })
    clearTimeout(flashTimer.current)
    flashTimer.current = setTimeout(() => setFlash(null), 1800)
    if (prefs.vibrate && navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(kind === 'ok' ? 60 : [80, 60, 80])
  }
  // Acepta el código de la encomienda o el de un bulto (CÓDIGO-01)
  const scan = (raw) => {
    const v = String(raw || '').trim().toUpperCase()
    const cur = getState().manifests.find((x) => x.code === open)
    if (!v || !cur) return
    const hit = cur.shipmentCodes.find((c) => v === c || v.startsWith(`${c}-`))
    if (!hit) return notify('bad', `${v} no pertenece a este manifiesto`)
    if (scannedRef.current.includes(hit)) return notify('warn', `${hit} ya fue escaneada`)
    scannedRef.current = [...scannedRef.current, hit]
    setScanned(scannedRef.current)
    const keep = scannedRef.current
    setState((st) => ({ manifests: st.manifests.map((x) => x.code === cur.code ? { ...x, driverScan: keep } : x) }))
    notify('ok', `${hit} escaneada`)
  }

  const finish = () => {
    const total = m.shipmentCodes.length
    const missing = m.shipmentCodes.filter((c) => !scanned.includes(c))
    setAlert({ ok: missing.length === 0, n: scanned.length, total, missing })
  }
  const save = () => {
    const at = new Date().toISOString()
    const check = { at, driver, scanned, total: alert.total, ok: alert.ok, missing: alert.missing }
    setState((st) => ({ manifests: st.manifests.map((x) => x.code === open ? { ...x, driverCheck: check, driverScan: undefined } : x) }),
      { module: 'kargo app', action: alert.ok ? 'Conteo del conductor correcto' : 'Conteo del conductor con diferencias', record: `Manifest(${open})`, after: `${driver}: ${alert.n}/${alert.total}${alert.missing.length ? `, faltan ${alert.missing.join(', ')}` : ''}` })
    setAlert(null); setOpen(null); setScanned([])
  }

  // QR leído con el botón central: un manifiesto lo abre; una encomienda se suma a su manifiesto en el Tablero
  const quickScan = (raw) => {
    const v = String(raw || '').trim().toUpperCase()
    if (!v) return
    const mine = assigned(getState(), driver)
    const man = mine.find((x) => x.code === v)
    if (man) return openManifest(man.code)
    const mm = mine.find((x) => x.shipmentCodes.some((c) => v === c || v.startsWith(`${c}-`)))
    if (!mm) return notify('bad', `${v} no está en tus manifiestos`)
    if (mm.driverCheck) return notify('warn', `${mm.code} ya fue verificado`)
    const hit = mm.shipmentCodes.find((c) => v === c || v.startsWith(`${c}-`))
    const prev = mm.driverScan || []
    if (prev.includes(hit)) return notify('warn', `${hit} ya fue escaneada`)
    const next = [...prev, hit]
    setState((st) => ({ manifests: st.manifests.map((x) => x.code === mm.code ? { ...x, driverScan: next } : x) }))
    setView('home')
    setHot(mm.code)
    clearTimeout(hotTimer.current)
    hotTimer.current = setTimeout(() => setHot(null), 2200)
    notify('ok', `${hit} · ${mm.code}: ${next.length} de ${mm.shipmentCodes.length}`)
  }
  const centerScan = (raw) => open ? scan(raw) : quickScan(raw)
  // APK: lector nativo (Google ML Kit)
  const nativeQuick = async () => {
    try {
      const { BarcodeScanner, BarcodeFormat } = await import('@capacitor-mlkit/barcode-scanning')
      const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable()
      if (!available) {
        notify('warn', 'Preparando el lector de QR… vuelve a tocar en unos segundos')
        await BarcodeScanner.installGoogleBarcodeScannerModule()
        return
      }
      const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.QrCode] })
      if (barcodes[0]?.rawValue) centerScan(barcodes[0].rawValue)
    } catch (e) {
      if (!/cancel/i.test(e?.message || '')) notify('bad', 'No se pudo abrir la cámara')
    }
  }
  const startQuick = () => { setMenu(false); if (NATIVE) nativeQuick(); else setQuick(true) }

  // Tablero: deslizar hacia abajo para actualizar los manifiestos
  const screenRef = useRef(null)
  const refreshFn = useRef(null)
  refreshFn.current = async () => {
    try { await reloadData(); notify('ok', 'Tablero actualizado') } catch (e) { notify('bad', e.message || 'No se pudo actualizar') }
  }
  const [refresh] = useState(() => () => refreshFn.current())
  const { pull, busy: refreshing } = usePullRefresh(screenRef, !!driver && !open && view === 'home' && !menu && !quick, refresh)

  const hm = clock.toTimeString().slice(0, 5)
  const ships = m ? s.shipments.filter((x) => m.shipmentCodes.includes(x.code)) : []
  const pendingMine = driver ? assigned(s, driver).filter((x) => !x.driverCheck) : []

  return (
    <div className={`ka-page${standalone ? ' ka-standalone' : ''}`}>
      <h1 className="h-page">kargo app</h1>
      <div className="ka-stage">
        <div className={`ka-phone${driver && !open && view === 'home' ? ' is-home' : ''}${driver ? ' has-nav' : ''}`}>
          <div className="ka-notch" />
          <div className="ka-status"><span>{hm}</span><span>▮▮▮ 5G ▭</span></div>
          {/* Sin manifiesto abierto la barra queda vacía (el logo solo se ve en el Menú) */}
          <div className={`ka-appbar${open ? '' : ' empty'}`}>
            {open && (
              <div className="ka-appbar-t">
                <button className="ka-back" onClick={closeManifest} aria-label="Volver al inicio">‹</button>
                {m && <div><b>{m.code}</b><small>{cityName(s, m.originCityId)} → {cityName(s, m.destCityId)}</small></div>}
              </div>
            )}
          </div>
          <div className="ka-screen" ref={screenRef}>
            <PullIndicator pull={pull} busy={refreshing} />
            {!driver ? <Login s={s} onLogin={login} standalone={standalone} />
              : open ? <Scanner s={s} driver={driver} code={open} scanned={scanned} onScan={scan} onBack={closeManifest} onFinish={finish} />
                : view === 'settings' ? <Settings prefs={prefs} setPrefs={setPrefs} account={account} roleName={roleOf(account.id)} />
                  : <Home s={s} account={account} onOpen={openManifest} hot={hot} />}
          </div>
          {driver && (
            <nav className="ka-nav" aria-label="Navegación de la app">
              <button className={!open && view === 'home' && !menu ? 'on' : ''} onClick={goBoard}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>
                Tablero
              </button>
              <button className="ka-nav-scan" onClick={startQuick} aria-label="Escanear QR" title="Escanear QR">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" /><rect x="7.5" y="8" width="9" height="8" rx="2" /><path d="M5 12h14" /></svg>
              </button>
              <button className={menu || view === 'settings' ? 'on' : ''} onClick={() => setMenu(true)} aria-haspopup="dialog">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
                Menú
              </button>
            </nav>
          )}
          {quick && driver && <QuickScan onScan={centerScan} onClose={() => setQuick(false)} flash={flash}
            progress={m ? { code: m.code, n: scanned.length, total: m.shipmentCodes.length } : null} />}
          {menu && driver && <Menu account={account} roleName={roleOf(account.id)} onSettings={openSettings} onLogout={logout} onClose={() => setMenu(false)} />}
          {flash && <div className={`ka-flash ${flash.kind}`}>{flash.text}</div>}
          {alert && (
            <div className="ka-alert-bg">
              <div className={`ka-alert ${alert.ok ? 'ok' : 'bad'}`} role="alertdialog">
                <div className="ka-alert-ico">{alert.ok ? '✓' : '!'}</div>
                <h4>{alert.ok ? 'Conteo correcto' : 'El conteo no coincide'}</h4>
                <p>Escaneaste <b>{alert.n}</b> de <b>{alert.total}</b> encomiendas del manifiesto {m?.code}.</p>
                {!alert.ok && <p className="ka-missing">{alert.missing.length === 1 ? 'Falta 1' : `Faltan ${alert.missing.length}`}: {alert.missing.join(', ')}</p>}
                <div className="ka-alert-b">
                  {!alert.ok && <button className="ka-btn ghost" onClick={() => setAlert(null)}>Seguir escaneando</button>}
                  <button className="ka-btn" onClick={save}>{alert.ok ? 'Aceptar' : 'Finalizar así'}</button>
                </div>
              </div>
            </div>
          )}
          <div className="ka-homebar" />
        </div>

        <aside className="ka-side">
          <h3>Paquetes para escanear</h3>
          {!m ? (pendingMine.length > 0 ? (
            <>
              <p className="muted">Clic en un QR = leerlo con el botón central de la app. El QR del manifiesto lo abre; el de una encomienda la suma a su manifiesto en el Tablero.</p>
              {pendingMine.map((pm) => (
                <div key={pm.code}>
                  <h4 className="ka-qgroup">{pm.code} · {(pm.driverScan || []).length}/{pm.shipmentCodes.length}</h4>
                  <div className="ka-qrs">
                    <button className="ka-qr" onClick={() => quickScan(pm.code)} title={`Escanear ${pm.code}`}>
                      <Qr text={pm.code} size={92} />
                      <b>{pm.code}</b>
                      <small>QR del manifiesto</small>
                    </button>
                    {pm.shipmentCodes.map((c) => (
                      <button key={c} className={`ka-qr ${(pm.driverScan || []).includes(c) ? 'done' : ''}`} onClick={() => quickScan(c)} title={`Escanear ${c}`}>
                        <Qr text={c} size={92} />
                        <b>{c}</b>
                        <small>{branchName(s, s.shipments.find((x) => x.code === c)?.destBranchId)}</small>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </>
          ) : <p className="muted">Abre un manifiesto en el celular para ver aquí los QR de sus encomiendas. Haz clic en un QR para escanearlo.</p>) : (
            <>
              <p className="muted">Clic en un QR = escanearlo con el celular. Manifiesto {m.code} · {ships.length} encomiendas.</p>
              <div className="ka-qrs">
                {ships.map((x) => (
                  <button key={x.code} className={`ka-qr ${scanned.includes(x.code) ? 'done' : ''}`} onClick={() => scan(x.code)} title={`Escanear ${x.code}`}>
                    <Qr text={x.code} size={92} />
                    <b>{x.code}</b>
                    <small>{branchName(s, x.destBranchId)}</small>
                  </button>
                ))}
                <button className="ka-qr other" onClick={() => scan('CP-00000000-X')} title="Probar un paquete que no es de este manifiesto">
                  <Qr text="CP-00000000-X" size={92} />
                  <b>CP-00000000-X</b>
                  <small>De otro manifiesto</small>
                </button>
              </div>
            </>
          )}
          {s.manifests.some((x) => x.driverCheck) && (
            <>
              <h3 className="ka-h3">Últimos conteos de conductores</h3>
              <ul className="ka-log">
                {s.manifests.filter((x) => x.driverCheck).sort((a, b) => b.driverCheck.at.localeCompare(a.driverCheck.at)).slice(0, 5).map((x) => (
                  <li key={x.code}><b>{x.code}</b> · {x.driverCheck.driver} · {x.driverCheck.scanned.length}/{x.driverCheck.total}
                    <em className={x.driverCheck.ok ? 'ok' : 'bad'}>{x.driverCheck.ok ? 'Correcto' : 'Con diferencias'}</em><small>{fmtDateTime(x.driverCheck.at)}</small></li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
