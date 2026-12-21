/*
  Migración: importa las encomiendas que un operador tenía pendientes de entregar en su sistema anterior.
  Formato: Excel (.xlsx, primera hoja) o CSV (separado por «;» o «,»), una fila por artículo, con la cabecera de COLUMNS.
  Varias filas con el mismo codigo_legado forman una sola encomienda con varios artículos;
  los datos de cabecera (fechas, personas, pago) se toman de su primera fila.
*/
import { ID_TYPES, PAYMENT_TYPES } from './seed.js'
import { uid } from './store.js'
import { readXlsx, sniff } from './xlsx.js'

export const COLUMNS = [
  { key: 'codigo_legado', req: true, desc: 'Shipment code in the previous system. Unique per shipment; repeat it on every item of the same shipment.', ex: 'OT-000123' },
  { key: 'fecha_emision', req: true, desc: 'Date the shipment was registered: YYYY-MM-DD, DD/MM/YYYY or DD-MM-YYYY, optional time HH:MM.', ex: '15/11/2026 10:30' },
  { key: 'sucursal_origen', req: true, desc: 'Origin branch as named in the previous system (free text).', ex: 'Agencia Trujillo Centro' },
  { key: 'ciudad_origen', req: false, desc: 'Origin city.', ex: 'Trujillo' },
  { key: 'sucursal_destino', req: true, desc: 'kargo branch where it will be delivered: its exact name, or the city if it has only one active branch.', ex: 'Lima Terminal Central' },
  { key: 'remitente_tipo_doc', req: false, desc: 'DNI, RUC, CE (foreigner ID card) or PASAPORTE (passport).', ex: 'DNI' },
  { key: 'remitente_num_doc', req: false, desc: 'Sender document number. DNI has 8 digits, RUC has 11.', ex: '45678912' },
  { key: 'remitente_nombre', req: true, desc: 'Sender name or company name.', ex: 'JUAN PÉREZ ROJAS' },
  { key: 'remitente_telefono', req: false, desc: 'Sender phone.', ex: '987654321' },
  { key: 'destinatario_tipo_doc', req: true, desc: 'DNI, RUC, CE or PASAPORTE. Used to validate who picks up.', ex: 'DNI' },
  { key: 'destinatario_num_doc', req: true, desc: 'Recipient document number. DNI has 8 digits, RUC has 11.', ex: '70123456' },
  { key: 'destinatario_nombre', req: true, desc: 'Recipient name.', ex: 'MARÍA LÓPEZ SALAS' },
  { key: 'destinatario_telefono', req: false, desc: 'Recipient phone.', ex: '912345678' },
  { key: 'autorizado_tipo_doc', req: false, desc: 'Second person authorized to pick up (optional): document type.', ex: '' },
  { key: 'autorizado_num_doc', req: false, desc: 'Authorized person document number.', ex: '' },
  { key: 'autorizado_nombre', req: false, desc: 'Authorized person name.', ex: '' },
  { key: 'descripcion', req: true, desc: 'Item description.', ex: 'Caja mediana' },
  { key: 'cantidad', req: true, desc: 'Number of packages for this item (integer greater than 0).', ex: '1' },
  { key: 'peso_kg', req: false, desc: 'Weight in kg (decimal point or comma).', ex: '3.5' },
  { key: 'importe', req: true, desc: 'Item amount including IGV (tax), in soles. The shipment total is the sum of its items.', ex: '25.00' },
  { key: 'condicion_pago', req: true, desc: 'PAGADO (paid at origin) or POR PAGAR (collected on delivery; kargo issues the receipt).', ex: 'POR PAGAR' },
  { key: 'tipo_pago', req: false, desc: 'Only if PAGADO: Efectivo (cash), Tarjeta (card), Yape, Transferencia (transfer) or Plin. Empty = Efectivo.', ex: '' },
  { key: 'comprobante_origen', req: false, desc: 'Only if PAGADO: series-number of the receipt issued by the previous system (F… = invoice).', ex: '' },
  { key: 'codigo_seguridad', req: false, desc: 'Code the recipient gives at pickup. If empty, pickup is validated by typing their document number.', ex: '1234' },
  { key: 'observaciones', req: false, desc: 'Notes from the previous system.', ex: '' }
]

const EXAMPLE_ROWS = [
  ['OT-000123', '15/11/2026 10:30', 'Agencia Trujillo Centro', 'Trujillo', 'Lima Terminal Central', 'DNI', '45678912', 'JUAN PÉREZ ROJAS', '987654321', 'DNI', '70123456', 'MARÍA LÓPEZ SALAS', '912345678', '', '', '', 'Caja mediana', '1', '3.5', '25.00', 'POR PAGAR', '', '', '1234', ''],
  ['OT-000123', '15/11/2026 10:30', 'Agencia Trujillo Centro', 'Trujillo', 'Lima Terminal Central', 'DNI', '45678912', 'JUAN PÉREZ ROJAS', '987654321', 'DNI', '70123456', 'MARÍA LÓPEZ SALAS', '912345678', '', '', '', 'Sobre documentos', '1', '0.5', '10.00', 'POR PAGAR', '', '', '1234', ''],
  ['OT-000124', '2026-11-20', 'Agencia Trujillo Centro', 'Trujillo', 'Lima Terminal Central', 'RUC', '20123456789', 'IMPORTACIONES DEMO SAC', '', 'DNI', '41234567', 'CARLOS RAMOS DÍAZ', '998877665', 'DNI', '42345678', 'ANA RAMOS DÍAZ', 'Bolsa grande', '2', '8', '40.00', 'PAGADO', 'Yape', 'B001-000456', '', 'Frágil']
]

/** Plantilla CSV con la cabecera y filas de ejemplo (separada por «;», como la abre Excel en español). */
export function downloadTemplate() {
  const esc = (v) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const text = [COLUMNS.map((c) => c.key), ...EXAMPLE_ROWS].map((r) => r.map(esc).join(';')).join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }))
  a.download = 'plantilla-migracion-kargo.csv'
  a.click()
}

/** Bytes del archivo → texto. Excel guarda «CSV» a secas en Windows-1252: si no es UTF-8 válido, se lee así. */
export function decodeCsv(buffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer) } catch { return new TextDecoder('windows-1252').decode(buffer) }
}

/** Archivo elegido (Excel o CSV) → filas de texto. Se reconoce por su contenido, no por la extensión. */
export async function readRows(buffer) {
  const kind = sniff(buffer)
  if (kind === 'xls') throw new Error('This Excel file is in the old .xls format or has a password. Save it as .xlsx without a password.')
  return kind === 'xlsx' ? readXlsx(buffer) : parseCsv(decodeCsv(buffer)).rows
}

/** CSV → filas de texto. Detecta «;» o «,», respeta comillas y quita el BOM. */
export function parseCsv(text) {
  const src = text.replace(/^﻿/, '')
  const firstLine = src.split(/\r?\n/, 1)[0] || ''
  const sep = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ','
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return { sep, rows: rows.filter((r) => r.some((c) => c.trim() !== '')) }
}

const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')

function idType(v) {
  const t = norm(v).replace(/[.\s_-]/g, '')
  if (!t) return ''
  if (t === 'dni') return 'DNI'
  if (t === 'ruc') return 'RUC'
  if (['ce', 'carnet', 'carnetdeextranjeria', 'carnetextranjeria', 'extid'].includes(t)) return 'Carnet de extranjería'
  if (['pasaporte', 'pas', 'passport'].includes(t)) return 'Pasaporte'
  return null
}
// Excel borra el cero inicial del DNI (07654321 → 7654321): con 7 dígitos se completa y se avisa en la vista previa
const fixDni = (type, doc) => (type === 'DNI' && /^\d{7}$/.test(doc) ? `0${doc}` : doc)
function docError(type, doc, who) {
  if (type === 'DNI' && !/^\d{8}$/.test(doc)) return `${who}: DNI must have 8 digits`
  if (type === 'RUC' && !/^\d{11}$/.test(doc)) return `${who}: RUC must have 11 digits`
  return ''
}
function parseDate(v) {
  const t = String(v || '').trim()
  let y, mo, d
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?)?$/)
  if (m) {
    y = +m[1]; mo = +m[2]; d = +m[3]
  } else {
    m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?)?$/)
    if (!m) return null
    d = +m[1]; mo = +m[2]; y = +m[3]
  }
  const h = m[4] ? +m[4] : 12 // sin hora: mediodía, para que la fecha no cambie por zona horaria
  const mi = m[5] ? +m[5] : 0
  if (h > 23 || mi > 59) return null
  const date = new Date(y, mo - 1, d, h, mi)
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null
  return date
}
const num = (v) => {
  const t = String(v || '').trim().replace(/\s/g, '')
  if (!t) return NaN
  return Number(t.includes(',') && !t.includes('.') ? t.replace(',', '.') : t.replace(/,/g, ''))
}
// Importe con o sin separador de miles: 1234.50, 1234,50, 1,234.50, 1.234,50 y 1,234 (mil doscientos treinta y cuatro).
// «1.234» es ambiguo (¿1.23 o 1234?): devuelve null para pedir que se aclare.
function parseMoney(v) {
  const t = String(v || '').trim().replace(/\s/g, '')
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) && !/^0,/.test(t)) return Number(t.replace(/,/g, ''))
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t) || /^\d{1,3}(\.\d{3}){2,}$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'))
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(t)) return null
  if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(',', '.'))
  return NaN
}
function payType(v) {
  if (!String(v || '').trim()) return 'Efectivo'
  return PAYMENT_TYPES.find((p) => p !== 'Por pagar' && norm(p) === norm(v)) || null
}

/** Agencia de kargo por nombre, o por ciudad si en ella hay una sola agencia activa. */
function findBranch(s, v) {
  const t = norm(v)
  if (!t) return { branch: null }
  const named = s.branches.filter((b) => norm(b.name) === t)
  const byName = named.find((b) => b.status === 'Active')
  if (byName) return { branch: byName }
  if (named.length) return { branch: null, error: `sucursal_destino «${v}» is inactive in kargo` }
  const city = s.cities.find((c) => norm(c.name) === t)
  const inCity = city ? s.branches.filter((b) => b.cityId === city.id && b.status === 'Active') : []
  if (inCity.length === 1) return { branch: inCity[0] }
  return {
    branch: null,
    error: inCity.length > 1
      ? `sucursal_destino «${v}» is a city with ${inCity.length} branches (${inCity.map((b) => b.name).join(', ')}): type the exact branch name`
      : `sucursal_destino «${v}» is not a kargo branch`
  }
}

/**
  Valida las filas del archivo (la primera es la cabecera) y arma las encomiendas.
  Devuelve { headerError, lines: [{ line, code, errors, notes, amount, row }], shipments, badBranch }.
  notes: datos que se completaron solos (no impiden importar).
*/
export function analyze(s, rows) {
  if (rows.length < 2) return { headerError: 'The file has no data rows below the header.', lines: [], shipments: [] }
  const header = rows[0].map((h) => norm(h).replace(/\s/g, '_'))
  const missing = COLUMNS.filter((c) => c.req && !header.includes(c.key)).map((c) => c.key)
  if (missing.length) return { headerError: `Required columns missing from the header: ${missing.join(', ')}. Use the template.`, lines: [], shipments: [] }

  const already = new Map([...s.shipments, ...(s.migrated || [])].map((x) => [x.code, x]))
  const groups = new Map()
  let badBranch = false
  const lines = rows.slice(1).map((cells, i) => {
    const row = Object.fromEntries(header.map((h, n) => [h, String(cells[n] ?? '').trim()]))
    const errors = []
    const notes = []
    for (const c of COLUMNS) if (c.req && !row[c.key]) errors.push(`Missing ${c.key}`)
    const code = row.codigo_legado
    if (code && already.has(code)) {
      const x = already.get(code)
      const to = s.branches.find((b) => b.id === x.destBranchId)?.name
      errors.push(`Already in kargo${to ? `, destination ${to}` : ''}${x.status === 'Entregado' ? ' (delivered)' : ''}: it is not imported again`)
    }
    const date = row.fecha_emision && parseDate(row.fecha_emision)
    if (row.fecha_emision && !date) errors.push('fecha_emision is not a valid date')
    const found = findBranch(s, row.sucursal_destino)
    const dest = found.branch
    if (row.sucursal_destino && !dest) { errors.push(found.error); badBranch = true }
    const sType = idType(row.remitente_tipo_doc)
    for (const [k, who] of [['remitente', 'Sender'], ['destinatario', 'Recipient'], ['autorizado', 'Authorized person']]) {
      const doc = row[`${k}_num_doc`] || ''
      const fixed = fixDni(idType(row[`${k}_tipo_doc`]), doc)
      if (fixed !== doc) { row[`${k}_num_doc`] = fixed; notes.push(`${who}: DNI completed with a leading 0 (${fixed})`) }
    }
    if (sType === null) errors.push('remitente_tipo_doc is not valid')
    else if (sType && row.remitente_num_doc) { const e = docError(sType, row.remitente_num_doc, 'Sender'); if (e) errors.push(e) }
    const rType = idType(row.destinatario_tipo_doc)
    if (row.destinatario_tipo_doc && !rType) errors.push('destinatario_tipo_doc is not valid')
    else if (rType && row.destinatario_num_doc) { const e = docError(rType, row.destinatario_num_doc, 'Recipient'); if (e) errors.push(e) }
    const aType = idType(row.autorizado_tipo_doc)
    const hasAlt = row.autorizado_num_doc || row.autorizado_nombre
    if (hasAlt && (!aType || !row.autorizado_num_doc || !row.autorizado_nombre)) errors.push('Authorized person: fill in type, number and name, or leave all three empty')
    else if (hasAlt) { const e = docError(aType, row.autorizado_num_doc, 'Authorized person'); if (e) errors.push(e) }
    const qty = num(row.cantidad)
    if (row.cantidad && !(Number.isInteger(qty) && qty > 0)) errors.push('cantidad must be an integer greater than 0')
    const amount = parseMoney(row.importe)
    if (amount === null) errors.push(`importe «${row.importe}» is ambiguous: write it without a thousands separator (e.g. ${row.importe.replace('.', '')}.00)`)
    else if (row.importe && !(amount > 0)) errors.push('importe must be a number greater than 0')
    const weight = row.peso_kg ? num(row.peso_kg) : 0
    if (row.peso_kg && !(weight >= 0)) errors.push('peso_kg is not a number')
    const cond = norm(row.condicion_pago).replace(/\s/g, '')
    const paid = cond === 'pagado' ? true : cond === 'porpagar' ? false : null
    if (row.condicion_pago && paid === null) errors.push('condicion_pago must be PAGADO or POR PAGAR')
    const pType = paid ? payType(row.tipo_pago) : 'Por pagar'
    if (paid && !pType) errors.push(`tipo_pago «${row.tipo_pago}» is not valid`)

    if (!errors.length) {
      const item = { id: uid(), preload: '', desc: row.descripcion, qty, weight, comment: '', price: +amount.toFixed(2) }
      if (groups.has(code)) {
        const g = groups.get(code)
        if (g.destBranchId !== dest.id || g.receiver.doc !== row.destinatario_num_doc) errors.push(`Rows of ${code} do not match the destination or recipient of its first row`)
        else if (g.paid !== paid) errors.push(`Rows of ${code} mix PAGADO and POR PAGAR: use the same condicion_pago in all of them`)
        else g.items.push(item)
      } else {
        groups.set(code, {
          code, legacy: { code, operator: '', batchId: '', issuedDoc: paid ? row.comprobante_origen : '', notes: row.observaciones, line: i + 2 },
          originBranchId: null, originLabel: row.sucursal_origen, originCity: row.ciudad_origen || '', destBranchId: dest.id,
          sender: { idType: sType || 'DNI', doc: row.remitente_num_doc, name: row.remitente_nombre, phone: row.remitente_telefono, address: '' },
          receiver: { idType: rType, doc: row.destinatario_num_doc, name: row.destinatario_nombre, phone: row.destinatario_telefono, address: '' },
          altReceivers: hasAlt ? [{ idType: aType, doc: row.autorizado_num_doc, name: row.autorizado_nombre }] : [],
          items: [item], paid, paymentType: pType,
          docType: paid && row.comprobante_origen ? (/^F/i.test(row.comprobante_origen) ? 'Factura' : 'Boleta') : null,
          docNumber: paid && row.comprobante_origen ? row.comprobante_origen : null,
          securityCode: row.codigo_seguridad, status: 'Destino', createdAt: date.toISOString(), deliveredAt: null
        })
      }
    }
    return { line: i + 2, code, errors, notes, amount, row }
  })
  // Una encomienda con alguna fila con error no se importa entera
  const bad = new Set(lines.filter((l) => l.errors.length && l.code).map((l) => l.code))
  for (const l of lines) if (!l.errors.length && bad.has(l.code)) l.errors.push('Another row of this shipment has errors')
  const shipments = [...groups.values()].filter((g) => !bad.has(g.code)).map((g) => ({ ...g, total: +g.items.reduce((a, i) => a + i.price, 0).toFixed(2) }))
  return { headerError: '', lines, shipments, badBranch }
}

export { ID_TYPES }
