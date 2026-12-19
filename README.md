# kargo · réplica de práctica del sistema de encomiendas

Réplica del sistema **kargo** (encomiendas de konnect) para capacitación: mismos menús, pantallas y flujo de trabajo, con datos ficticios. No se conecta al sistema real.

Puede funcionar de dos formas:
- **Solo frontend:** los datos se guardan en el `localStorage` de cada navegador.
- **Con backend:** los datos son compartidos y viven en la API de `backend/` (Express + SQLite, respaldo en Vercel Blob), como konnect.

## Estructura

```
kargo/
├── frontend/   App React + Vite (todas las pantallas) · se despliega en Vercel
│   └── vercel.json   Configuración de Vercel
├── backend/    API Express + SQLite (login y datos compartidos) · se despliega en Render
└── render.yaml Blueprint de Render para la API
```

## Uso

```powershell
cd frontend
npm install
npm run dev
```

Abre http://localhost:3002 e ingresa con un usuario de práctica. Para probar con el backend, mira [backend/README.md](backend/README.md) (`npm run dev:api`, puerto 3004).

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

Se configura en **Configuración › Account Configuration › konnect integration** (activar, URL de la API y «Sync now»). Por defecto apunta a `https://konnect-u7gv.onrender.com` (o a `VITE_KONNECT_URL`, ver [Despliegue](#despliegue)); en local, el backend de konnect corre en `http://localhost:3001`. kargo se resincroniza solo al entrar si pasaron más de 15 minutos. Con el vínculo desactivado se usan los servicios de práctica.

## Despliegue

El frontend se publica en **Vercel** y la API (`backend/`) en **Render**. Primero Render, porque Vercel necesita su URL.

**Variables del frontend** (se leen al compilar; si cambian, hay que volver a desplegar):

| Variable | Valor | Para qué |
|---|---|---|
| `VITE_API_URL` | URL de la API en Render, p. ej. `https://kargo-api.onrender.com` | Datos compartidos y login con el backend. Sin ella, cada navegador guarda sus propios datos de práctica. |
| `VITE_KONNECT_URL` | `https://konnect-u7gv.onrender.com` | API de konnect, sin «/» final. Si no se define, se usa esa misma URL. |

konnect responde con CORS abierto (`Access-Control-Allow-Origin: *`), así que kargo puede llamarlo desde cualquier dominio. Para desarrollo, copia `frontend/.env.example` como `frontend/.env.local`.

### 1. Render (API)

1. **New › Blueprint** y elige este repositorio: `render.yaml` crea el servicio web **kargo-api** (`rootDir: backend`, `npm install`, `npm start`, chequeo en `/api/health`).
2. Completa las variables que pide: `BLOB_READ_WRITE_TOKEN` (Vercel Blob, para que los datos sobrevivan a reinicios), `KARGO_ADMIN_PASSWORD` (contraseña inicial de `admin`) y, cuando tengas el dominio de Vercel, `KARGO_CORS_ORIGINS`. `KARGO_SECRET` lo genera Render.
3. Copia la URL del servicio (p. ej. `https://kargo-api.onrender.com`). Detalle en [backend/README.md](backend/README.md).

### 2. Vercel (frontend)

1. **Add New › Project** e importa este repositorio.
2. **Root Directory:** `frontend`. El resto (Vite, `npm ci`, `npm run build`, salida `dist`) lo toma de `frontend/vercel.json`.
3. **Environment Variables:** `VITE_API_URL` con la URL de Render y `VITE_KONNECT_URL`.
4. **Deploy.** `vercel.json` también redirige todas las rutas a `index.html`, para que `/migration` o `/receipt-manifest` carguen al recargar la página.
5. Vuelve a Render y pon el dominio de Vercel en `KARGO_CORS_ORIGINS`.

Con backend, la pantalla de ingreso no muestra los usuarios de práctica. En el plan gratis, Render duerme la API tras 15 minutos sin uso: el primer ingreso puede tardar alrededor de un minuto. El frontend requiere Node 18 o superior (`engines` en `frontend/package.json`).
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

Para un operador que se pasa a kargo con encomiendas aún sin entregar en su sistema anterior. En **Migración › Importar** se suelta o elige un CSV, se revisa la vista previa fila por fila (las filas con error no se importan y se pueden descargar) y se confirma. Las encomiendas quedan en la agencia de destino y se entregan como en Depósito: las **pagadas**, con clic en su código («Detalles del artículo»), con el código de seguridad o, si no tienen o se marca «Omitir Código de Seguridad», escribiendo el documento del destinatario o de la persona autorizada; las **por pagar**, desde «POR PAGAR», validando la identidad, cobrando y emitiendo boleta o factura con las series de kargo.

Privilegios (Roles › grupo Migración): `Show Migration Tab` (ver y entregar) y `Can Import Migration` (importar).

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
