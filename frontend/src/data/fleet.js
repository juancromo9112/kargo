/*
  Conductores y vehículos para los manifiestos Carguero: los creados en kargo (Administrar → Conductores /
  Vehículos Cargueros) más los conductores y buses que envía konnect. El id distingue de dónde viene cada uno.
*/
import { konnectOn } from './konnect.js'

// Placa o licencia para comparar: «abc-123» = «ABC 123»
export const plateKey = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

/** all = también los inactivos. Si un conductor está en los dos lados (misma licencia) queda el de kargo. */
export function allDrivers(s, all = false) {
  const own = (s.drivers || []).filter((d) => all || d.status === 'Active')
  const used = new Set((s.drivers || []).map((d) => plateKey(d.license)).filter(Boolean))
  const fromKonnect = (konnectOn(s) ? s.konnectDrivers || [] : []).filter((d) => !d.license || !used.has(plateKey(d.license)))
    .map((d) => ({ id: `k-${d.konnectId}`, konnect: true, name: d.name, license: d.license, category: d.categoria, branchId: d.branchId, sucursal: d.sucursal }))
  return [...own, ...fromKonnect].sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

/** Vehículos cargueros activos de kargo y, después, los buses de konnect. */
export function allVehicles(s) {
  const own = (s.cargoVehicles || []).filter((v) => v.status === 'Active').sort((a, b) => a.plate.localeCompare(b.plate))
    .map((v) => ({ id: v.id, plate: v.plate, label: [v.plate, [v.brand, v.model].filter(Boolean).join(' ')].filter(Boolean).join(' · '), brand: v.brand || '', number: '', busId: null, permit: v.permit || '' }))
  const used = new Set((s.cargoVehicles || []).map((v) => plateKey(v.plate)))
  const buses = (konnectOn(s) ? s.konnect?.buses || [] : []).filter((b) => b.patente && !used.has(plateKey(b.patente)))
    .map((b) => ({ id: `k-${b.id}`, plate: b.patente, label: `${b.patente}${b.numeracion && b.numeracion !== b.patente ? ` · Bus ${b.numeracion}` : ''}`, brand: b.marca || '', number: b.numeracion || '', busId: b.id, permit: '' }))
  return [...own, ...buses]
}
