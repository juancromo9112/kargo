// Copia de frontend/src/data/seed.js (npm run sync-seed). No editar aquí.
// Datos iniciales ficticios para practicar. Nombres, documentos y teléfonos son inventados.

const iso = (daysAgo, h = 10, m = 0) => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

export const ID_TYPES = ['DNI', 'RUC', 'Carnet de extranjería', 'Pasaporte']
export const PAYMENT_TYPES = ['Efectivo', 'Tarjeta', 'Por pagar', 'Yape', 'Transferencia', 'Plin']
export const SHIPMENT_STATES = ['Origen', 'En ruta', 'Destino', 'Entregado', 'Anulado']
// Migración: ver y entregar las encomiendas migradas / importar y quitar lotes
export const MIGRATION_PRIVILEGES = ['Show Migration Tab', 'Can Import Migration']
// Privilegios tal como aparecen en kargo › Roles › Asignar Privilegios (5 grupos + Migración)
export const PRIVILEGE_GROUPS = [
  { name: 'Gestionar', items: [
    'Show User Tab', 'Show Role Tab', 'Show Destination Tab', 'Show Branch Tab', 'Show Drivers Tab', 'Show Cargo Vehicles Tab', 'Show Sync Destinations From Konnect',
    'Show Sync Users From Konnect', 'Show User Reset Password Link', 'Activate Counter Module', 'Force Counter Login',
    'Log Counter Account Activity', 'Can See Manage Payment Type', 'Allow Bypass Shippment', 'Allow User to Cancel the Shipment',
    'Can Access System Config', 'Allow Courtesy Shipment', 'Can Access Audit History', 'Allow User to access Electronic Invoicing Control', 'Show kargo app Tab',
    'Can Manage Terms and Conditions', 'Allow Reset Security Code', 'Can edit payload in Electronic Invoicing Control',
    'Show Sync Service Types From Konnect', 'Allow access to manage the Expense/Income List', 'Allow access to register Expense and Income',
    'Can access Accounting Report Sync', 'Allow access to see other users Expense and Income', 'Allow access to the shipment XML',
    'Allow the User to perform a Partial Cancellation', 'Allow the User to perform a Permanent Cancellation', 'Allow Switch User',
    'Allow Skip Security Code Validation During Delivery', 'Allow Recibo at the Delivery of To Be Paid Parcels',
    'Can access StarSoft Report Sync', 'Can Manage Starsoft Account Config'
  ] },
  { name: 'Sys Side', items: ['Show Account Configuration Tab', 'Show Report Tab'] },
  { name: 'Módulos Generales', items: [
    'Show Shipment Tab', 'Show Inventory Tab', 'Show General Configuration Tab', 'Show Preload Item Tab', 'Show Rate Tab',
    'Show Storage Tab', 'Show Series Tab', 'Show Customers Tab', 'Show Control Tower Tab', 'Can See Other Branch Shipments', 'Allow to show in journey services',
    'Hide Luggage Dimensions / Show Comments', 'Allow to select past dates in the Shipment service selection',
    'Can assign new Consignee for the Shipment', 'Hide Preload field in Shipment creation'
  ] },
  { name: 'Migración', items: MIGRATION_PRIVILEGES },
  { name: 'Manifiesto', items: [
    'Show Manifest Tab', 'Show Receipt Manifest Tab', 'Allow to Create Manifest with Private Vehicle', 'Allow Receipt of Any Manifest in City',
    'Allow Delete Manifest with GRE', 'Can access to generate GRE', 'Can See Other Branch Manifest', 'Can Access Manifest Actions In Control Tower',
    'Allow to edit Manifest', 'Allow to Delete Manifest', 'Allow to Add/Remove Items of an On Route Manifest from the Control Tower'
  ] },
  { name: 'Informes', items: ['Shipment Report', 'Counter Collection Report', 'To Be Paid Shipments Report', 'Detailed Accountable Report'] }
]
export const ALL_PRIVILEGES = PRIVILEGE_GROUPS.flatMap((g) => g.items)

// Roles guardados con los privilegios antiguos (uno por menú) → privilegios de kargo
export const LEGACY_PRIVILEGES = {
  'Envíos': ['Show Shipment Tab', 'Allow to show in journey services'], 'Inventario': ['Show Inventory Tab'],
  'Nuevo Manifiesto': ['Show Manifest Tab'], 'Recepción de Manifiesto': ['Show Receipt Manifest Tab'], 'Depósito': ['Show Storage Tab'],
  'Gastos e ingresos': ['Allow access to register Expense and Income'], 'Torre de control': ['Show Control Tower Tab'],
  'Administrar': ['Show User Tab', 'Show Branch Tab', 'Show Destination Tab'], 'Series y Correlativos': ['Show Series Tab'],
  'Informes': ['Show Report Tab', 'Shipment Report', 'Counter Collection Report', 'To Be Paid Shipments Report', 'Detailed Accountable Report'],
  'Configuración': ['Show Account Configuration Tab', 'Show Rate Tab', 'Activate Counter Module', 'Can See Manage Payment Type', 'Can Manage Terms and Conditions', 'Show General Configuration Tab', 'Allow access to manage the Expense/Income List', 'Show Role Tab', 'Can Access Audit History', 'Can access Accounting Report Sync', 'Can Access System Config'],
  'Control de Facturación Electrónica': ['Allow User to access Electronic Invoicing Control']
}

export function seed() {
  const cities = [
    { id: 'c1', name: 'Lima', region: 'LMA', status: 'Active', createdAt: iso(90), updatedAt: iso(90) },
    { id: 'c2', name: 'Chimbote', region: 'ANC', status: 'Active', createdAt: iso(90), updatedAt: iso(90) },
    { id: 'c3', name: 'Nuevo Chimbote', region: 'ANC', status: 'Active', createdAt: iso(90), updatedAt: iso(90) },
    { id: 'c4', name: 'Casma', region: 'ANC', status: 'Active', createdAt: iso(90), updatedAt: iso(90) },
    { id: 'c5', name: 'Huarmey', region: 'ANC', status: 'Active', createdAt: iso(90), updatedAt: iso(90) },
    { id: 'c6', name: 'Huaraz', region: 'ANC', status: 'Active', createdAt: iso(30), updatedAt: iso(30) },
    { id: 'c7', name: 'Barranca', region: 'LMA', status: 'Inactive', createdAt: iso(90), updatedAt: iso(60) }
  ]

  const branches = [
    { id: 'b1', name: 'Lima Terminal Central', cityId: 'c1', contact: '900000001', email: 'lima@demo.pe', address: 'Av. Demo 100', status: 'Active' },
    { id: 'b2', name: 'Chimbote Terminal', cityId: 'c2', contact: '900000002', email: 'chimbote@demo.pe', address: 'Av. Ejemplo 200', status: 'Active' },
    { id: 'b3', name: 'Nuevo Chimbote Oficina', cityId: 'c3', contact: '900000003', email: '', address: 'Mz. A Lote 1', status: 'Active' },
    { id: 'b4', name: 'Casma Agencia', cityId: 'c4', contact: '900000004', email: '', address: 'Jr. Prueba 45', status: 'Active' },
    { id: 'b5', name: 'Huarmey Agencia', cityId: 'c5', contact: '900000005', email: '', address: 'Panamericana Km 290', status: 'Active' },
    { id: 'b6', name: 'Huaraz Agencia', cityId: 'c6', contact: '900000006', email: '', address: 'Jr. Muestra 407', status: 'Active' },
    { id: 'b7', name: 'Barranca Agencia', cityId: 'c7', contact: '900000007', email: '', address: 'Av. Ficticia 921', status: 'Inactive' }
  ]

  const roles = [
    { id: 'r1', name: 'Admin', privileges: [...ALL_PRIVILEGES] },
    { id: 'r2', name: 'Vendedor', privileges: ['Show Shipment Tab', 'Show Inventory Tab', 'Show Manifest Tab', 'Show Receipt Manifest Tab', 'Show Storage Tab', 'Show Migration Tab','Allow access to register Expense and Income', 'Show Control Tower Tab', 'Allow to show in journey services', 'Can access to generate GRE'] },
    { id: 'r3', name: 'Branch Manager', privileges: ['Show Shipment Tab', 'Show Inventory Tab', 'Show Manifest Tab', 'Show Receipt Manifest Tab', 'Show Storage Tab', 'Show Migration Tab','Allow access to register Expense and Income', 'Show Control Tower Tab', 'Allow to show in journey services', 'Can access to generate GRE', 'Can See Other Branch Shipments', 'Can See Other Branch Manifest', 'Show Report Tab', 'Shipment Report', 'Counter Collection Report', 'To Be Paid Shipments Report'] },
    { id: 'r4', name: 'Accountant', privileges: ['Show Report Tab', 'Shipment Report', 'Counter Collection Report', 'To Be Paid Shipments Report', 'Detailed Accountable Report', 'Allow access to register Expense and Income', 'Allow access to see other users Expense and Income', 'Allow User to access Electronic Invoicing Control', 'Can access Accounting Report Sync'] },
    { id: 'r5', name: 'Comisionista', privileges: ['Show Shipment Tab', 'Show Inventory Tab', 'Show Storage Tab'] },
    { id: 'r6', name: 'Kargo Officer', privileges: ['Show kargo app Tab'] }
  ]

  const users = [
    { id: 'u1', name: 'Administrador Demo', username: 'admin', password: 'admin123', email: 'admin@demo.pe', phone: '-', roleId: 'r1', branchId: 'b1' },
    { id: 'u2', name: 'Valeria Ríos (demo)', username: 'vendedor', password: 'vendedor123', email: '', phone: '-', roleId: 'r2', branchId: 'b2' },
    { id: 'u3', name: 'Martín Salas (demo)', username: 'jefe', password: 'jefe123', email: '', phone: '-', roleId: 'r3', branchId: 'b1' },
    { id: 'u4', name: 'Lucía Paredes (demo)', username: 'contador', password: 'contador123', email: '', phone: '-', roleId: 'r4', branchId: 'b1' },
    { id: 'u-conductor', name: 'Jorge Huamán (demo)', username: 'conductor', password: 'conductor123', email: '', phone: '-', roleId: 'r6', branchId: 'b1' }
  ]

  const serviceTypes = [
    { id: 'st1', name: 'CARGUERO', konnectId: 2, status: 'Active' },
    { id: 'st2', name: 'PREMIUM COMFORT', konnectId: 1, status: 'Active' },
    { id: 'st3', name: 'PRIMERA CLASE', konnectId: 3, status: 'Active' },
    { id: 'st4', name: 'PREMIUM EXCLUSIVO', konnectId: 4, status: 'Active' }
  ]

  // Servicios de bus (vienen de konnect en el sistema real)
  const services = []
  const routes = [['c2', 'c1'], ['c1', 'c2'], ['c4', 'c1'], ['c1', 'c4'], ['c5', 'c1'], ['c3', 'c1'], ['c6', 'c1'], ['c1', 'c6']]
  const crews = [['Carlos Quispe (demo)', '-'], ['Jorge Huamán (demo)', 'Pedro Lázaro (demo)'], ['Raúl Mendoza (demo)', '-']]
  const plates = ['T0X101', 'T7Y202', 'T7Z303']
  let sid = 1000
  routes.forEach(([o, d], i) => {
    ;['08:00', '14:30', '22:00'].forEach((time, j) => {
      services.push({
        id: String(++sid), originCityId: o, destCityId: d, time,
        serviceTypeId: serviceTypes[(i + j) % serviceTypes.length].id,
        crew: crews[(i + j) % crews.length], bus: String(100 + ((i + j) % 9)), plate: plates[(i + j) % plates.length]
      })
    })
  })

  const series = []
  branches.forEach((b, i) => {
    const n = String(i + 1).padStart(2, '0')
    series.push({ id: `s${i}a`, branchId: b.id, docType: 'Boleta', serie: `BB${n}`, next: 101, active: true })
    series.push({ id: `s${i}b`, branchId: b.id, docType: 'Factura', serie: `FF${n}`, next: 21, active: true })
    series.push({ id: `s${i}c`, branchId: b.id, docType: 'Manifiesto', serie: `ME0${n}`, next: 1, active: true })
    series.push({ id: `s${i}d`, branchId: b.id, docType: 'GRT', serie: `V0${n}`, next: 1, active: true })
    // Códigos de encomienda con grupo de impresoras (System Configuration › Allow to use printer group for CE/CP)
    series.push({ id: `s${i}e`, branchId: b.id, docType: 'CP', serie: `CP${n}`, next: 1, active: true })
    series.push({ id: `s${i}f`, branchId: b.id, docType: 'CE', serie: `CE${n}`, next: 1, active: true })
  })

  const mk = (code, daysAgo, originBranchId, destBranchId, porPagar, payment, total, desc, status, sender, receiver) => ({
    code, docType: 'Boleta', docNumber: null, paymentType: payment, paid: !porPagar,
    sender: { idType: 'DNI', doc: sender[1], name: sender[0], phone: '900111222', address: 'Dirección de prueba' },
    receiver: { idType: 'DNI', doc: receiver[1], name: receiver[0], phone: '900333444' },
    securityCode: '1234',
    originBranchId, destBranchId,
    items: [{ id: 'i1', preload: '', desc, qty: 1, weight: 3, comment: '', price: total }],
    serviceTypeId: 'st1', total, status, manifestCode: null,
    createdAt: iso(daysAgo, 9 + (daysAgo % 8), 15), createdBy: 'Administrador Demo',
    receivedAt: null, deliveredAt: null, deliveredBy: null
  })

  const shipments = [
    mk('CP-1A2B3C4D-K', 0, 'b2', 'b1', false, 'Efectivo', 25, '01 caja mediana', 'Origen', ['Ana Torres (demo)', '40000001'], ['Luis Vega (demo)', '40000002']),
    mk('CE-5E6F7A8B-M', 0, 'b2', 'b1', true, 'Por pagar', 15, '01 sobre de documentos', 'Origen', ['Rosa Díaz (demo)', '40000003'], ['Mario León (demo)', '40000004']),
    mk('CP-9C0D1E2F-P', 0, 'b4', 'b1', false, 'Yape', 30, '02 paquetes', 'Origen', ['Elena Cruz (demo)', '40000005'], ['Pablo Soto (demo)', '40000006']),
    mk('CP-3A4B5C6D-R', 1, 'b1', 'b2', false, 'Tarjeta', 40, 'Caja grande (repuestos)', 'Destino', ['Iván Ramos (demo)', '40000007'], ['Sofía Gil (demo)', '40000008']),
    mk('CE-7E8F9A0B-S', 1, 'b1', 'b2', true, 'Por pagar', 20, 'Saco de ropa', 'Destino', ['Nora Vidal (demo)', '40000009'], ['Hugo Paz (demo)', '40000010']),
    mk('CP-2C3D4E5F-T', 3, 'b5', 'b1', false, 'Efectivo', 18, 'Paquete blanco', 'Entregado', ['Julia Rojas (demo)', '40000011'], ['Diego Luna (demo)', '40000012'])
  ]
  shipments[3].manifestCode = 'ME001-0000000001'
  shipments[4].manifestCode = 'ME001-0000000001'
  shipments[3].receivedAt = iso(0, 7)
  shipments[4].receivedAt = iso(0, 7)
  shipments[5].receivedAt = iso(2, 7)
  shipments[5].deliveredAt = iso(2, 12)
  shipments[5].deliveredBy = 'Administrador Demo'

  const manifests = [{
    code: 'ME001-0000000001', type: 'Bus', serviceId: '1004', originBranchId: 'b1', originCityId: 'c1', destCityId: 'c2',
    date: iso(1, 22), driver1: 'Jorge Huamán (demo)', driver2: 'Pedro Lázaro (demo)', vehicle: 'T7Y202',
    shipmentCodes: ['CP-3A4B5C6D-R', 'CE-7E8F9A0B-S'], status: 'Recibido', receivedAt: iso(0, 7), receivedCodes: ['CP-3A4B5C6D-R', 'CE-7E8F9A0B-S']
  }]
  series.find((s) => s.branchId === 'b1' && s.docType === 'Manifiesto').next = 2

  return {
    session: null,
    company: { name: 'KUPOS PERU SAC', language: 'Español', currency: 'PEN - Peruvian Sol', dateFormat: 'DD/MM/YYYY (15/03/2024)', timeFormat: '24 Hour (23:59)', timezone: 'Lima (-05:00)', status: 'Active', createdAt: iso(120), updatedAt: iso(60) },
    cities, branches, roles, users, serviceTypes, services, series, shipments, manifests,
    // Vínculo con konnect: destinos, servicios, buses y despacho se leen de su API
    konnect: { enabled: true, baseUrl: (import.meta.env || {}).VITE_KONNECT_URL || 'https://konnect-u7gv.onrender.com', syncedAt: null, schedules: [], buses: [], byDate: {} },
    transactions: [],
    // Migración: encomiendas importadas del sistema anterior de un operador, y sus lotes
    migrated: [], migrationBatches: [], drivers: [], cargoVehicles: [],
    expenseCategories: [
      { id: 'e1', kind: 'Gasto', name: 'Movilidad', description: 'Taxis y traslados', status: 'Active', createdAt: iso(30) },
      { id: 'e2', kind: 'Gasto', name: 'Útiles de oficina', description: 'Papel, cinta, etiquetas', status: 'Active', createdAt: iso(30) },
      { id: 'e3', kind: 'Ingreso', name: 'Embalaje', description: 'Venta de cajas y embalaje', status: 'Active', createdAt: iso(30) }
    ],
    counters: [
      { id: 'k1', name: 'Caja Admin', branchId: 'b1', userId: 'u1', pos: 'POS Lima 1', status: 'Activo' },
      { id: 'k2', name: 'Caja Vendedor', branchId: 'b2', userId: 'u2', pos: 'POS Chimbote 1', status: 'Activo' }
    ],
    posList: [
      { id: 'pos-1', name: 'POS Lima 1', branchId: 'b1', status: 'Activo' },
      { id: 'pos-2', name: 'POS Chimbote 1', branchId: 'b2', status: 'Activo' }
    ],
    paymentByRole: Object.fromEntries(roles.map((r) => [r.id, r.name === 'Comisionista' ? ['Efectivo', 'Por pagar'] : [...PAYMENT_TYPES]])),
    rates: { minWeight: 1, freePrice: true, routes: [{ id: 'rt1', originCityId: 'c2', destCityId: 'c1', perKg: 2.5 }, { id: 'rt2', originCityId: 'c1', destCityId: 'c2', perKg: 2.5 }] },
    config: {
      newManifestFlow: true, skipGrt: false, assignServiceType: true, printerGroup: false, starsoftPush: false,
      printOnDelivery: false, homeDelivery: false, accountingPush: true, autoCloseCounters: false, validateToBePaid: false
    },
    terms: { text: 'El remitente declara que el contenido del envío no es ilícito ni peligroso. La empresa no se responsabiliza por objetos de valor no declarados. Las encomiendas no recogidas en 30 días podrán ser rematadas.', qr: true },
    invoiceQueue: [
      { id: 'q1', type: 'GRT', ref: 'ME001-0000000001', client: '', status: 'Error', attempts: 1, at: iso(1, 22) },
      { id: 'q2', type: 'Factura', ref: 'CP-3A4B5C6D-R', client: 'Iván Ramos (demo)', status: 'Error', attempts: 3, at: iso(1, 11) }
    ],
    accounting: [],
    audit: []
  }
}
