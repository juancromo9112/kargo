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
  const list = q ? opts.filter((o) => !o.empty && String(o.label).toLowerCase().includes(q.toLowerCase())) : opts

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

export function Modal({ title, onClose, children, footer, wide, width, footerCenter, headerExtra }) {
  const tx = useUiText()
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} style={width ? { width: `min(${width}px, 100%)` } : undefined} role="dialog" aria-label={title}>
        <header className="modal-h">
          <div className="modal-title"><h3>{title}</h3>{headerExtra}</div>
          <button className="icon-btn" onClick={onClose} aria-label={tx.close}>✕</button>
        </header>
        <div className="modal-b">{children}</div>
        {footer && <footer className={`modal-f ${footerCenter ? 'center' : ''}`}>{footer}</footer>}
      </div>
    </div>
  )
}

// Tabla con paginación «Por página / De N Artículos / Previo 1 2 3 Siguiente», como en kargo.
export function DataTable({ columns, rows, empty, pageSizes = [5, 10, 20, 50], initialSize = 10, rowKey = (r, i) => r.id || r.code || i }) {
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
            <tr key={rowKey(r, i)}>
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

export function Switch({ checked, onChange, label }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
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
