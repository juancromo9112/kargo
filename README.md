# kargo · réplica de práctica del sistema de encomiendas

Réplica del sistema **kargo** (encomiendas de konnect) para capacitación: mismos menús, pantallas y flujo de trabajo, con datos ficticios. No se conecta al sistema real; todo se guarda en el `localStorage` del navegador.

## Estructura

```
kargo/
├── frontend/   App React + Vite (todas las pantallas; datos en localStorage)
└── backend/    Reservado para la API (aún vacío)
```

## Uso

```powershell
cd frontend
npm install
npm run dev
```

Abre http://localhost:3002 e ingresa con un usuario de práctica:

| Usuario | Contraseña | Rol · agencia |
|---|---|---|
| `admin` | `admin123` | Admin · Lima Terminal Central (ve todos los menús) |
| `vendedor` | `vendedor123` | Vendedor · Chimbote Terminal |
| `jefe` | `jefe123` | Branch Manager · Lima |

El código de seguridad de las encomiendas de ejemplo es `1234`. En el menú del avatar, **Restablecer datos de práctica** vuelve todo al estado inicial.

## Vínculo con konnect

kargo toma de **konnect** (el sistema de pasajes) los destinos y los servicios de bus, solo leyendo su API; no modifica nada en konnect.

| Qué | De dónde (API de konnect) | Para qué en kargo |
|---|---|---|
| Ciudades y terminales | `GET /api/scheduled-bus-services` (`ciudadesEtapas`, terminales principales) | Destinos y sucursales de destino; solo se vende hacia ciudades con servicio desde la agencia |
| Tipos de servicio | `GET /api/service-types-config` | «Tipo de Servico» del envío |
| Salidas del día | `GET /api/scheduled-bus-services/departures?fecha=` | Botón del bus en Nuevo envío y búsqueda en Nuevo Manifiesto (incluye ciudades intermedias) |
| Bus y conductores | `GET /api/service-dispatch?fecha=&list=1` y `GET /api/kolectivo/buses` | Bus asignado a la salida; si konnect aún no la despachó, el bus se elige en kargo |

Se configura en **Configuración › Configuración de Cuenta › Integración con konnect** (activar, URL de la API y «Sincronizar ahora»). Por defecto apunta a `https://konnect-u7gv.onrender.com`; en local, el backend de konnect corre en `http://localhost:3001`. kargo se resincroniza solo al entrar si pasaron más de 15 minutos. Con el vínculo desactivado se usan los servicios de práctica.

## Menús replicados

| Menú | Ruta | Qué hace |
|---|---|---|
| Envíos | `/shipments` | Nuevo envío: pago (boleta/factura), remitente, destinatario, artículos con precarga, IGV 18 %, ticket imprimible |
| Inventario | `/inventory` | Envíos emitidos por la agencia, filtros y anulación |
| Nuevo Manifiesto | `/new-manifest` | Busca servicios de bus por ruta y fecha, arma el manifiesto y lo despacha |
| Recepción de Manifiesto | `/receipt-manifest` | Recibe manifiestos marcando lo que llegó (recepción completa o parcial) |
| Depósito | `/warehouse` | Entrega al destinatario validando documento y código; cobra los envíos por pagar |
| Migración | `/migration` | Importa desde CSV las encomiendas pendientes del sistema anterior de un operador y las entrega igual que Depósito |
| Gastos e ingresos | `/expense-income` | Registra y anula gastos/ingresos de caja |
| Torre de control | `/control-tower` | Vista global de envíos y manifiestos |
| Administrar | `/users`, `/manage/*` | Usuarios, agencias y destinos (la Configuración del Sistema está en Configuración › Configuración de Cuenta) |
| Informes | `/reports` | Envíos, entregas, manifiestos, gastos e ingresos y caja; exporta CSV |
| Configuración | `/rate-configurations`, `/manage/*` | Un solo ítem en el menú izquierdo; sus subsecciones (Configuración de Cuenta con el formulario completo de la empresa, tarifas por kg y precio libre, ventanillas/POS, tipos de pago por rol, términos y condiciones, tipo de servicio, lista de gastos/ingresos, roles y privilegios, registro de auditoría, sincronización de reporte contable y series y correlativos) van en una barra lateral derecha, como en konnect |
| Control de Facturación Electrónica | `/electronic-invoicing-control` | Cola de documentos con error y reintento (simulado) |

## Migración de encomiendas pendientes

Para un operador que se pasa a kargo con encomiendas aún sin entregar en su sistema anterior. En **Migración** se elige el operador de origen, se sube un CSV, se revisa la vista previa fila por fila (las filas con error no se importan y se pueden descargar) y se importa el lote. Las encomiendas quedan en la agencia de destino y se entregan como en Depósito: las **pagadas** con código de seguridad (o, si no tienen, escribiendo el documento de quien retira) y las **por pagar** validando la identidad, cobrando y emitiendo boleta o factura con las series de kargo. En «Lotes importados» se ve el avance de cada lote y se pueden quitar sus pendientes.

Privilegios (Roles › grupo Migración): `Show Migration Tab` (ver y entregar) y `Can Import Migration` (importar y quitar lotes).

**Formato del archivo** — CSV UTF-8, separado por `;` o `,`, con esta cabecera. Una fila por artículo: las filas con el mismo `codigo_legado` forman una encomienda (sus datos de cabecera se toman de la primera fila). Plantilla con ejemplos: botón «Descargar plantilla».

| Columna | Oblig. | Contenido |
|---|---|---|
| `codigo_legado` | Sí | Código en el sistema anterior; único por encomienda |
| `fecha_emision` | Sí | `AAAA-MM-DD` o `DD/MM/AAAA`, hora `HH:MM` opcional |
| `sucursal_origen` | Sí | Agencia de origen del sistema anterior (texto libre) |
| `ciudad_origen` | No | Ciudad de origen |
| `sucursal_destino` | Sí | Nombre exacto de la agencia de kargo (o la ciudad, si tiene una sola agencia activa) |
| `remitente_tipo_doc` / `remitente_num_doc` | No | DNI, RUC, CE o PASAPORTE / DNI 8 dígitos, RUC 11 |
| `remitente_nombre` | Sí | Nombre o razón social |
| `remitente_telefono` | No | |
| `destinatario_tipo_doc` / `destinatario_num_doc` | Sí | Se usan para validar a quien retira |
| `destinatario_nombre` | Sí | |
| `destinatario_telefono` | No | |
| `autorizado_tipo_doc` / `autorizado_num_doc` / `autorizado_nombre` | No | Segunda persona autorizada a retirar (los tres o ninguno) |
| `descripcion` | Sí | Artículo |
| `cantidad` | Sí | Entero > 0 |
| `peso_kg` | No | Punto o coma decimal |
| `importe` | Sí | Importe del artículo con IGV; el total es la suma de los artículos |
| `condicion_pago` | Sí | `PAGADO` o `POR PAGAR` |
| `tipo_pago` | No | Si es PAGADO: Efectivo, Tarjeta, Yape, Transferencia o Plin (vacío = Efectivo) |
| `comprobante_origen` | No | Si es PAGADO: serie-número emitido por el sistema anterior (`F…` = factura) |
| `codigo_seguridad` | No | Vacío = al entregar se valida escribiendo el documento |
| `observaciones` | No | Notas del sistema anterior |

Se rechaza la fila (y su encomienda entera) si falta un dato obligatorio, la fecha o los números no son válidos, la agencia de destino no existe en kargo o el `codigo_legado` ya se importó antes. La definición está en `frontend/src/data/migration.js`.

## Flujo completo para practicar

1. `vendedor` crea un envío en **Envíos** de Chimbote a Lima.
2. En **Nuevo Manifiesto** busca Chimbote → Lima (marca «Mostrar servicios en viaje» si ya pasó la hora), crea el manifiesto y lo **despacha**.
3. `admin` (Lima) lo recibe en **Recepción de Manifiesto**.
4. En **Depósito** lo entrega: documento del destinatario + código de seguridad; si era por pagar, cobra y emite el comprobante.
5. Revisa todo en **Torre de control**, **Informes** y **Registro de auditoría**.

## Código del frontend

- `frontend/src/data/konnect.js`: vínculo con konnect (sincronización, salidas por fecha, destinos)
- `frontend/src/data/seed.js`: datos iniciales ficticios · `frontend/src/data/store.js`: almacén en localStorage
- `frontend/src/components/Layout.jsx`: menú lateral y barra superior · `frontend/src/components/ui.jsx`: tabla paginada, modales, campos
- `frontend/src/pages/`: una página por menú (`Admin.jsx` y `Config.jsx` agrupan los submenús)
- El login usa el estilo del login de konnect (`frontend/src/pages/Login.css`)
