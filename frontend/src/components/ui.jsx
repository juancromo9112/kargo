import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { statusClass } from '../data/store.js'

// Idioma de los componentes compartidos. La app está en español; Configuración envuelve sus páginas con «en».
export const LangContext = createContext('es')
const UI_TEXT = {
  es: { select: 'Seleccionar', empty: 'No se encontraron datos', perPage: 'Por página:', of: (n) => `De ${n} Artículos`, prev: 'Previo', next: 'Siguiente', close: 'Cerrar', edit: 'Editar' },
  en: { select: 'Select', empty: 'No data found', perPage: 'Per page:', of: (n) => `Of ${n} items`, prev: 'Previous', next: 'Next', close: 'Close', edit: 'Edit' }
}
const useUiText = () => UI_TEXT[useContext(LangContext)] || UI_TEXT.es

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      <div className="row gap">{children}</div>
    </div>
  )
}

export function Card({ title, icon, actions, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-h">
          <div className="row gap">
            {icon && <span className="card-ico">{icon}</span>}
            <h3>{title}</h3>
          </div>
          {actions}
        </header>
      )}
      <div className="card-b">{children}</div>
    </section>
  )
}

export const Badge = ({ children }) => <span className={`badge ${statusClass(children)}`}>{children}</span>

/* Hora de 24 h en una caja: horas y minutos se escriben o se eligen de su lista. Al completar las horas
   el cursor pasa solo a los minutos. Entrega «HH:MM», o '' mientras falte una de las dos. */
const upTo = (n) => Array.from({ length: n }, (_, i) => String(i).padStart(2, '0'))
const TIME_PARTS = { h: { opts: upTo(24), max: 23, hint: 'HH', name: 'Horas' }, m: { opts: upTo(60), max: 59, hint: 'MM', name: 'Minutos' } }
export function TimeInput({ value, onChange }) {
  const [t, setT] = useState(() => { const [h = '', m = ''] = String(value || '').split(':'); return { h, m } })
  const now = useRef(t) // lo último escrito: el salto de casilla dispara onBlur antes de que React repinte
  const refs = { h: useRef(null), m: useRef(null) }
  const list = useRef(null)
  const [open, setOpen] = useState(null) // lista abierta: 'h' | 'm'
  const [pos, setPos] = useState(null)
  const put = (next) => { now.current = next; setT(next); onChange(next.h && next.m ? `${next.h.padStart(2, '0')}:${next.m.padStart(2, '0')}` : '') }
  // Si el primer dígito ya no admite otro (3 a 9 en horas, 6 a 9 en minutos) se completa con cero
  const fit = (raw, max) => {
    const d = raw.replace(/\D/g, '').slice(0, 2)
    if (d.length === 1 && +d > Math.floor(max / 10)) return `0${d}`
    return +d > max ? d[0] : d
  }
  const place = (k) => {
    const r = refs[k].current?.getBoundingClientRect()
    if (!r) return
    const up = window.innerHeight - r.bottom < 220 && r.top > 220
    setPos({ up, left: r.left + r.width / 2, ...(up ? { bottom: window.innerHeight - r.top + 12 } : { top: r.bottom + 12 }) })
  }
  const show = (k) => { place(k); setOpen(k) }
  const set = (k, v) => {
    const digits = v.replace(/\D/g, '')
    const next = { ...now.current, [k]: fit(digits, TIME_PARTS[k].max) }
    if (k === 'h' && digits.length > 2) next.m = fit(digits.slice(2), 59) // «1030» pegado llena las dos
    put(next)
    if (next[k].length < 2) return
    if (k === 'h') refs.m.current.focus()
    else setOpen(null)
  }
  const blur = (k) => {
    const x = now.current
    if (x[k].length === 1) put({ ...x, [k]: `0${x[k]}` })
    setOpen((o) => o === k ? null : o)
  }
  const keys = (k) => (e) => {
    const { opts } = TIME_PARTS[k]
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const i = t[k] ? opts.indexOf(t[k].padStart(2, '0')) + (e.key === 'ArrowDown' ? 1 : -1) : 0
      put({ ...t, [k]: opts[(i + opts.length) % opts.length] })
      if (open !== k) show(k)
    } else if (e.key === 'Enter') { e.preventDefault(); if (k === 'h' && t.h) refs.m.current.focus(); else setOpen(null) }
    else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(null) }
    else if (k === 'h' && e.key === ':') { e.preventDefault(); if (t.h) refs.m.current.focus() }
    else if (k === 'm' && e.key === 'Backspace' && !t.m) { e.preventDefault(); refs.h.current.focus() }
  }
  useEffect(() => {
    if (!open) return
    const move = (e) => { if (!list.current?.contains(e.target)) place(open) }
    window.addEventListener('scroll', move, true)
    window.addEventListener('resize', move)
    return () => { window.removeEventListener('scroll', move, true); window.removeEventListener('resize', move) }
  }, [open])
  // La lista se centra en lo elegido (o en lo primero que empieza con lo escrito)
  useEffect(() => {
    const ul = list.current
    if (!ul || !t[open]) return
    const li = ul.children[TIME_PARTS[open].opts.findIndex((o) => o.startsWith(t[open]))]
    if (li) ul.scrollTop = li.offsetTop - (ul.clientHeight - li.offsetHeight) / 2
  }, [open, t])
  const part = (k) => (
    <input ref={refs[k]} inputMode="numeric" autoComplete="off" placeholder={TIME_PARTS[k].hint} aria-label={TIME_PARTS[k].name} value={t[k]}
      onChange={(e) => set(k, e.target.value)} onFocus={(e) => { e.target.select(); show(k) }} onClick={() => show(k)} onBlur={() => blur(k)} onKeyDown={keys(k)} />
  )
  return (
    <div className="time-in" role="group">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></svg>
      {part('h')}<b aria-hidden="true">:</b>{part('m')}
      {open && pos && createPortal(
        <div className={`time-pop ${pos.up ? 'up' : ''}`} style={{ left: pos.left, top: pos.top, bottom: pos.bottom }} onMouseDown={(e) => e.preventDefault()}>
          <ul ref={list} role="listbox" aria-label={TIME_PARTS[open].name}>
            {TIME_PARTS[open].opts.map((o) => <li key={o} role="option" aria-selected={o === t[open]} onClick={() => set(open, o)}>{o}</li>)}
          </ul>
        </div>, document.body)}
    </div>
  )
}

export function Field({ label, required, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}{required && <b className="req"> *</b>}</span>
      {children}
    </label>
  )
}

/*
  Lista desplegable con buscador (como el sistema real): botón con el valor elegido y, al abrir,
  un panel con «Buscar…» y las opciones; la elegida y la que tiene el cursor se resaltan en coral.
  Misma API que el <select> anterior: value, onChange(valor), options (texto u {value,label}), placeholder.
  search={false} quita el buscador (p. ej. «Por página»).
*/
// Sin tildes ni mayúsculas, para que «perez» encuentre «Pérez»
const plain = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function Select({ value, onChange, options, placeholder, className = '', disabled, search = true, ...rest }) {
  const tx = useUiText()
  if (placeholder === undefined) placeholder = tx.select
  const opts = useMemo(() => [
    ...(placeholder !== null ? [{ value: '', label: placeholder, empty: true }] : []),
    ...options.map((o) => typeof o === 'string' ? { value: o, label: o } : { value: String(o.value), label: o.label })
  ], [options, placeholder])
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const [pos, setPos] = useState(null)
  const btn = useRef(null)
  const panel = useRef(null)
  const cur = opts.find((o) => o.value === String(value ?? ''))
  const list = q ? opts.filter((o) => !o.empty && plain(o.label).includes(plain(q.trim()))) : opts

  const place = () => {
    const r = btn.current?.getBoundingClientRect()
    if (!r) return
    const below = window.innerHeight - r.bottom
    const up = below < 260 && r.top > below
    setPos({ left: r.left, width: Math.max(r.width, 160), ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) })
  }
  const show = () => {
    if (disabled) return
    place(); setQ('')
    setHi(Math.max(0, opts.findIndex((o) => o === cur)))
    setOpen(true)
  }
  const pick = (o) => { setOpen(false); btn.current?.focus(); if (o.value !== String(value ?? '')) onChange(o.value) }

  useEffect(() => {
    if (!open) return
    const out = (e) => { if (!btn.current?.contains(e.target) && !panel.current?.contains(e.target)) setOpen(false) }
    const move = (e) => { if (!panel.current?.contains(e.target)) place() }
    document.addEventListener('mousedown', out)
    window.addEventListener('scroll', move, true)
    window.addEventListener('resize', place)
    return () => { document.removeEventListener('mousedown', out); window.removeEventListener('scroll', move, true); window.removeEventListener('resize', place) }
  }, [open])
  useEffect(() => { panel.current?.querySelector('.dd-opt.hi')?.scrollIntoView({ block: 'nearest' }) }, [hi, open])

  const keys = (e) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show() }
      return
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(list.length - 1, h + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (list[hi]) pick(list[hi]) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus() }
    else if (e.key === 'Tab') setOpen(false)
  }

  return (
    <>
      <button type="button" ref={btn} className={`dd-trigger ${open ? 'open' : ''} ${className}`} disabled={disabled}
        role="combobox" aria-haspopup="listbox" aria-expanded={open} onClick={() => open ? setOpen(false) : show()} onKeyDown={keys} {...rest}>
        <span className={cur && !cur.empty ? '' : 'dd-ph'}>{cur ? cur.label : (value || placeholder || '')}</span>
      </button>
      {open && pos && createPortal(
        <div ref={panel} className="dd-panel" style={pos} onKeyDown={keys}>
          {search && <input className="dd-search" autoFocus placeholder="Buscar..." value={q} onChange={(e) => { setQ(e.target.value); setHi(0) }} />}
          <ul role="listbox" className="dd-list">
            {list.length === 0 && <li className="dd-none">Sin resultados</li>}
            {list.map((o, i) => (
              <li key={o.value + i} role="option" aria-selected={o === cur} title={String(o.label)}
                className={`dd-opt ${o === cur ? 'sel' : ''} ${i === hi ? 'hi' : ''} ${o.empty ? 'dd-ph' : ''}`}
                onMouseEnter={() => setHi(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}>{o.label}</li>
            ))}
          </ul>
        </div>, document.body)}
    </>
  )
}

/*
  Campo de fecha con calendario propio (como el sistema real): muestra dd/mm/aaaa y abre un
  calendario con «noviembre de 2026», flechas « » y días Su…Sa; el día elegido va en anaranjado.
  Misma API que <input type="date">: value «AAAA-MM-DD», onChange(e) con e.target.value, min, max, disabled.
*/
const WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const ymdOf = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const todayYmd = () => { const t = new Date(); return ymdOf(t.getFullYear(), t.getMonth(), t.getDate()) }
const CAL_ICON = <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V2Zm12 8H5v9h14v-9ZM7 12h2v2H7v-2Zm4 0h2v2h-2v-2Zm4 0h2v2h-2v-2Zm-8 3h2v2H7v-2Zm4 0h2v2h-2v-2Zm4 0h2v2h-2v-2Z" /></svg>

// Documento de identidad: DNI solo 8 dígitos y RUC 11; los demás, letras y números (máx. 12)
export const DOC_LEN = { DNI: 8, RUC: 11 }
export function cleanDoc(idType, v) {
  const len = DOC_LEN[idType]
  return len ? String(v).replace(/\D/g, '').slice(0, len) : String(v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
}
export const docProps = (idType) => ({ inputMode: DOC_LEN[idType] ? 'numeric' : 'text', maxLength: DOC_LEN[idType] || 12 })

export function DateInput({ value, onChange, min, max, disabled, className = '', placeholder = 'dd/mm/aaaa', clearable = true, ...rest }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState(null)
  const base = value || todayYmd()
  const [view, setView] = useState({ y: +base.slice(0, 4), m: +base.slice(5, 7) - 1 })
  const btn = useRef(null)
  const panel = useRef(null)

  const place = () => {
    const r = btn.current?.getBoundingClientRect()
    if (!r) return
    const w = 250
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8)
    const up = window.innerHeight - r.bottom < 330 && r.top > 330
    setPos({ left, width: w, arrow: r.left + r.width / 2 - left, up, ...(up ? { bottom: window.innerHeight - r.top + 10 } : { top: r.bottom + 10 }) })
  }
  const show = () => {
    if (disabled) return
    const b = value || todayYmd()
    setView({ y: +b.slice(0, 4), m: +b.slice(5, 7) - 1 })
    place(); setOpen(true)
  }
  const emit = (v) => { onChange?.({ target: { value: v } }); setOpen(false); btn.current?.focus() }

  useEffect(() => {
    if (!open) return
    const out = (e) => { if (!btn.current?.contains(e.target) && !panel.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus() } }
    const move = (e) => { if (!panel.current?.contains(e.target)) place() }
    document.addEventListener('mousedown', out)
    window.addEventListener('keydown', esc, true)
    window.addEventListener('scroll', move, true)
    window.addEventListener('resize', place)
    return () => { document.removeEventListener('mousedown', out); window.removeEventListener('keydown', esc, true); window.removeEventListener('scroll', move, true); window.removeEventListener('resize', place) }
  }, [open])

  // 6 semanas desde el domingo anterior al día 1 (con días del mes anterior y siguiente)
  const first = new Date(view.y, view.m, 1)
  const start = new Date(view.y, view.m, 1 - first.getDay())
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    return { ymd: ymdOf(d.getFullYear(), d.getMonth(), d.getDate()), day: d.getDate(), out: d.getMonth() !== view.m }
  })
  const weeks = days.slice(35).every((d) => d.out) ? days.slice(0, 35) : days
  const off = (ymd) => (min && ymd < min) || (max && ymd > max)
  const month = first.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })
  const shift = (n) => setView(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() } })
  const today = todayYmd()

  return (
    <>
      <button type="button" ref={btn} className={`dp-trigger ${open ? 'open' : ''} ${className}`} disabled={disabled} onClick={() => open ? setOpen(false) : show()} aria-haspopup="dialog" {...rest}>
        <span className={value ? '' : 'dd-ph'}>{value ? value.split('-').reverse().join('/') : placeholder}</span>
        {CAL_ICON}
      </button>
      {open && pos && createPortal(
        <div ref={panel} className={`dp-panel ${pos.up ? 'up' : ''}`} style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom }} role="dialog" aria-label="Calendario">
          <span className="dp-arrow" style={{ left: pos.arrow }} />
          <div className="dp-head">
            <button type="button" onClick={() => shift(-1)} aria-label="Mes anterior">«</button>
            <strong>{month}</strong>
            <button type="button" onClick={() => shift(1)} aria-label="Mes siguiente">»</button>
          </div>
          <div className="dp-grid dp-week">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
          <div className="dp-grid">
            {weeks.map((d) => (
              <button type="button" key={d.ymd} disabled={off(d.ymd)} onClick={() => emit(d.ymd)}
                className={`dp-day ${d.out ? 'out' : ''} ${d.ymd === value ? 'sel' : ''} ${d.ymd === today ? 'today' : ''}`}>{d.day}</button>
            ))}
          </div>
          <div className="dp-foot">
            <button type="button" className="link" disabled={off(today)} onClick={() => emit(today)}>Hoy</button>
            {clearable && value && <button type="button" className="link" onClick={() => emit('')}>Borrar</button>}
          </div>
        </div>, document.body)}
    </>
  )
}

export function Modal({ title, onClose, children, footer, wide, width, height, footerCenter, headerExtra }) {
  const tx = useUiText()
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} style={width || height ? { ...(width ? { width: `min(${width}px, 100%)` } : {}), ...(height ? { height } : {}) } : undefined} role="dialog" aria-label={title}>
        <header className="modal-h">
          <div className="modal-title"><h3>{title}</h3>{headerExtra}</div>
          <button className="icon-btn" onClick={onClose} aria-label={tx.close}>✕</button>
        </header>
        <div className="modal-b" style={height ? { flex: 1 } : undefined}>{children}</div>
        {footer && <footer className={`modal-f ${footerCenter ? 'center' : ''}`}>{footer}</footer>}
      </div>
    </div>
  )
}

// Tabla con paginación «Por página / De N Artículos / Previo 1 2 3 Siguiente», como en kargo.
export function DataTable({ columns, rows, empty, pageSizes = [5, 10, 20, 50], initialSize = 10, rowKey = (r, i) => r.id || r.code || i, rowClass, onRowClick }) {
  const tx = useUiText()
  const [size, setSize] = useState(initialSize)
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(rows.length / size))
  useEffect(() => { if (page > pages) setPage(1) }, [pages, page])
  const view = useMemo(() => rows.slice((page - 1) * size, page * size), [rows, page, size])
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => Math.abs(n - page) < 3 || n === 1 || n === pages)

  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr>{columns.map((c) => <th key={c.label}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {view.length === 0 && (
            <tr><td colSpan={columns.length} className="empty">{empty ?? tx.empty}</td></tr>
          )}
          {view.map((r, i) => (
            <tr key={rowKey(r, i)} className={rowClass ? rowClass(r) : undefined} onClick={onRowClick ? () => onRowClick(r) : undefined}>
              {columns.map((c) => <td key={c.label}>{c.render ? c.render(r) : r[c.key] ?? '-'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 0 && (
        <div className="pager">
          <div className="row gap">
            <span className="muted">{tx.perPage}</span>
            <Select value={String(size)} onChange={(v) => { setSize(+v); setPage(1) }} options={pageSizes.map(String)} placeholder={null} search={false} className="dd-sm" />
            <span className="muted">{tx.of(rows.length)}</span>
          </div>
          <div className="row">
            <button className="pg" disabled={page === 1} onClick={() => setPage(page - 1)}>{tx.prev}</button>
            {nums.map((n) => <button key={n} className={`pg ${n === page ? 'on' : ''}`} onClick={() => setPage(n)}>{n}</button>)}
            <button className="pg" disabled={page === pages} onClick={() => setPage(page + 1)}>{tx.next}</button>
          </div>
        </div>
      )}
    </div>
  )
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs">
      {tabs.map((t) => (
        <button key={t} className={`tab ${t === value ? 'on' : ''}`} onClick={() => onChange(t)}>{t}</button>
      ))}
    </div>
  )
}

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="slider" />
      {label && <span>{label}</span>}
    </label>
  )
}

// Aviso flotante breve
let pushToast = () => {}
export const toast = (msg, kind = 'ok') => pushToast({ msg, kind, id: Math.random() })
export function Toaster() {
  const [items, setItems] = useState([])
  useEffect(() => {
    pushToast = (t) => {
      setItems((x) => [...x, t])
      setTimeout(() => setItems((x) => x.filter((y) => y.id !== t.id)), 3200)
    }
  }, [])
  return <div className="toaster">{items.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>)}</div>
}

export function downloadCsv(name, columns, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const text = [columns.map((c) => esc(c.label)).join(','), ...rows.map((r) => columns.map((c) => esc(c.csv ? c.csv(r) : r[c.key])).join(','))].join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }))
  a.download = name
  a.click()
}

// Botón de acción «Editar» como ícono (lápiz) en el naranja del proyecto
export function EditButton({ onClick, title }) {
  const tx = useUiText()
  if (title === undefined) title = tx.edit
  return (
    <button type="button" className="icon-action edit" onClick={onClick} title={title} aria-label={title}>
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" />
      </svg>
    </button>
  )
}

// Botón de acción «Eliminar» como ícono (papelera) en el rojo del proyecto
export function DeleteButton({ onClick, title = 'Eliminar', disabled }) {
  return (
    <button type="button" className="icon-action delete" onClick={onClick} title={title} aria-label={title} disabled={disabled}>
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5" />
      </svg>
    </button>
  )
}
