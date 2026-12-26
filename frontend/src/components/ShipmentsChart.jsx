import { useEffect, useRef, useState } from 'react'
import { localYmd } from '../data/store.js'

/*
  Tablero: encomiendas creadas por día (polígono de frecuencias), hasta el día elegido.
  - Eje X: desde el primer día con registros; mínimo 7 días y máximo los últimos 30.
  - Alto: crece con el total de encomiendas registradas, cada vez más despacio y con tope,
    para que el Tablero siga siendo usable con miles de encomiendas.
*/
const MIN_DAYS = 7
const MAX_DAYS = 30
const MIN_H = 125
const MAX_H = 365
const PAD = { top: 22, right: 18, bottom: 26, left: 34 }

export const chartHeight = (total) => Math.round(Math.min(MAX_H, MIN_H + 30 * Math.log2(1 + total / 10)))

const addDays = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); return localYmd(new Date(y, m - 1, d + n)) }
const short = (ymd) => ymd.slice(5).split('-').reverse().join('/')
const plural = (n) => `${n} ${n === 1 ? 'encomienda' : 'encomiendas'}`

// Tope del eje Y y sus marcas, siempre en números enteros
function yTicks(max) {
  const raw = Math.max(1, max) / 4
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(1, [1, 2, 5, 10].map((k) => k * pow).find((k) => k >= raw))
  const top = Math.ceil(Math.max(1, max) / step) * step
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)
}

export function ShipmentsChart({ shipments, until }) {
  const box = useRef(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState(null) // índice del día señalado
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])

  const count = {}
  let total = 0
  for (const x of shipments) {
    if (!x.createdAt || x.status === 'Anulado') continue
    total++
    const d = localYmd(x.createdAt)
    count[d] = (count[d] || 0) + 1
  }
  const first = Object.keys(count).filter((d) => d <= until).sort()[0] || until
  const days = [until]
  while (days.length < MAX_DAYS && (days.length < MIN_DAYS || days[0] > first)) days.unshift(addDays(days[0], -1))
  const data = days.map((d) => ({ d, n: count[d] || 0 }))

  const height = chartHeight(total)
  const ticks = yTicks(Math.max(...data.map((p) => p.n)))
  const top = ticks[ticks.length - 1]
  const w = Math.max(0, width - PAD.left - PAD.right)
  const h = height - PAD.top - PAD.bottom
  const X = (i) => PAD.left + (i * w) / (data.length - 1)
  const Y = (n) => PAD.top + h - (n / top) * h
  const line = data.map((p, i) => `${i ? 'L' : 'M'}${X(i)},${Y(p.n)}`).join('')
  const base = PAD.top + h
  // Fechas del eje X: las que entren sin encimarse, siempre con la última
  const every = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(w / 48))))
  const last = data.length - 1
  const peak = data.reduce((a, p, i) => (p.n > data[a].n ? i : a), 0)

  const point = (e) => {
    const x = e.clientX - box.current.getBoundingClientRect().left - PAD.left
    setHover(Math.max(0, Math.min(last, Math.round((x / w) * last))))
  }
  const onKey = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!step) return
    e.preventDefault()
    setHover((i) => Math.max(0, Math.min(last, (i ?? last) + step)))
  }

  return (
    <section className="card sc">
      <div className="sc-h">
        <h3>Encomiendas por día</h3>
        <span className="muted">{total} en total</span>
      </div>
      <div className="sc-plot" ref={box} style={{ height }} tabIndex={0} role="group"
        aria-label="Gráfico de encomiendas por día. Usa las flechas izquierda y derecha para recorrer los días."
        onPointerMove={point} onPointerDown={point} onPointerLeave={() => setHover(null)}
        onFocus={() => setHover((i) => i ?? last)} onBlur={() => setHover(null)} onKeyDown={onKey}>
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            {ticks.map((t) => (
              <g key={t}>
                <line className={t ? 'sc-grid' : 'sc-base'} x1={PAD.left} x2={width - PAD.right} y1={Y(t)} y2={Y(t)} />
                <text className="sc-tick" x={PAD.left - 8} y={Y(t)} dy="0.35em" textAnchor="end">{t}</text>
              </g>
            ))}
            {data.map((p, i) => (last - i) % every === 0 && (
              <text key={p.d} className="sc-tick" x={X(i)} y={height - 8} textAnchor="middle">{short(p.d)}</text>
            ))}
            <path className="sc-area" d={`${line}L${X(last)},${base}L${X(0)},${base}Z`} />
            {hover !== null && <line className="sc-cross" x1={X(hover)} x2={X(hover)} y1={PAD.top} y2={base} />}
            <path className="sc-line" d={line} />
            {data.map((p, i) => (data.length <= 14 || i === hover || i === peak) && (
              <circle key={p.d} className="sc-dot" cx={X(i)} cy={Y(p.n)} r={i === hover ? 5.5 : 4} />
            ))}
            {hover === null && data[peak].n > 0 && (
              <text className="sc-peak" x={X(peak)} y={Y(data[peak].n) - 10} textAnchor="middle">{data[peak].n}</text>
            )}
          </svg>
        )}
        {width > 0 && hover !== null && (
          <div className="sc-tip" style={{ left: Math.max(62, Math.min(width - 62, X(hover))), top: Math.max(0, Y(data[hover].n) - 58) }}>
            <b>{plural(data[hover].n)}</b><small>{data[hover].d.split('-').reverse().join('/')}</small>
          </div>
        )}
        <span className="sc-sr" aria-live="polite">{hover !== null && `${short(data[hover].d)}: ${plural(data[hover].n)}`}</span>
      </div>
    </section>
  )
}
