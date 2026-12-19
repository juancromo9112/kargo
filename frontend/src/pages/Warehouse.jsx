// Depósito: entrega de los envíos de kargo que llegaron a la agencia (ver components/DeliveryDesk.jsx)
import { PageHeader } from '../components/ui.jsx'
import DeliveryDesk from '../components/DeliveryDesk.jsx'

export default function Warehouse() {
  return (
    <>
      <PageHeader title="Depósito" />
      <DeliveryDesk collection="shipments" module="Depósito" />
    </>
  )
}
