/*
  Entrega al destinatario: reglas compartidas por Depósito (oficina, components/DeliveryDesk.jsx)
  y por kargo app («Entrega al destinatario», pages/KargoDelivery.jsx), para que ambas graben igual.
  - Pagada: se valida el código de seguridad (Pass Code) y se marca «Entregado».
  - Por pagar: se cobra (Boleta o Factura con la serie de la agencia de destino) y se entrega.
*/
import { getState, setState, money, takeCorrelative, uid, branchName } from './store.js'

export const extrasOf = (x) => (x.altReceivers?.length ? x.altReceivers : x.altReceiver ? [x.altReceiver] : [])
// Personas registradas para retirar: el destinatario y sus destinatarios opcionales
export const pickupPeople = (x) => [x.receiver, ...extrasOf(x)].filter(Boolean)
export const sameDoc = (a, b) => String(a || '').trim().toUpperCase() === String(b || '').trim().toUpperCase()

// Busca a una persona por su documento en los envíos (para autocompletar el comprobante)
export const findPerson = (doc) => {
  if (!doc) return null
  const st = getState()
  for (const x of [...st.shipments, ...(st.migrated || [])]) {
    for (const p of [x.sender, x.receiver, x.client, ...extrasOf(x)]) if (p?.doc === doc) return p
  }
  return null
}

// Comprobante que se emitirá al cobrar: siguiente número de la serie de Boleta o Factura de la agencia de destino
export const nextDoc = (st, x, fiscal) => takeCorrelative(st, x.destBranchId, fiscal).number
export const noSeriesMsg = (st, x, fiscal) => `La agencia ${branchName(st, x.destBranchId)} no tiene una serie de ${fiscal} activa. Configúrala en Configuración › Series y Correlativos para poder cobrar.`

/**
 * Datos del comprobante al cobrar una «Por pagar». Devuelve el texto del error o null si está bien.
 * pay: { fiscal, idType, doc, name, address, secret }
 */
export function chargeError(st, x, pay) {
  const invoice = pay.fiscal === 'Factura'
  if (invoice) {
    if (String(pay.doc).length !== 11) return 'Para factura ingresa un RUC de 11 dígitos.'
    if (!pay.name.trim()) return 'Ingresa la razón social de la empresa.'
    if (!pay.address.trim()) return 'Ingresa la dirección fiscal de la empresa.'
  } else {
    if (!pay.doc.trim()) return 'Ingresa el número de documento del cliente.'
    if (pay.idType === 'DNI' && !/^\d{8}$/.test(pay.doc.trim())) return 'El DNI debe tener 8 dígitos.'
    if (!pay.name.trim()) return 'Ingresa el nombre del cliente.'
  }
  // Configuración del Sistema › Validate the receiver name and document number on To be paid delivery
  if (st.config.validateToBePaid && !/^(\d{8}|\d{11})$/.test(pay.doc.trim())) return 'El documento de quien paga debe ser un DNI (8 dígitos) o RUC (11).'
  if (x.securityCode) {
    if (!pay.secret) return 'Ingresa el código de seguridad que te da el destinatario.'
    if (pay.secret !== x.securityCode) return 'El código de seguridad no coincide. Pídeselo de nuevo al destinatario.'
  }
  // Sin serie no se cobra: quedaría pagada y sin comprobante
  if (!nextDoc(st, x, pay.fiscal)) return noSeriesMsg(st, x, pay.fiscal)
  return null
}

/**
 * Graba la entrega (y el cobro si era por pagar). Devuelve el envío actualizado.
 * charge: { fiscal, idType, doc, name, address, payType } o null si ya estaba pagada.
 */
export function commitDelivery({ collection = 'shipments', module, by, x, picked, charge = null, skipped = false }) {
  const st = getState()
  let series = st.series
  let accounting = st.accounting
  let patch = {}
  if (charge) {
    const r = takeCorrelative(st, x.destBranchId, charge.fiscal)
    series = r.series
    patch = {
      paid: true, paymentType: charge.payType, docType: charge.fiscal, docNumber: r.number, collectedAt: new Date().toISOString(),
      billing: { idType: charge.idType, doc: charge.doc, name: charge.name, address: charge.address || '' }
    }
    if (st.config.accountingPush && r.number) {
      accounting = [{ id: uid(), shipment: x.code, doc: `${charge.fiscal} ${r.number}`, kind: 'Venta', client: charge.name, clientDoc: charge.doc, amount: x.total, at: patch.collectedAt, status: 'Pendiente', retries: 0, error: '-' }, ...accounting]
    }
  }
  const updated = { ...x, ...patch, status: 'Entregado', deliveredAt: new Date().toISOString(), deliveredBy: by, deliveredTo: picked.name }
  setState({ series, accounting, [collection]: (st[collection] || []).map((y) => y.code === x.code ? updated : y) },
    { module, action: 'Encomienda entregada', record: `Shipment(${x.code})`, before: 'Destino', after: charge ? `Entregado, cobrado ${money(x.total)} (${charge.payType})` : skipped ? `Entregado, ${x.securityCode ? 'código de seguridad' : 'documento de quien recoge'} omitido` : 'Entregado' })
  return updated
}
