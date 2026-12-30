/*
  Vínculo kargo ↔ konnect (solo lectura).
  konnect es el sistema de pasajes: define las ciudades, los servicios de bus programados,
  los tipos de servicio, los buses y el despacho de cada salida (bus y conductores).
  kargo toma esos datos para vender encomiendas solo hacia destinos con servicio
  y para asignar cada encomienda a una salida concreta (servicio + fecha + bus).

  API de konnect usada (ver D:\Proyectos\konnect\backend\server):
    GET /api/scheduled-bus-services                 servicios programados (origen, destino, intermedios, ciudadesEtapas…)
    GET /api/scheduled-bus-services/departures?fecha salidas reales de un día (con desfase de hora)
    GET /api/service-dispatch?fecha=&list=1          despacho por servicio y fecha (bus, conductores)
    GET /api/service-types-config                    tipos de servicio
    GET /api/kolectivo/buses                         buses (patente, numeración)
    GET /api/regular-empleados?tipo=conductor        conductores y su licencia
*/
import { getState, setState } from './store.js'

// En local se puede apuntar a otro konnect con VITE_KONNECT_URL en frontend/.env.local
export const KONNECT_DEFAULT_URL = import.meta.env.VITE_KONNECT_URL || 'https://konnect-u7gv.onrender.com'
const TIMEOUT_MS = 70000 // Render puede tardar en despertar

export const konnectOn = (s) => !!s.konnect?.enabled

// Nombre normalizado para comparar ciudades y terminales: sin tildes, minúsculas, sin espacios extra
export const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
const slug = (v) => norm(v).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

async function get(path) {
  const base = (getState().konnect?.baseUrl || KONNECT_DEFAULT_URL).replace(/\/+$/, '')
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(base + path, { signal: ctl.signal })
    if (!res.ok) throw new Error(`konnect respondió ${res.status} en ${path}`)
    return await res.json()
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'konnect no respondió a tiempo' : e.message || 'No se pudo conectar con konnect')
  } finally { clearTimeout(t) }
}

/*
  Usuarios de konnect → kargo (solo agrega).
  GET /api/usuarios (sin contraseñas) y GET /api/sucursales. Un usuario de konnect que ya está en
  kargo (por su id de konnect o por el mismo nombre de usuario) se deja tal cual: la sincronización
  nunca cambia nombre, agencia, rol ni nada de lo que se haya ajustado en kargo. Los nuevos quedan
  como usuarios de kargo, sin contraseña: se les asigna con «Restablecer contraseña».
*/
// Rol de konnect → rol de kargo
const KONNECT_ROLE = { chairman: 'r1', administrator: 'r1', field_officer: 'r3', corporate_company: 'r5', vendedor: 'r2', vendedor_con_cambios: 'r2' }

// Agencia de kargo para una sucursal de konnect: mismo nombre, o la agencia (de konnect primero) de esa ciudad
function branchForSucursal(s, nombre) {
  const t = norm(nombre)
  if (!t) return ''
  const byName = s.branches.find((b) => norm(b.name) === t)
  if (byName) return byName.id
  const city = s.cities.find((c) => norm(c.name) === t)
  if (!city) return ''
  const inCity = s.branches.filter((b) => b.cityId === city.id && b.status === 'Active')
  return (inCity.find((b) => b.id.startsWith('k-')) || inCity[0])?.id || ''
}

/*
  konnect crea un usuario por cada empleado regular (conductores, auxiliares…) con el mismo nombre, sin marcarlo en
  /api/usuarios. Con la lista de empleados se reconocen: en kargo van en Kargo Officer, no en Regulares.
*/
export async function refreshStaff() {
  const { empleados = [] } = await get('/api/regular-empleados')
  const staff = empleados.filter((e) => e?.id != null && String(e.nombre || '').trim()).map((e) => ({ id: e.id, name: String(e.nombre).trim(), type: e.tipoEmpleado || '' }))
  if (JSON.stringify(staff) !== JSON.stringify(getState().konnectStaff || [])) setState({ konnectStaff: staff })
  return staff
}
export const staffNames = (s) => new Set([...(s.konnectStaff || []), ...(s.konnectDrivers || [])].map((e) => norm(e.name)))

export async function syncKonnectUsers() {
  const [{ usuarios = [] }, { sucursales = [] }] = await Promise.all([get('/api/usuarios'), get('/api/sucursales'), refreshStaff().catch(() => null)])
  const sucName = new Map(sucursales.map((x) => [Number(x.id), x.nombre]))
  const s = getState()
  const known = new Set(s.users.filter((u) => u.konnectId != null).map((u) => String(u.konnectId)))
  const staff = staffNames(s)
  const officerRole = s.roles.find((r) => r.name === 'Kargo Officer')
  const taken = new Set(s.users.map((u) => String(u.username || '').toLowerCase()))
  const added = []
  let existing = 0
  for (const k of usuarios) {
    if (k?.id == null) continue
    const username = String(k.username || '').trim().toLowerCase()
    if (known.has(String(k.id)) || (username && taken.has(username))) { existing++; continue }
    if (!/^[a-z0-9._-]{3,}$/.test(username)) continue // kargo no admite ese nombre de usuario
    const sucursal = sucName.get(Number(k.sucursalId)) || ''
    const role = KONNECT_ROLE[k.rol] || 'r2'
    const isStaff = role !== 'r1' && staff.has(norm(k.nombre))
    added.push({
      id: `k-u-${k.id}`, konnectId: k.id, name: String(k.nombre || username).trim(), username, password: null,
      email: '', phone: '-', roleId: (isStaff && officerRole?.id) || role, branchId: branchForSucursal(s, sucursal),
      konnectSucursal: sucursal, syncedAt: new Date().toISOString()
    })
    taken.add(username)
  }
  const skipped = usuarios.length - added.length - existing
  if (added.length) {
    setState((st) => ({ users: [...st.users, ...added] }),
      { module: 'Usuarios', action: 'Usuarios sincronizados desde konnect', record: 'konnect /api/usuarios', after: `${added.length} nuevos: ${added.map((u) => u.username).join(', ')}` })
  }
  return { added, existing, skipped, noBranch: added.filter((u) => !u.branchId).length }
}

// Ciudades de la ruta de un servicio, en orden de viaje
/*
  Conductores de konnect (Administrar → Empleado regular, tipo «conductor») → kargo.
  GET /api/regular-empleados?tipo=conductor (sin usuario, contraseña ni documento). La lista se reemplaza
  en cada sync; los accesos a kargo app se crean aparte (Usuarios → Kargo Officer → Crear acceso).
*/
const driversFrom = (s, data) => (data.empleados || []).filter((e) => e?.id != null && String(e.nombre || '').trim()).map((e) => ({
  konnectId: e.id, name: String(e.nombre).trim(), sucursal: e.sucursal || '', branchId: branchForSucursal(s, e.sucursal),
  license: e.licConducir || '', categoria: e.categoria || ''
}))

export async function syncKonnectDrivers() {
  let data
  try { data = await get('/api/regular-empleados?tipo=conductor') } catch (e) {
    throw new Error(/404/.test(e.message) ? 'konnect aún no publica la lista de empleados regulares (/api/regular-empleados)' : e.message)
  }
  const drivers = driversFrom(getState(), data)
  setState({ konnectDrivers: drivers, konnectDriversAt: new Date().toISOString() },
    { module: 'Usuarios', action: 'Conductores sincronizados desde konnect', record: 'konnect /api/regular-empleados', after: `${drivers.length} conductores` })
  return drivers
}

/** Conductores (con su licencia) y buses (placas) al día para el manifiesto Carguero. Solo guarda si algo cambió. */
export async function refreshFleet() {
  const [emp, bus] = await Promise.all([get('/api/regular-empleados?tipo=conductor'), get('/api/kolectivo/buses')])
  const s = getState()
  const drivers = driversFrom(s, emp)
  const buses = bus.buses || []
  if (JSON.stringify(drivers) !== JSON.stringify(s.konnectDrivers || [])) setState({ konnectDrivers: drivers, konnectDriversAt: new Date().toISOString() })
  if (JSON.stringify(buses) !== JSON.stringify(s.konnect?.buses || [])) setState((st) => ({ konnect: { ...st.konnect, buses } }))
}

export const routeCities = (svc) => {
  const fromStages = (svc.ciudadesEtapas || []).map((c) => c.ciudad).filter(Boolean)
  const list = fromStages.length ? fromStages : [svc.origen, ...(svc.intermedios || []), svc.destino]
  const out = []
  list.forEach((c) => { if (c && !out.some((x) => norm(x) === norm(c))) out.push(c) })
  if (svc.destino && norm(out[out.length - 1]) !== norm(svc.destino) && !out.some((x) => norm(x) === norm(svc.destino))) out.push(svc.destino)
  return out
}

// Terminales principales de cada ciudad (las paradas de ruta como «Cruce» o «Ventana» no son agencias)
const cityTerminals = (svc) => (svc.ciudadesEtapas || []).flatMap((c) =>
  (c.etapas || []).filter((e) => e.etapaDeptoPrincipal || e.llegadaPrincipal).map((e) => ({ city: c.ciudad, name: String(e.nombre || '').trim() })))
  .filter((t) => t.name)

/** Descarga destinos, servicios, tipos y buses de konnect y los integra al estado de kargo. */
export async function syncKonnect({ silent } = {}) {
  setState((st) => ({ konnect: { ...st.konnect, syncing: true, error: null } }))
  try {
    const [svc, types, buses, dest] = await Promise.all([
      get('/api/scheduled-bus-services'), get('/api/service-types-config'), get('/api/kolectivo/buses'),
      get('/api/kolectivo/destinos').catch(() => ({ destinos: [] }))
    ])
    const schedules = (svc.services || []).filter((x) => x.activo !== false && norm(x.estado) !== 'inactivo')
    const st = getState()

    // Ciudades: se reutiliza la de kargo con el mismo nombre; las nuevas se agregan marcadas como konnect
    const cities = [...st.cities]
    const cityId = (name) => {
      let c = cities.find((x) => norm(x.name) === norm(name))
      if (!c) { c = { id: `k-${slug(name)}`, name: String(name).trim(), status: 'Active', source: 'konnect' }; cities.push(c) }
      else if (!c.source) c.source = 'kargo+konnect'
      return c.id
    }
    schedules.forEach((x) => routeCities(x).forEach(cityId))
    // Además, todos los destinos de konnect (Administrar › Destinos), tengan o no servicio programado
    ;(dest.destinos || []).map((d) => d.nombre).filter(Boolean).forEach(cityId)

    // Terminales de konnect como agencias de destino; toda ciudad con servicio tiene al menos una
    const branches = [...st.branches]
    const addBranch = (name, cId) => {
      if (branches.some((b) => norm(b.name) === norm(name))) return
      branches.push({ id: `k-b-${slug(name)}`, name, cityId: cId, address: name, status: 'Active', source: 'konnect' })
    }
    schedules.forEach((x) => cityTerminals(x).forEach((t) => addBranch(t.name, cityId(t.city))))
    cities.filter((c) => c.source).forEach((c) => {
      if (!branches.some((b) => b.cityId === c.id)) addBranch(`Agencia ${c.name}`, c.id)
    })

    // Tipos de servicio de konnect
    const serviceTypes = [...st.serviceTypes]
    ;(types.items || []).forEach((t) => {
      const ex = serviceTypes.find((x) => norm(x.name) === norm(t.nombre))
      if (ex) { ex.konnectId = t.typeId; ex.source = ex.source || 'kargo+konnect' }
      else serviceTypes.push({ id: `k-t-${t.typeId || slug(t.nombre)}`, name: t.nombre, konnectId: t.typeId, status: 'Active', source: 'konnect' })
    })

    setState((s2) => ({
      cities, branches, serviceTypes,
      konnect: {
        ...s2.konnect, syncing: false, error: null, syncedAt: new Date().toISOString(),
        schedules, buses: buses.buses || [], drivers: undefined, byDate: {}
      }
    }), silent ? undefined : { module: 'konnect', action: 'Sincronización con konnect', record: 'konnect', after: `${schedules.length} servicios, ${(buses.buses || []).length} buses` })
    return { services: schedules.length }
  } catch (e) {
    setState((s2) => ({ konnect: { ...s2.konnect, syncing: false, error: e.message } }))
    throw e
  }
}

/** Trae las salidas y el despacho (bus/conductores) de un día y los guarda en caché. */
export async function loadDepartures(fecha) {
  const [dep, disp] = await Promise.all([
    get(`/api/scheduled-bus-services/departures?fecha=${fecha}`),
    get(`/api/service-dispatch?fecha=${fecha}&list=1`).catch(() => ({ records: {} }))
  ])
  setState((st) => ({ konnect: { ...st.konnect, byDate: { ...(st.konnect?.byDate || {}), [fecha]: { departures: dep.departures || [], dispatch: disp.records || {}, at: new Date().toISOString() } } } }))
}

/**
 * Salidas de un día en el formato que usa kargo.
 * Con konnect: una fila por salida (servicio + fecha) con todas las ciudades de su ruta,
 * para poder vender a destinos intermedios. Sin konnect: los servicios de práctica.
 */
export function servicesOn(s, fecha) {
  if (!konnectOn(s)) return s.services.map((x) => ({ ...x, date: fecha, stopCityIds: [x.originCityId, x.destCityId] }))
  const day = s.konnect.byDate?.[fecha]
  if (!day) return []
  const cityByName = (n) => s.cities.find((c) => norm(c.name) === norm(n))?.id
  return day.departures.map((d) => {
    const sch = (s.konnect.schedules || []).find((x) => String(x.id) === String(d.id)) || d
    const disp = day.dispatch[`${d.id}|${fecha}`]
    const bus = disp?.bus || (s.konnect.buses || []).find((b) => String(b.id) === String(disp?.busId))
    const type = s.serviceTypes.find((t) => norm(t.name) === norm(sch.serviceTypeConfigNombre))
    return {
      id: `${d.id}@${fecha}`, konnectId: d.id, date: fecha, name: d.nombre, number: d.numeroServicio || d.nombre,
      time: d.horaActual || d.horaProgramada, delay: d.desfaseMinutos || 0,
      originCityId: cityByName(d.origen), destCityId: cityByName(d.destino),
      stopCityIds: routeCities(sch).map(cityByName).filter(Boolean),
      serviceTypeId: type?.id || null,
      busId: disp?.busId || null, bus: bus?.numeracion || '', plate: bus?.patente || '',
      // konnect guarda un registro por conductor y por tramo: el mismo conductor puede venir repetido
      crew: [...new Set((disp?.conductores || []).map((c) => String(c.nombre || '').trim()).filter(Boolean))], driverLicense: (disp?.conductores || []).find((c) => c.licencia)?.licencia || '', aux: String(disp?.auxiliar?.nombre || '').trim(),
      dispatched: !!disp, source: 'konnect'
    }
  })
}

/**
 * Trae de konnect el bus y los conductores de la salida de un manifiesto de Bus: suelen asignarse
 * después de crearlo. Un dato que konnect no devuelve no borra el que ya tenía. Solo guarda si algo cambió.
 */
export async function refreshManifestService(code) {
  const find = () => getState().manifests.find((x) => x.code === code)
  const m = find()
  if (!konnectOn(getState()) || !m?.service || m.service.source !== 'konnect') return
  const fecha = m.service.date || m.travelDate
  const [dep, disp] = await Promise.all([
    get(`/api/scheduled-bus-services/departures?fecha=${fecha}`), get(`/api/service-dispatch?fecha=${fecha}&list=1`)
  ])
  const s = getState()
  const day = { departures: dep.departures || [], dispatch: disp.records || {} }
  const now = servicesOn({ ...s, konnect: { ...s.konnect, byDate: { [fecha]: day } } }, fecha).find((x) => String(x.id) === String(m.serviceId))
  const cur = find()
  if (!now || !cur || cur.status === 'Anulado') return
  const service = { ...cur.service }
  if (now.plate) Object.assign(service, { busId: now.busId, bus: now.bus, plate: now.plate })
  if (now.crew.length) Object.assign(service, { crew: now.crew, driverLicense: now.driverLicense })
  if (now.aux) service.aux = now.aux
  const patch = { service, vehicle: service.plate || '-', driver1: service.crew?.[0] || '-', driver2: service.crew?.[1] || '-' }
  if (Object.keys(patch).every((k) => JSON.stringify(patch[k]) === JSON.stringify(cur[k]))) return
  setState((st) => ({ manifests: st.manifests.map((x) => x.code === code ? { ...x, ...patch } : x) }),
    { module: 'Manifiesto', action: 'Bus y conductores actualizados desde konnect', record: `Manifest(${code})`, after: `${patch.vehicle} · ${patch.driver1}` })
}

/** Lo que falta para generar un manifiesto: conductor y/o placa del bus. */
export const manifestMissing = (m) => [(!m.driver1 || m.driver1 === '-') && 'conductor', (!m.vehicle || m.vehicle === '-') && 'placa del bus'].filter(Boolean)

/**
 * Qué le falta a una salida de konnect para asignarle encomiendas: bus (placa) y/o tripulación.
 * «Skip bus plate» y «Skip crew» (Configuración de cuenta) saltan cada validación.
 * Devuelve [] si se puede asignar.
 */
export function serviceMissing(s, sv) {
  if (!konnectOn(s) || !sv) return []
  const co = s.company || {}
  const hasCrew = (sv.crew || []).some((c) => c && c !== '-')
  return [!co.skipBusPlate && !sv.plate && 'bus', !co.skipCrew && !hasCrew && 'tripulación'].filter(Boolean)
}
export const serviceMissingMsg = (miss) => `Esta salida aún no tiene ${miss.join(' ni ')} ${miss.length > 1 ? 'asignados' : miss[0] === 'tripulación' ? 'asignada' : 'asignado'} en konnect`

/**
 * Nombre del servicio tal como se elige al crear la encomienda con GRT: con konnect es su nombre
 * (p. ej. «LIMA-TRUJILLO 15:00»); los servicios de práctica se nombran igual, ORIGEN-DESTINO HH:MM.
 */
export function serviceLabel(s, sv, serviceId) {
  const x = sv || s.services.find((v) => String(v.id) === String(serviceId))
  if (!x) return serviceId || '-'
  if (x.source === 'konnect' || x.name) return x.name || x.number || x.id
  const city = (id) => s.cities.find((c) => c.id === id)?.name || ''
  const o = city(x.originCityId), d = city(x.finalDestCityId || x.destCityId)
  return o && d ? `${o}-${d} ${x.time || ''}`.trim().toUpperCase() : x.number || x.id
}

// ¿La salida pasa por el origen y luego por el destino?
export const serves = (sv, originCityId, destCityId) => {
  const stops = sv.stopCityIds || [sv.originCityId, sv.destCityId]
  const a = stops.indexOf(originCityId)
  const b = stops.indexOf(destCityId)
  return a >= 0 && b > a
}

/**
 * ¿Ya salió el manifiesto de esta salida para el tramo origen → destino? Se mira por tramo: si el de A → D ya se
 * generó (En ruta o recibido), ese tramo se cierra, pero B → D sigue abierto hasta que B genere el suyo.
 * Un manifiesto «Creado» aún admite encomiendas y uno anulado no cuenta.
 */
export const manifestSent = (s, sv, originCityId, destCityId) => !!sv && s.manifests.some((m) =>
  ['En ruta', 'Recibido parcial', 'Recibido'].includes(m.status) && String(m.serviceId) === String(sv.id) && m.travelDate === sv.date &&
  m.originCityId === originCityId && m.destCityId === destCityId)

/** Destinos a los que hay servicio konnect saliendo de una ciudad (cualquier día). */
export function konnectDestinations(s, originCityId) {
  const cityByName = (n) => s.cities.find((c) => norm(c.name) === norm(n))?.id
  const out = new Set()
  ;(s.konnect?.schedules || []).forEach((sch) => {
    const stops = routeCities(sch).map(cityByName)
    const i = stops.indexOf(originCityId)
    if (i >= 0) stops.slice(i + 1).forEach((c) => c && out.add(c))
  })
  return out
}
