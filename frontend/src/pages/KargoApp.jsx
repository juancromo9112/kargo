import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useStore, setState, getState, branchName, checkCredentials, remote, login as storeLogin, logout as storeLogout, reloadData } from '../data/store.js'
import { stopsOf, unloadOf, unloadPending, stopOfCode, UnloadCard, UnloadScreen, IncidentForm, UnloadClose, ReceiverScreen } from './KargoUnload.jsx'
import DeliveryView from './KargoDelivery.jsx'
import pkg from '../../package.json'

/*
  kargo app: módulo de los conductores (celular o web). Aquí se muestra dentro de un celular simulado.
  1) El conductor inicia sesión con su usuario y contraseña de kargo (rol con acceso a kargo app, p. ej. Kargo Officer).  2) En su inicio ve los manifiestos «En ruta» asignados a él (si no hay, nada).
  3) Abre uno y escanea el QR de cada encomienda (el QR del ticket = código de la encomienda); se va contando.
  4) Al Finalizar, una alerta dice si lo escaneado corresponde al total de encomiendas del manifiesto.
  El resultado queda guardado en el manifiesto (driverCheck) y en la auditoría.
  5) DESCARGA (KargoUnload.jsx, separada de la carga): con la carga finalizada, el manifiesto pasa a «Por descargar»;
     se descarga una agencia (parada) por vez, con su conteo y novedades (faltante, dañada, sobrante, con foto)
     guardadas en driverUnload[agencia]. Recepción de Manifiesto las muestra a cada agencia.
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
// En ruta: carga y descarga. Si una agencia ya lo recibió (parcial o completo), sigue mientras falte descargar alguna parada
const active = (s, m) => m.status === 'En ruta' || (!!m.driverCheck && ['Recibido parcial', 'Recibido'].includes(m.status) && unloadPending(s, m))
const assigned = (s, driver, now = Date.now()) => s.manifests.filter((m) => active(s, m) && [m.driver1, m.driver2].some((d) => d && d !== '-' && norm(d) === norm(driver)) && visible(s, m, now))
// Etapa del manifiesto para el conductor: primero la carga, luego la descarga
const stageOf = (s, m) => !m.driverCheck ? 'load' : unloadPending(s, m) ? 'unload' : 'done'
const cityName = (s, id) => s.cities.find((c) => c.id === id)?.name || '-'

/* ---------- Pantallas del celular ---------- */

// Logotipo de kargo: la palabra en gris oscuro con tres puntos bajo la «k» (misma línea que konnect)
function KargoLogo() {
  return <span className="ka-wordmark" role="img" aria-label="kargo">kargo<i aria-hidden="true"><em /><em /><em /></i></span>
}

// Menú: botón de la esquina superior izquierda (en el encabezado naranja de cada pantalla)
function MenuButton({ onClick, on }) {
  return (
    <button type="button" className={'ka-hero-menu' + (on ? ' on' : '')} onClick={onClick} aria-haspopup="dialog" aria-label="Menú" title="Menú">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
    </button>
  )
}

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
      <div className="ka-brand"><KargoLogo /><small>by kupos.cl</small></div>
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

// Tira de días del Tablero (como «DIC. 21 LUN.»): hoy y los próximos días; el calendario elige cualquier otra fecha
const MES = ['ENE.', 'FEB.', 'MAR.', 'ABR.', 'MAY.', 'JUN.', 'JUL.', 'AGO.', 'SEPT.', 'OCT.', 'NOV.', 'DIC.']
const DIA = ['DOM.', 'LUN.', 'MAR.', 'MIÉ.', 'JUE.', 'VIE.', 'SÁB.']
const ymdOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dateOf = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d) }
const STRIP_DAYS = 14

function DayStrip({ day, setDay }) {
  const today = ymdOf(new Date())
  // Empieza hoy; si la fecha del calendario cae fuera de la tira, la tira empieza en esa fecha
  const t0 = dateOf(today)
  const last = ymdOf(new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + STRIP_DAYS - 1))
  const start = dateOf(day < today || day > last ? day : today)
  const days = Array.from({ length: STRIP_DAYS }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  const ref = useRef(null)
  // El día elegido queda visible en la tira
  useEffect(() => { ref.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [day])
  return (
    <div className="ka-days" ref={ref}>
      <label className="ka-day-cal" title="Elegir fecha">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 16H5V10h14v10Zm0-12H5V6h14v2Z" /></svg>
        <input type="date" value={day} aria-label="Elegir fecha" onClick={(e) => e.currentTarget.showPicker?.()} onChange={(e) => e.target.value && setDay(e.target.value)} />
      </label>
      {days.map((d) => {
        const k = ymdOf(d)
        return (
          <button key={k} type="button" className={k === day ? 'on' : ''} onClick={() => setDay(k)} aria-pressed={k === day}>
            <small>{MES[d.getMonth()]}</small><b>{d.getDate()}</b><small>{DIA[d.getDay()]}</small>
          </button>
        )
      })}
    </div>
  )
}

function Home({ s, account, onOpen, onOpenStop, hot, tab: tabProp, setTab: setTabProp, day: dayProp, setDay: setDayProp, onRefresh, menuButton }) {
  const all = assigned(s, account.name)
  const [spin, setSpin] = useState(false)
  const doRefresh = async () => { if (spin || !onRefresh) return; setSpin(true); try { await onRefresh() } finally { setSpin(false) } }
  // El día elegido vive en KargoApp (como la pestaña): por defecto, hoy
  const [ownDay, setOwnDay] = useState(() => ymdOf(new Date()))
  const day = dayProp || ownDay
  const setDay = setDayProp || setOwnDay
  const list = all.filter((m) => (dayOf(m) || '').slice(0, 10) === day)
  const pending = list.filter((m) => stageOf(s, m) === 'load')     // por cargar
  const toUnload = list.filter((m) => stageOf(s, m) === 'unload')  // carga verificada, falta descargar
  const unloaded = list.filter((m) => stageOf(s, m) === 'done')    // todas sus paradas descargadas
  // Tres pestañas (flechas) para moverse entre procesos sin bajar: carga → descarga → descargados
  const tabs = [
    { id: 'load', label: 'Cargar', items: pending, empty: 'No tienes manifiestos por cargar.' },
    { id: 'unload', label: 'Descargar', items: toUnload, empty: 'No tienes manifiestos por descargar.' },
    { id: 'done', label: 'Histórico', items: unloaded, empty: 'Aún no terminas ninguna descarga.' }
  ]
  // La pestaña vive en KargoApp: al volver de una carga o descarga se regresa a la misma
  // Al abrir la app: Cargar; si no hay nada por cargar y sí por descargar, Descargar (nunca Histórico)
  const [own, setOwn] = useState(null)
  const tab = tabProp || own || (!pending.length && toUnload.length ? 'unload' : 'load')
  const setTab = setTabProp || setOwn
  // Al escanear una encomienda, ir a la pestaña donde está su manifiesto
  useEffect(() => { const hm = hot && all.find((m) => m.code === hot); if (hm) { setTab(stageOf(s, hm)); if (dayOf(hm)) setDay(dayOf(hm).slice(0, 10)) } }, [hot])
  const cur = tabs.find((x) => x.id === tab)
  return (
    <div className="ka-home">
      <header className="ka-hero">
        <div className="ka-hero-row">
          <div className="ka-hero-l">{menuButton}<h2 className="ka-hero-co">Inicio</h2></div>
          <button type="button" className={'ka-hero-btn' + (spin ? ' spin' : '')} onClick={doRefresh} disabled={spin} aria-label="Actualizar" title="Actualizar">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v5h-5" /></svg>
          </button>
        </div>
      </header>
      <div className="ka-body">
        {all.length === 0 ? (
          <div className="ka-empty">
            <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 7l9-4 9 4-9 4-9-4Zm0 0v10l9 4 9-4V7M12 11v10" /></svg>
            <p>No tienes encomiendas asignadas en ruta.</p>
          </div>
        ) : <>
          <div className="ka-board-top">
            <nav className="ka-ltabs" role="tablist" aria-label="Procesos">
              {tabs.map((x) => (
                <button key={x.id} role="tab" aria-selected={tab === x.id} className={tab === x.id ? 'on' : ''} onClick={() => setTab(x.id)}>
                  {x.label}
                </button>
              ))}
            </nav>
            <DayStrip day={day} setDay={(d) => { setTab(tab); setDay(d) }} />
          </div>
          {cur.items.length === 0 && (
            <div className="ka-day-empty">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></svg>
              <p>{cur.empty.replace(/\.$/, '')} para este día.</p>
            </div>
          )}
          {tab === 'load' && pending.map((m) => <ManifestCard key={m.code} s={s} m={m} onOpen={onOpen} hot={hot === m.code} />)}
          {tab === 'unload' && toUnload.map((m) => <UnloadCard key={m.code} s={s} m={m} onOpenStop={onOpenStop} hot={hot === m.code} cityName={cityName} />)}
          {tab === 'done' && unloaded.map((m) => <UnloadCard key={m.code} s={s} m={m} onOpenStop={onOpenStop} cityName={cityName} collapsible />)}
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
// title/hint/placeholder/formats: el mismo lector sirve para leer el código del DNI (Entrega al destinatario)
function QuickScan({ onScan, onClose, flash, progress, title = 'Escanear QR', hint, placeholder, formats = ['qr_code'] }) {
  const video = useRef(null)
  const last = useRef({ v: '', at: 0 })
  const [manual, setManual] = useState('')
  const [err, setErr] = useState(null)
  const canCam = 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia
  useEffect(() => {
    if (!canCam) return
    let stream, stop = false
    const detector = new window.BarcodeDetector({ formats })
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
    <div className="ka-qs" role="dialog" aria-label={title}>
      <div className="ka-qs-h"><b>{title}</b><button onClick={onClose} aria-label="Cerrar">×</button></div>
      <div className="ka-view">
        {canCam && !err ? <video ref={video} playsInline muted /> : (
          <div className="ka-view-ph"><span className="ka-line" />{err && <p>{err}</p>}</div>
        )}
        <span className="ka-corner tl" /><span className="ka-corner tr" /><span className="ka-corner bl" /><span className="ka-corner br" />
      </div>
      {progress ? (
        <div className="ka-qs-prog">
          <span><b>{progress.n}</b> / {progress.total} {progress.label || 'encomiendas escaneadas'}</span>
          <i><em style={{ width: `${progress.total ? Math.min(100, (progress.n / progress.total) * 100) : 0}%` }} /></i>
        </div>
      ) : <p className="ka-qs-hint">{hint || 'Apunta al QR de una encomienda para sumarla a su manifiesto, o al QR del manifiesto para abrirlo.'}</p>}
      {flash && <div className={`ka-qs-last ${flash.kind}`}>{flash.text}</div>}
      <form className="ka-manual" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { onScan(manual); setManual('') } }}>
        <input value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} placeholder={placeholder || (progress ? 'Código de la encomienda' : 'Código de encomienda o manifiesto')} />
        <button>OK</button>
      </form>
      <button className="ka-btn" onClick={onClose}>Listo</button>
    </div>
  )
}

// Ajustes de la app (se guardan en este dispositivo)
function Settings({ prefs, setPrefs, account, roleName, menuButton }) {
  const toggle = (k) => { const next = { ...prefs, [k]: !prefs[k] }; localStorage.setItem(PREFS, JSON.stringify(next)); setPrefs(next) }
  return (
    <div className="ka-home">
      <header className="ka-hero"><div className="ka-hero-row"><div className="ka-hero-l">{menuButton}<h2 className="ka-hero-co">Ajustes</h2></div></div></header>
    <div className="ka-set">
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
    </div>
  )
}

/* ---------- Manifiestos (botón central fuera de la carga/descarga) ---------- */

// Todos los manifiestos del conductor: «En curso» (los del Tablero) e «Historial» (terminados u ocultos)
const mine = (s, driver) => s.manifests.filter((m) => m.status !== 'Anulado' && [m.driver1, m.driver2].some((d) => d && d !== '-' && norm(d) === norm(driver)))
const dayOf = (m) => m.travelDate || m.service?.date || (m.date || '').slice(0, 10)
const dmy = (ymd) => (/^\d{4}-\d{2}-\d{2}$/.test(ymd || '') ? ymd.split('-').reverse().join('/') : '-')
const loadedCodes = (m) => (Array.isArray(m.driverCheck?.scanned) ? m.driverCheck.scanned : m.driverScan || [])
const unloadedOf = (s, m) => stopsOf(s, m).flatMap((st) => { const u = unloadOf(m, st.branchId); return u.done ? u.done.scanned : u.scan || [] })
const STAGE = { load: ['Por cargar', ''], unload: ['Por descargar', 'mid'], done: ['Descargado', 'ok'] }

function ManifestsView({ s, driver, onView, menuButton }) {
  const now = assigned(s, driver)
  const inCourse = new Set(now.map((m) => m.code))
  const history = mine(s, driver).filter((m) => !inCourse.has(m.code)).sort((a, b) => String(dayOf(b)).localeCompare(String(dayOf(a))))
  const [tab, setTab] = useState(now.length ? 'now' : 'history')
  const list = tab === 'now' ? now : history
  return (
    <div className="ka-home">
      <header className="ka-hero">
        <div className="ka-hero-row">
          <div className="ka-hero-l">{menuButton}<h2 className="ka-hero-co">Manifiestos</h2></div>
          <span className="ka-hero-n">{now.length + history.length}</span>
        </div>
      </header>
      <div className="ka-body ka-mlist">
      <nav className="ka-tabs two" role="tablist" aria-label="Manifiestos">
        <button role="tab" aria-selected={tab === 'now'} className={tab === 'now' ? 'on' : ''} onClick={() => setTab('now')}><span>En curso ({now.length})</span></button>
        <button role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}><span>Historial ({history.length})</span></button>
      </nav>
      {list.length === 0 && <p className="ka-tab-empty">{tab === 'now' ? 'No tienes manifiestos en curso.' : 'Aún no hay manifiestos en tu historial.'}</p>}
      {list.map((m) => {
        const stage = m.driverCheck || m.status === 'En ruta' ? stageOf(s, m) : null
        const [label, cls] = stage ? STAGE[stage] : [m.status, '']
        return (
          <button key={m.code} className="ka-ml-item" onClick={() => onView(m.code)}>
            <span className="ka-mcard-top"><span>{m.code}</span><em className={cls}>{label}</em></span>
            <span className="ka-ml-route"><b>{cityName(s, m.originCityId)}</b><i aria-hidden="true">→</i><b>{cityName(s, m.destCityId)}</b></span>
            <span className="ka-ml-meta">{dmy(dayOf(m))}{m.service?.time ? ` · ${m.service.time}` : ''} · {m.shipmentCodes.length} encomienda{m.shipmentCodes.length === 1 ? '' : 's'}{m.vehicle && m.vehicle !== '-' ? ` · ${m.vehicle}` : ''}</span>
          </button>
        )
      })}
      </div>
    </div>
  )
}

// Detalle de un manifiesto: datos del viaje y sus encomiendas con lo cargado y descargado
function ManifestSheet({ s, m, active, onOpen, onOpenStop, onClose }) {
  const stage = stageOf(s, m)
  const loaded = loadedCodes(m)
  const unloaded = unloadedOf(s, m)
  const received = stopsOf(s, m).map((st) => ({ ...st, r: unloadOf(m, st.branchId).done?.receiver })).filter((st) => st.r)
  const next = stage === 'unload' ? stopsOf(s, m).find((x) => !unloadOf(m, x.branchId).done) : null
  const info = [
    ['Fecha', `${dmy(dayOf(m))}${m.service?.time ? ` · ${m.service.time}` : ''}`],
    ['Bus / placa', [m.service?.bus, m.vehicle && m.vehicle !== '-' ? m.vehicle : ''].filter(Boolean).join(' · ') || '-'],
    ['Conductores', [m.driver1, m.driver2].filter((d) => d && d !== '-').join(', ') || '-']
  ]
  return (
    <div className="ka-alert-bg" onClick={onClose}>
      <div className="ka-det" role="dialog" aria-label={`Manifiesto ${m.code}`} onClick={(e) => e.stopPropagation()}>
        <div className="ka-det-h"><h4>{m.code}</h4><button onClick={onClose} aria-label="Cerrar">×</button></div>
        <p className="ka-det-sub ka-ms-sub"><span>{cityName(s, m.originCityId)} → {cityName(s, m.destCityId)}</span><em>{m.status}</em></p>
        <div className="ka-det-body">
          <dl className="ka-ms-info">{info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {received.length > 0 && <>
            <h5>Recibido por</h5>
            {received.map((st) => (
              <div key={st.branchId} className="ka-recv-row">
                <div><b>{st.r.name}</b><small>{st.name} · {dmy(ymdOf(new Date(st.r.at)))} {new Date(st.r.at).toTimeString().slice(0, 5)}</small></div>
                <img src={st.r.signature} alt={`Firma de ${st.r.name}`} />
              </div>
            ))}
          </>}
          <h5>Encomiendas ({m.shipmentCodes.length})</h5>
          <ul>
            {m.shipmentCodes.map((c) => {
              const x = s.shipments.find((y) => y.code === c) || { code: c, items: [] }
              const st = unloaded.includes(c) ? ['Descargada', 'ok'] : loaded.includes(c) ? ['Cargada', 'mid'] : ['Pendiente', '']
              return (
                <li key={c} className={st[1] === 'ok' ? 'ok' : ''}>
                  <div className="ka-ms-ship">
                    <b>{c}<em className={st[1]}>{st[0]}</em></b>
                    <small>{(x.items || []).map((i) => `${i.qty > 1 ? `${i.qty} × ` : ''}${i.desc}`).join(', ') || '-'}</small>
                    <small>{[branchName(s, x.destBranchId), x.receiver?.name].filter(Boolean).join(' · ')}</small>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
        {active && stage === 'load' && <button className="ka-btn" onClick={() => onOpen(m.code)}>{(m.driverScan || []).length ? 'Continuar carga' : 'Cargar encomiendas'}</button>}
        {active && next && <button className="ka-btn" onClick={() => onOpenStop(m.code, next.branchId)}>Descargar en {next.name}</button>}
        {!(active && (stage === 'load' || next)) && <button className="ka-btn ghost" onClick={onClose}>Cerrar</button>}
      </div>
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
// codes/title/sub: en la descarga, solo las encomiendas de la parada
function ScanDetails({ s, m, scanned, onClose, codes = m.shipmentCodes, title = 'Encomiendas escaneadas', sub = m.code }) {
  const ships = codes.map((c) => s.shipments.find((x) => x.code === c) || { code: c, items: [] })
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
        <div className="ka-det-h"><h4>{title}</h4><button onClick={onClose} aria-label="Cerrar">×</button></div>
        <p className="ka-det-sub">{done.length} de {ships.length} · {sub}</p>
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
  const [view, setView] = useState('home')      // 'home' (Tablero) | 'manifests' (Manifiestos) | 'delivery' (Entrega al destinatario) | 'settings' (Ajustes)
  const [docScan, setDocScan] = useState(null)  // lector del código del DNI abierto (web): { cb }
  const [boardTab, setBoardTab] = useState(null) // pestaña del Tablero (Cargar / Descargar / Histórico)
  const [boardDay, setBoardDay] = useState(null) // día elegido en la tira de fechas del Tablero (null = hoy)
  const dayOfCode = (c) => { const x = getState().manifests.find((y) => y.code === c); const d = x && dayOf(x); return d ? d.slice(0, 10) : null }
  const [sheet, setSheet] = useState(null)      // manifiesto cuyo detalle se ve en «Manifiestos»
  const [prefs, setPrefs] = useState(readPrefs)
  const [quick, setQuick] = useState(false)     // lector del botón central abierto (web)
  const [hot, setHot] = useState(null)          // manifiesto recién actualizado en el Tablero
  // Descarga (separada de la carga): parada abierta { code, branchId }, cierre, novedad y detalle
  const [unload, setUnload] = useState(null)
  const [uAlert, setUAlert] = useState(null)
  const [recv, setRecv] = useState(null)        // descarga terminada, a la espera del nombre y la firma de quien recibe
  const [incForm, setIncForm] = useState(false)
  const [uDetails, setUDetails] = useState(false)
  const [stray, setStray] = useState('')        // último código leído que no es de esta parada (para «Sobrante»)
  const hotTimer = useRef(null)
  const flashTimer = useRef(null)
  const scannedRef = useRef([])
  useEffect(() => { scannedRef.current = scanned }, [scanned])
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 30000); return () => clearInterval(t) }, [])

  const login = (u) => { if (!standalone) { sessionStorage.setItem(SESSION, JSON.stringify(u)); setAccount(u) } }
  const logout = () => {
    if (standalone) storeLogout()
    else { sessionStorage.removeItem(SESSION); setAccount(null) }
    setOpen(null); setScanned([]); setAlert(null); setMenu(false); setView('home'); closeUnload()
    setBoardTab(null); setBoardDay(null) // el próximo ingreso empieza en la pestaña por defecto
  }
  // Tablero: vuelve al inicio (si hay un conteo en curso, se confirma antes de dejarlo)
  // El avance de escaneo queda guardado en el manifiesto, así que se puede salir y volver
  const goBoard = () => { setOpen(null); setScanned([]); setAlert(null); setMenu(false); setQuick(false); setSheet(null); setView('home'); closeUnload() }
  const openManifests = () => { setOpen(null); setScanned([]); setAlert(null); setMenu(false); setQuick(false); setSheet(null); setView('manifests'); closeUnload() }
  const openDelivery = () => { setOpen(null); setScanned([]); setAlert(null); setMenu(false); setQuick(false); setSheet(null); setView('delivery'); closeUnload() }
  const openSettings = () => { setOpen(null); setScanned([]); setMenu(false); setQuick(false); setSheet(null); setView('settings'); closeUnload() }
  const roleOf = (id) => s.roles.find((r) => r.id === s.users.find((u) => u.id === id)?.roleId)?.name || ''
  const openManifest = (c) => {
    const prev = getState().manifests.find((x) => x.code === c)?.driverScan || []
    scannedRef.current = prev
    closeUnload(); setOpen(c); setScanned(prev); setAlert(null); setView('home'); setMenu(false); setQuick(false); setSheet(null); setBoardTab('load'); setBoardDay(dayOfCode(c))
  }
  const closeManifest = () => { setOpen(null); setScanned([]) }
  const m = open ? s.manifests.find((x) => x.code === open) : null

  /* ---------- Descarga por agencia (no se mezcla con la carga) ---------- */
  const um = unload ? s.manifests.find((x) => x.code === unload.code) : null
  const ustop = um ? stopsOf(s, um).find((x) => x.branchId === unload.branchId) : null
  const uscan = um && ustop ? unloadOf(um, ustop.branchId).scan || [] : []
  function closeUnload() { setUnload(null); setUAlert(null); setRecv(null); setIncForm(false); setUDetails(false); setStray('') }
  const openStop = (code, branchId) => {
    setOpen(null); setScanned([]); setAlert(null); setMenu(false); setQuick(false); setSheet(null); setView('home')
    setUAlert(null); setRecv(null); setIncForm(false); setUDetails(false); setStray('')
    setUnload({ code, branchId })
    const um0 = getState().manifests.find((x) => x.code === code)
    setBoardTab(um0 && stageOf(getState(), um0) === 'done' ? 'done' : 'unload')
    setBoardDay(dayOfCode(code))
  }
  // Cambia los datos de descarga de una parada (guardados en el manifiesto)
  const patchStop = (code, branchId, fn) => setState((st) => ({
    manifests: st.manifests.map((x) => {
      if (x.code !== code) return x
      const cur = (x.driverUnload || {})[branchId] || {}
      return { ...x, driverUnload: { ...(x.driverUnload || {}), [branchId]: fn(cur) } }
    })
  }))
  // Escaneo dentro de una parada: solo cuenta lo que baja en esa agencia
  const scanUnload = (raw) => {
    const v = String(raw || '').trim().toUpperCase()
    const st = getState()
    const cur = st.manifests.find((x) => x.code === unload?.code)
    if (!v || !cur) return
    const stop = stopsOf(st, cur).find((x) => x.branchId === unload.branchId)
    const hit = cur.shipmentCodes.find((c) => v === c || v.startsWith(`${c}-`))
    if (!hit) { setStray(v); return notify('bad', `${v} no pertenece a este manifiesto`) }
    if (!stop.codes.includes(hit)) { setStray(hit); return notify('warn', `${hit} va a ${branchName(st, stopOfCode(st, cur, hit)?.branchId)}: no se baja aquí`) }
    const prev = unloadOf(cur, stop.branchId).scan || []
    if (prev.includes(hit)) return notify('warn', `${hit} ya fue descargada`)
    patchStop(cur.code, stop.branchId, (u) => ({ ...u, scan: [...(u.scan || []), hit] }))
    notify('ok', `${hit} descargada`)
  }
  const addIncident = (inc) => {
    patchStop(unload.code, unload.branchId, (u) => ({ ...u, incidents: [...(u.incidents || []), inc] }))
    setIncForm(false); setStray('')
    notify('ok', `Novedad registrada: ${inc.type} ${inc.code}`)
  }
  const removeIncident = (id) => patchStop(unload.code, unload.branchId, (u) => ({ ...u, incidents: (u.incidents || []).filter((x) => x.id !== id) }))
  const finishUnload = () => {
    const u = unloadOf(um, ustop.branchId)
    const done = u.scan || []
    const missing = ustop.codes.filter((c) => !done.includes(c))
    const res = { ok: missing.length === 0, n: done.length, total: ustop.codes.length, missing, incidents: u.incidents || [] }
    // Todo escaneado: pasa directo al nombre y la firma de quien recibe; si falta algo, se confirma antes
    if (res.ok) setRecv(res)
    else setUAlert(res)
  }
  const saveUnload = (uAlert, receiver) => {
    const at = new Date().toISOString()
    const u = unloadOf(um, ustop.branchId)
    const reported = u.incidents || []
    // Lo que no se escaneó y no tiene novedad queda como «Faltante»
    const auto = uAlert.missing.filter((c) => !reported.some((x) => x.type === 'Faltante' && x.code === c))
      .map((c, i) => ({ id: `i${Date.now().toString(36)}${i}`, type: 'Faltante', code: c, note: 'No se escaneó al descargar', photo: null, at }))
    const incidents = [...reported, ...auto]
    const result = { at, driver, scanned: u.scan || [], total: ustop.codes.length, ok: uAlert.ok, missing: uAlert.missing, incidents, receiver: { ...receiver, at } }
    const label = incidents.length ? `${incidents.length} novedad(es): ${incidents.map((x) => `${x.type} ${x.code}`).join(', ')}` : 'sin novedades'
    setState((st) => ({
      manifests: st.manifests.map((x) => x.code === um.code
        ? { ...x, driverUnload: { ...(x.driverUnload || {}), [ustop.branchId]: { done: result } } } : x)
    }), { module: 'kargo app', action: uAlert.ok ? 'Descarga del conductor correcta' : 'Descarga del conductor con diferencias', record: `Manifest(${um.code})`,
      after: `${driver} · ${ustop.name}: ${result.scanned.length}/${result.total}, ${label}. Recibió ${receiver.name}` })
    notify(uAlert.ok && !incidents.length ? 'ok' : 'warn', `Descarga en ${ustop.name} finalizada`)
    // Vuelve a la pestaña donde quedó el manifiesto: Descargar si le faltan paradas, Histórico si ya terminó
    const um1 = getState().manifests.find((x) => x.code === um.code)
    setBoardTab(um1 && stageOf(getState(), um1) === 'done' ? 'done' : 'unload')
    closeUnload()
  }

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
    const st0 = getState()
    const man = mine.find((x) => x.code === v)
    if (man) {
      // QR del manifiesto: en carga lo abre; ya cargado, abre la primera parada por descargar
      const stage = stageOf(st0, man)
      if (stage === 'load') return openManifest(man.code)
      const next = stopsOf(st0, man).find((x) => !unloadOf(man, x.branchId).done)
      return next ? openStop(man.code, next.branchId) : notify('warn', `${man.code} ya fue descargado`)
    }
    const mm = mine.find((x) => x.shipmentCodes.some((c) => v === c || v.startsWith(`${c}-`)))
    if (!mm) return notify('bad', `${v} no está en tus manifiestos`)
    const hit = mm.shipmentCodes.find((c) => v === c || v.startsWith(`${c}-`))
    if (mm.driverCheck) {
      // Manifiesto ya cargado: la encomienda se descarga en la parada de su agencia
      const stop = stopOfCode(st0, mm, hit)
      const u = unloadOf(mm, stop.branchId)
      if (u.done) return notify('warn', `La descarga en ${stop.name} ya fue finalizada`)
      if ((u.scan || []).includes(hit)) return notify('warn', `${hit} ya fue descargada`)
      patchStop(mm.code, stop.branchId, (x) => ({ ...x, scan: [...(x.scan || []), hit] }))
      setView('home'); setHot(mm.code)
      clearTimeout(hotTimer.current)
      hotTimer.current = setTimeout(() => setHot(null), 2200)
      return notify('ok', `${hit} descargada en ${stop.name}: ${(u.scan || []).length + 1} de ${stop.codes.length}`)
    }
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
  const centerScan = (raw) => open ? scan(raw) : unload ? scanUnload(raw) : quickScan(raw)
  // APK: lector nativo (Google ML Kit)
  const nativeQuick = () => nativeScan(['QrCode'], centerScan)
  // Lee un código con el lector nativo; formats: nombres de BarcodeFormat (QrCode, Pdf417…)
  const nativeScan = async (formats, cb) => {
    try {
      const { BarcodeScanner, BarcodeFormat } = await import('@capacitor-mlkit/barcode-scanning')
      const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable()
      if (!available) {
        notify('warn', 'Preparando el lector de QR… vuelve a tocar en unos segundos')
        await BarcodeScanner.installGoogleBarcodeScannerModule()
        return
      }
      const { barcodes } = await BarcodeScanner.scan({ formats: formats.map((f) => BarcodeFormat[f]) })
      if (barcodes[0]?.rawValue) cb(barcodes[0].rawValue)
    } catch (e) {
      if (!/cancel/i.test(e?.message || '')) notify('bad', 'No se pudo abrir la cámara')
    }
  }
  // Código del DNI (QR o PDF417 del reverso): en el APK, lector nativo; en la web, la cámara del lector
  const scanDoc = (cb) => { if (NATIVE) nativeScan(['QrCode', 'Pdf417'], cb); else setDocScan({ cb }) }
  const myRole = s.users.find((u) => u.id === account?.id)?.roleId || s.session?.roleId
  const payTypes = (s.paymentByRole?.[myRole] || ['Efectivo']).filter((p) => p !== 'Por pagar')
  const menuButton = <MenuButton onClick={() => setMenu(true)} on={menu} />
  const startQuick = () => { setMenu(false); if (NATIVE) nativeQuick(); else setQuick(true) }

  // Tablero: deslizar hacia abajo para actualizar los manifiestos
  const screenRef = useRef(null)
  const refreshFn = useRef(null)
  refreshFn.current = async () => {
    try { await reloadData(); notify('ok', 'Tablero actualizado') } catch (e) { notify('bad', e.message || 'No se pudo actualizar') }
  }
  const [refresh] = useState(() => () => refreshFn.current())
  const { pull, busy: refreshing } = usePullRefresh(screenRef, !!driver && !open && !unload && (view === 'home' || view === 'manifests') && !menu && !quick && !sheet, refresh)

  const hm = clock.toTimeString().slice(0, 5)
  const ships = m ? s.shipments.filter((x) => m.shipmentCodes.includes(x.code)) : []
  // Panel del simulador: manifiestos por cargar o por descargar

  return (
    <div className={`ka-page${standalone ? ' ka-standalone' : ''}`}>
      <div className="ka-stage">
        <div className={`ka-phone${driver && !open && !unload && ['home', 'manifests', 'delivery', 'settings'].includes(view) ? ' is-home' : ''}${driver ? ' has-nav' : ''}`}>
          <div className="ka-notch" />
          <div className="ka-status"><span>{hm}</span><span>▮▮▮ 5G ▭</span></div>
          {/* Sin manifiesto abierto la barra queda vacía (el logo solo se ve en el Menú) */}
          <div className={`ka-appbar${open || unload ? '' : ' empty'}`}>
            {open && (
              <div className="ka-appbar-t">
                <button className="ka-back" onClick={closeManifest} aria-label="Volver al inicio">‹</button>
                {m && <div><b>{m.code}</b><small>{cityName(s, m.originCityId)} → {cityName(s, m.destCityId)}</small></div>}
              </div>
            )}
            {!open && unload && (
              <div className="ka-appbar-t">
                <button className="ka-back" onClick={recv ? () => setRecv(null) : closeUnload} aria-label={recv ? 'Volver a la descarga' : 'Volver al inicio'}>‹</button>
                {um && <div><b>{um.code}</b><small>Descarga · {ustop?.name || '-'}</small></div>}
              </div>
            )}
          </div>
          <div className="ka-screen" ref={screenRef}>
            <PullIndicator pull={pull} busy={refreshing} />
            {!driver ? <Login s={s} onLogin={login} standalone={standalone} />
              : open ? <Scanner s={s} driver={driver} code={open} scanned={scanned} onScan={scan} onBack={closeManifest} onFinish={finish} />
                : unload ? (um && ustop && !unloadOf(um, ustop.branchId).done
                  ? recv ? <ReceiverScreen stop={ustop} result={recv} onSave={(r) => saveUnload(recv, r)} />
                  : <UnloadScreen s={s} m={um} stop={ustop} onScan={scanUnload} onReport={() => setIncForm(true)} onRemoveIncident={removeIncident} onDetails={() => setUDetails(true)} onFinish={finishUnload} />
                  : <div className="ka-home"><p>Esta parada ya no está disponible.</p><button className="ka-btn" onClick={closeUnload}>Volver</button></div>)
                : view === 'manifests' ? <ManifestsView s={s} driver={driver} onView={setSheet} menuButton={menuButton} />
                : view === 'delivery' ? <DeliveryView s={s} account={account} payTypes={payTypes} onScanDoc={scanDoc} notify={notify} menuButton={menuButton} />
                : view === 'settings' ? <Settings prefs={prefs} setPrefs={setPrefs} account={account} roleName={roleOf(account.id)} menuButton={menuButton} />
                  : <Home s={s} account={account} onOpen={openManifest} onOpenStop={openStop} hot={hot} tab={boardTab} setTab={setBoardTab} day={boardDay} setDay={setBoardDay} onRefresh={refresh} menuButton={menuButton} />}
          </div>
          {driver && (
            <nav className="ka-nav" aria-label="Navegación de la app">
              <button className={!open && view === 'home' && !menu ? 'on' : ''} onClick={goBoard}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>
                Tablero
              </button>
              {/* Scan solo dentro de una carga o descarga; en el resto, acceso a los manifiestos */}
              {open || unload ? (
                <button className="ka-nav-scan" disabled={!!recv} onClick={startQuick} aria-label="Escanear QR" title="Escanear QR">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" /><rect x="7.5" y="8" width="9" height="8" rx="2" /><path d="M5 12h14" /></svg>
                </button>
              ) : (
                <button className={`ka-nav-scan ka-nav-mf${view === 'manifests' && !menu ? ' on' : ''}`} onClick={openManifests} aria-label="Manifiestos" title="Manifiestos">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3" /></svg>
                </button>
              )}
              {/* Entrega al destinatario (la Entrega del final de la descarga es al encargado de la oficina) */}
              <button className={!open && !unload && view === 'delivery' && !menu ? 'on' : ''} onClick={openDelivery}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11.5V7.5L12 3 4 7.5v9l8 4.5 1.5-.8M4 7.5l8 4.5 8-4.5M12 12v9M15 17.5l2.2 2.2L21.5 15" /></svg>
                Entrega
              </button>
            </nav>
          )}
          {docScan && driver && <QuickScan title="Escanear DNI" formats={['qr_code', 'pdf417']} placeholder="N° de DNI o RUC"
            hint="Apunta al código del DNI de quien retira (QR o código de barras del reverso)." flash={flash}
            onScan={(raw) => { if (docScan.cb(raw) !== false) setDocScan(null) }} onClose={() => setDocScan(null)} />}
          {quick && driver && <QuickScan onScan={centerScan} onClose={() => setQuick(false)} flash={flash}
            progress={m ? { code: m.code, n: scanned.length, total: m.shipmentCodes.length }
              : um && ustop ? { code: um.code, n: uscan.length, total: ustop.codes.length, label: `encomiendas descargadas en ${ustop.name}` } : null} />}
          {unload && um && ustop && uDetails && <ScanDetails s={s} m={um} scanned={uscan} codes={ustop.codes} title="Encomiendas descargadas" sub={`Descarga · ${ustop.name}`} onClose={() => setUDetails(false)} />}
          {unload && um && ustop && incForm && <IncidentForm stop={ustop} scanned={uscan} stray={stray} onSave={addIncident} onClose={() => setIncForm(false)} />}
          {unload && um && ustop && uAlert && !incForm && <UnloadClose result={{ ...uAlert, incidents: unloadOf(um, ustop.branchId).incidents || [] }} stop={ustop} onContinue={() => setUAlert(null)} onReport={() => setIncForm(true)} onSave={() => { setRecv(uAlert); setUAlert(null) }} />}
          {sheet && driver && s.manifests.find((x) => x.code === sheet) && <ManifestSheet s={s} m={s.manifests.find((x) => x.code === sheet)} active={assigned(s, driver).some((x) => x.code === sheet)} onOpen={openManifest} onOpenStop={openStop} onClose={() => setSheet(null)} />}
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
      </div>
    </div>
  )
}
