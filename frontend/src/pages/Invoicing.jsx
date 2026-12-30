import { useStore, setState, fmtDateTime } from '../data/store.js'
import { Card, DataTable, Badge, PageHeader, toast } from '../components/ui.jsx'

export default function Invoicing() {
  const s = useStore()
  const rows = s.invoiceQueue.filter((x) => !['Aceptado', 'Anulada'].includes(x.status))

  // Práctica: el reintento se acepta con un 80 % de probabilidad, para ver ambos casos
  const retry = (q) => {
    const ok = Math.random() < 0.8
    setState((st) => ({ invoiceQueue: st.invoiceQueue.map((x) => x.id === q.id ? { ...x, attempts: x.attempts + 1, status: ok ? 'Aceptado' : 'Error', at: new Date().toISOString() } : x) }),
      { module: 'Facturación Electrónica', action: 'Reintento de emisión', record: `${q.type}(${q.ref})`, before: q.status, after: ok ? 'Aceptado' : 'Error' })
    toast(ok ? `${q.type} ${q.ref} aceptado por SUNAT (simulado)` : `${q.type} ${q.ref} volvió a fallar`, ok ? 'ok' : 'err')
  }

  return (
    <>
      <PageHeader title="Control de Facturación Electrónica" subtitle="Boletas, facturas y notas de crédito que quedaron pendientes de reintentar frente a FACTO/SUNAT." />
      <Card title="Cola de emisión" actions={rows.length > 0 && <button className="btn red sm" onClick={() => rows.forEach(retry)}>Reintentar todo</button>}>
        <DataTable rows={rows} initialSize={20} columns={[
          { label: 'Tipo', key: 'type' },
          { label: 'Encomienda', key: 'ref' },
          { label: 'Cliente', render: (x) => x.client || '-' },
          { label: 'Estado', render: (x) => <Badge>{x.status}</Badge> },
          { label: 'Intentos', key: 'attempts' },
          { label: 'Fecha', render: (x) => fmtDateTime(x.at) },
          { label: '', render: (x) => <button className="btn ghost xs" onClick={() => retry(x)}>Reintentar</button> }
        ]} />
      </Card>
    </>
  )
}
