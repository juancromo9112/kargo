import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useStore, setState, getState, branchName, fmtDateTime, checkCredentials, remote, login as storeLogin, logout as storeLogout } from '../data/store.js'
import { Qr } from '../components/ManifestPrint.jsx'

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

// El conductor del manifiesto se reconoce por su nombre (sin mayúsculas, tildes ni «(demo)»)
const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(demo\)/gi, '').replace(/\s+/g, ' ').trim().toLowerCase()
const assigned = (s, driver) => s.manifests.filter((m) => m.status === 'En ruta' && [m.driver1, m.driver2].some((d) => d && d !== '-' && norm(d) === norm(driver)))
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

function ManifestCard({ s, m, onOpen }) {
  const ck = m.driverCheck
  const n = Array.isArray(ck?.scanned) ? ck.scanned.length : Number(ck?.scanned) || 0
  return (
    <button className="ka-mcard" onClick={() => onOpen(m.code)}>
      <span className="ka-mcard-top"><span>{m.code}</span><em className={ck ? (ck.ok ? 'ok' : 'bad') : ''}>{ck ? (ck.ok ? 'Verificado' : 'Con diferencias') : 'En ruta'}</em></span>
      <span className="ka-mroute"><b>{cityName(s, m.originCityId)}</b><svg width="40" height="12" viewBox="0 0 40 12" fill="none" aria-hidden="true"><circle cx="3" cy="6" r="2.5" fill="currentColor" /><path d="M8 6h26" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" /><path d="M32 2l5 4-5 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg><b>{cityName(s, m.destCityId)}</b></span>
      {ck
        ? <span className={`ka-mdone${ck.ok ? '' : ' bad'}`}><span className="ka-mdone-ico">{ck.ok ? '✓' : '!'}</span>{n} de {ck.total} escaneadas · {new Date(ck.at).toTimeString().slice(0, 5)}</span>
        : <span className="ka-mbtn"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={ICON_SCAN} /></svg>Escanear encomiendas</span>}
    </button>
  )
}

function Home({ s, account, onOpen }) {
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
          {[...pending, ...done].map((m) => <ManifestCard key={m.code} s={s} m={m} onOpen={onOpen} />)}
        </>}
      </div>
    </div>
  )
}

function Scanner({ s, driver, code, scanned, onScan, onBack, onFinish }) {
  const m = s.manifests.find((x) => x.code === code)
  const [manual, setManual] = useState('')
  const [cam, setCam] = useState(null) // null | 'on' | mensaje de error
  const [details, setDetails] = useState(false)
  const video = useRef(null)
  const total = m?.shipmentCodes.length || 0
  const n = scanned.length

  // Cámara real (celulares con BarcodeDetector); en la computadora se escanea con el panel de la derecha
  useEffect(() => {
    if (cam !== 'on') return
    let stream, stop = false
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then((st) => {
      stream = st
      if (!video.current) return
      video.current.srcObject = st
      video.current.play()
      const loop = async () => {
        if (stop) return
        try { const r = await detector.detect(video.current); if (r[0]) onScan(r[0].rawValue) } catch { /* cuadro sin QR */ }
        setTimeout(loop, 350)
      }
      loop()
    }).catch(() => setCam('No se pudo abrir la cámara'))
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()) }
  }, [cam])

  // En el APK: lector de QR nativo (Google ML Kit), un paquete por toque
  const nativeScan = async () => {
    try {
      const { BarcodeScanner, BarcodeFormat } = await import('@capacitor-mlkit/barcode-scanning')
      const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable()
      if (!available) {
        setCam('Preparando el lector de QR… vuelve a tocar en unos segundos')
        await BarcodeScanner.installGoogleBarcodeScannerModule()
        return
      }
      setCam(null)
      const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.QrCode] })
      if (barcodes[0]?.rawValue) onScan(barcodes[0].rawValue)
    } catch (e) {
      if (!/cancel/i.test(e?.message || '')) setCam('No se pudo abrir la cámara')
    }
  }

  if (!m) return <div className="ka-home"><p>El manifiesto ya no está disponible.</p><button className="ka-btn" onClick={onBack}>Volver</button></div>
  const canCam = !NATIVE && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia
  return (
    <div className="ka-scan">
      <div className="ka-count">
        <strong>{n}</strong><span>/ {total}</span>
        <small>encomiendas escaneadas</small>
        <div className="ka-bar"><i style={{ width: `${total ? Math.min(100, (n / total) * 100) : 0}%` }} /></div>
      </div>
      <div className="ka-view">
        {cam === 'on' ? <video ref={video} playsInline muted /> : (
          <div className="ka-view-ph">
            <span className="ka-line" />
            <p>{typeof cam === 'string' && cam !== 'on' ? cam : NATIVE ? 'Toca «Escanear QR» y apunta al QR del paquete' : canCam ? 'Apunta al QR del paquete' : 'Escanea con el panel de la derecha o ingresa el código'}</p>
          </div>
        )}
        <span className="ka-corner tl" /><span className="ka-corner tr" /><span className="ka-corner bl" /><span className="ka-corner br" />
      </div>
      {NATIVE && <button className="ka-btn ghost" onClick={nativeScan}>Escanear QR</button>}
      {canCam && cam !== 'on' && <button className="ka-btn ghost" onClick={() => setCam('on')}>Activar cámara</button>}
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
  const flashTimer = useRef(null)
  const scannedRef = useRef([])
  useEffect(() => { scannedRef.current = scanned }, [scanned])
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 30000); return () => clearInterval(t) }, [])

  const login = (u) => { if (!standalone) { sessionStorage.setItem(SESSION, JSON.stringify(u)); setAccount(u) } }
  const logout = () => {
    if (standalone) storeLogout()
    else { sessionStorage.removeItem(SESSION); setAccount(null) }
    setOpen(null); setScanned([]); setAlert(null)
  }
  const openManifest = (c) => { setOpen(c); setScanned([]); setAlert(null) }
  const closeManifest = () => { setOpen(null); setScanned([]) }
  const m = open ? s.manifests.find((x) => x.code === open) : null

  const notify = (kind, text) => {
    setFlash({ kind, text })
    clearTimeout(flashTimer.current)
    flashTimer.current = setTimeout(() => setFlash(null), 1800)
    if (navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(kind === 'ok' ? 60 : [80, 60, 80])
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
    setState((st) => ({ manifests: st.manifests.map((x) => x.code === open ? { ...x, driverCheck: check } : x) }),
      { module: 'kargo app', action: alert.ok ? 'Conteo del conductor correcto' : 'Conteo del conductor con diferencias', record: `Manifest(${open})`, after: `${driver}: ${alert.n}/${alert.total}${alert.missing.length ? `, faltan ${alert.missing.join(', ')}` : ''}` })
    setAlert(null); setOpen(null); setScanned([])
  }

  const hm = clock.toTimeString().slice(0, 5)
  const ships = m ? s.shipments.filter((x) => m.shipmentCodes.includes(x.code)) : []

  return (
    <div className={`ka-page${standalone ? ' ka-standalone' : ''}`}>
      <h1 className="h-page">kargo app</h1>
      <div className="ka-stage">
        <div className={`ka-phone${driver && !open ? ' is-home' : ''}`}>
          <div className="ka-notch" />
          <div className="ka-status"><span>{hm}</span><span>▮▮▮ 5G ▭</span></div>
          <div className="ka-appbar">
            {open ? (
              <div className="ka-appbar-t">
                <button className="ka-back" onClick={closeManifest} aria-label="Volver al inicio">‹</button>
                {m && <div><b>{m.code}</b><small>{cityName(s, m.originCityId)} → {cityName(s, m.destCityId)}</small></div>}
              </div>
            ) : <span className="ka-logo">kupos<small>.cl</small></span>}
            {driver && <button className="ka-out" onClick={logout}>Salir</button>}
          </div>
          <div className="ka-screen">
            {!driver ? <Login s={s} onLogin={login} standalone={standalone} />
              : open ? <Scanner s={s} driver={driver} code={open} scanned={scanned} onScan={scan} onBack={closeManifest} onFinish={finish} />
                : <Home s={s} account={account} onOpen={openManifest} />}
          </div>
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
          {!m ? <p className="muted">Abre un manifiesto en el celular para ver aquí los QR de sus encomiendas. Haz clic en un QR para escanearlo.</p> : (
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
