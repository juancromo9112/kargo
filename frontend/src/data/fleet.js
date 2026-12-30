/*
  Conductores y vehículos de los manifiestos Carguero: solo los creados en kargo (Administrar → Conductores /
  Vehículos Cargueros). Los de konnect son de Buses: llegan ya asignados con el servicio.
*/
// Placa o licencia para comparar: «abc-123» = «ABC 123»
export const plateKey = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

export const activeDrivers = (s) => (s.drivers || []).filter((d) => d.status === 'Active').sort((a, b) => a.name.localeCompare(b.name, 'es'))

export const activeVehicles = (s) => (s.cargoVehicles || []).filter((v) => v.status === 'Active').sort((a, b) => a.plate.localeCompare(b.plate))
