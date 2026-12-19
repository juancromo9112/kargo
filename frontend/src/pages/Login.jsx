import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { setState, useStore, login, remote } from '../data/store.js'
import './Login.css'

// Mismo estilo que el login de konnect (D:\Proyectos\konnect · login-modal.css):
// tarjeta en dos paneles, marca kupos.cl con degradado naranja–coral a la izquierda y formulario a la derecha.
const DEMO = [
  { user: 'admin', pass: 'admin123', role: 'Admin · Lima' },
  { user: 'vendedor', pass: 'vendedor123', role: 'Vendedor · Chimbote' },
  { user: 'jefe', pass: 'jefe123', role: 'Branch Manager · Lima' }
]

export default function Login() {
  const session = useStore((s) => s.session)
  const nav = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (session) return <Navigate to="/dashboard" replace />

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const session = await login(username, password)
      setState({ session }, { module: 'Autenticación', action: 'El usuario ha iniciado sesión', record: `User(${session.name})`, after: 'login: successful' })
      nav('/dashboard')
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? 'No se pudo conectar con el servidor de kargo.' : err.message)
    } finally { setBusy(false) }
  }

  return (
    <main className="login-modal">
      <div className="login-modal-card">
        <aside className="login-modal-brand">
          <div className="login-logo-wrap">
            <span className="login-logo-kupos">kupos<span className="login-logo-cl">.cl</span></span>
          </div>
          <p className="login-modal-tagline">Kargo</p>
          <p className="login-modal-desc">Venta, despacho y entrega de encomiendas</p>
        </aside>
        <section className="login-modal-form-panel">
          <h1 className="login-modal-title">Iniciar sesión</h1>
          <p className="login-modal-hint">Ingresa tu usuario y contraseña para continuar.</p>
          <form className="login-modal-form" onSubmit={submit}>
            <div className="form-group">
              <label htmlFor="login-username">Usuario</label>
              <input id="login-username" value={username} placeholder="jromo" autoComplete="username" autoFocus required
                onChange={(e) => { setUsername(e.target.value); setError('') }} />
            </div>
            <div className="form-group">
              <label htmlFor="login-password">Contraseña</label>
              <input id="login-password" type="password" value={password} placeholder="Contraseña" autoComplete="current-password" required
                onChange={(e) => { setPassword(e.target.value); setError('') }} />
            </div>
            {error && <p className="login-modal-error" role="alert">{error}</p>}
            <div className="login-modal-actions">
              <button type="submit" className="login-modal-btn login-modal-btn-submit" disabled={busy}>{busy ? (remote ? 'Conectando…' : 'Ingresando…') : 'Iniciar sesión'}</button>
            </div>
          </form>
          {/* Con backend las contraseñas son reales: no se muestran usuarios de práctica */}
          {!remote && <div className="login-modal-current">
            Usuarios de práctica:{' '}
            {DEMO.map((d, i) => (
              <span key={d.user}>
                {i > 0 && ' · '}
                <button type="button" className="login-demo" title={d.role} onClick={() => { setUsername(d.user); setPassword(d.pass); setError('') }}>{d.user}</button>
              </span>
            ))}
          </div>}
        </section>
      </div>
    </main>
  )
}
