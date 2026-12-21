/*
  Lector mínimo de Excel (.xlsx), sin librerías: abre el ZIP, toma la primera hoja visible y la devuelve
  como filas de texto, igual que parseCsv. Las fechas salen como YYYY-MM-DD HH:MM.
*/
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const BAD = 'The Excel file could not be read. Open it in Excel and save it again as .xlsx.'

/** Tipo real del archivo por sus primeros bytes: 'xlsx' (ZIP), 'xls' (formato antiguo o con contraseña) o 'text'. */
export function sniff(buffer) {
  const b = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength))
  if (b[0] === 0x50 && b[1] === 0x4b) return 'xlsx'
  if (b[0] === 0xd0 && b[1] === 0xcf) return 'xls'
  return 'text'
}

// ZIP: nombre → función que descomprime la entrada
function unzip(buffer) {
  const v = new DataView(buffer)
  let end = buffer.byteLength - 22
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error(BAD)
  const files = new Map()
  let p = v.getUint32(end + 16, true)
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    const method = v.getUint16(p + 10, true)
    const size = v.getUint32(p + 20, true)
    const nameLen = v.getUint16(p + 28, true)
    const at = v.getUint32(p + 42, true)
    const name = new TextDecoder().decode(new Uint8Array(buffer, p + 46, nameLen))
    files.set(name, async () => {
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true)
      const raw = new Uint8Array(buffer, start, size)
      const stream = method === 0 ? new Blob([raw]).stream() : new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
      return new Response(stream).text()
    })
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
  }
  return files
}

const all = (node, tag) => [...node.getElementsByTagNameNS('*', tag)]
// Texto de una celda o cadena compartida (puede venir en tramos con formato); sin la guía fonética
const textOf = (node) => all(node, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('')
const colOf = (ref) => [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

const pad = (n) => String(n).padStart(2, '0')
function serialToText(n, date1904) {
  const d = new Date(Math.round((n + (date1904 ? 1462 : 0) - 25569) * 1440) * 60000)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}${n % 1 ? ` ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : ''}`
}
function numberToText(n, code) {
  if (/^0+$/.test(code) && Number.isInteger(n)) return String(n).padStart(code.length, '0') // formato «00000000»: conserva los ceros
  const t = String(Number(n.toPrecision(15)))
  // Un número de Excel no es ambiguo: 1.234 es 1.234, no mil doscientos treinta y cuatro (ver parseMoney)
  return /\.\d{3}$/.test(t) ? `${t}0` : t
}

export async function readXlsx(buffer) {
  try {
    const files = unzip(buffer)
    const xml = async (name) => (files.has(name) ? new DOMParser().parseFromString(await files.get(name)(), 'application/xml') : null)
    const book = await xml('xl/workbook.xml')
    const rels = await xml('xl/_rels/workbook.xml.rels')
    const sheet = all(book, 'sheet').find((x) => !/hidden/i.test(x.getAttribute('state') || ''))
    const relId = sheet.getAttributeNS(NS_REL, 'id') || sheet.getAttribute('r:id')
    const target = all(rels, 'Relationship').find((r) => r.getAttribute('Id') === relId).getAttribute('Target')
    const doc = await xml(target.startsWith('/') ? target.slice(1) : `xl/${target}`)
    const sst = await xml('xl/sharedStrings.xml')
    const strings = sst ? all(sst, 'si').map(textOf) : []
    const date1904 = /^(1|true)$/.test(all(book, 'workbookPr')[0]?.getAttribute('date1904') || '')

    // Formato numérico de cada estilo: dice si el número es una fecha
    const styles = await xml('xl/styles.xml')
    const custom = new Map(styles ? all(styles, 'numFmt').map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') || '']) : [])
    const xfs = styles && all(styles, 'cellXfs')[0] ? all(all(styles, 'cellXfs')[0], 'xf') : []
    const formats = xfs.map((x) => {
      const id = x.getAttribute('numFmtId') || '0'
      const code = custom.get(id) || ''
      const isDate = custom.has(id) ? /[ymdhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) : (+id >= 14 && +id <= 22) || (+id >= 45 && +id <= 47)
      return { code, isDate }
    })

    const rows = []
    for (const r of all(doc, 'row')) {
      const row = []
      for (const c of all(r, 'c')) {
        const ref = c.getAttribute('r')
        const n = ref ? colOf(ref) : row.length
        while (row.length < n) row.push('')
        const type = c.getAttribute('t')
        const v = all(c, 'v')[0]?.textContent ?? ''
        const f = formats[+c.getAttribute('s') || 0]
        row[n] = type === 's' ? strings[+v] || ''
          : type === 'inlineStr' ? textOf(c)
            : (type && type !== 'n') || v === '' ? v
              : f?.isDate ? serialToText(+v, date1904) : numberToText(+v, f?.code || '')
      }
      if (row.some((x) => x.trim() !== '')) rows.push(row)
    }
    return rows
  } catch (e) {
    throw new Error(BAD)
  }
}
