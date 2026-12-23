// Datos por defecto de la cuenta (empresa): en un archivo propio para que los componentes
// (comprobantes, manifiesto) no importen la página de Administrar y no se formen ciclos de importación
export const ACCOUNT_DEFAULTS = {
  timezone: 'Lima (-05:00)', currency: 'PEN - Peruvian Sol', dateFormat: 'DD/MM/YYYY (15/03/2024)', timeFormat: '24 Hour (23:59)',
  language: 'Español', status: 'Active', invoiceProvider: 'Facto', boletaNcDays: 5, facturaNcDays: 3,
  operatorName: 'KUPOS PERU SAC', ruc: '20000000001', address: 'Av. Ejemplo 123, Chimbote', phone: '', mtc: '',
  officeCopies: 1, porPagarCopies: 0, manifestHH: '', manifestMM: '',
  securityCodeByEmail: false, securityCodeOnEntry: true, skipBusPlate: false, skipCrew: false
}
