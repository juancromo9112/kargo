# kargo · réplica de práctica del sistema de encomiendas

Réplica del sistema **kargo** (encomiendas de konnect) para capacitación: mismos menús, pantallas y flujo de trabajo, con datos ficticios. No se conecta al sistema real.

Puede funcionar de dos formas:
- **Solo frontend:** los datos se guardan en el `localStorage` de cada navegador.
- **Con backend:** los datos son compartidos y viven en la API de `backend/` (Express + SQLite, respaldo en Vercel Blob), como konnect.

## Estructura

```
kargo/
├── frontend/   App React + Vite (todas las pantallas) · se despliega en Vercel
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

## Despliegue

- **Frontend (Vercel):** proyecto con Root Directory `frontend` (usa `frontend/vercel.json`). Variable `VITE_API_URL` con la URL de la API en Render; sin ella, el frontend guarda los datos en el navegador.
- **Backend (Render):** New → Blueprint con este repositorio (`render.yaml`). Detalle de variables en [backend/README.md](backend/README.md).

Con backend, la pantalla de ingreso no muestra los usuarios de práctica. Cambia la contraseña de `admin` con `KARGO_ADMIN_PASSWORD` antes del primer arranque.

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
| Gastos e ingresos | `/expense-income` | Registra y anula gastos/ingresos de caja |
| Torre de control | `/control-tower` | Vista global de envíos y manifiestos |
| Administrar | `/users`, `/manage/*` | Usuarios, agencias y destinos (la Configuración del Sistema está en Configuración › Configuración de Cuenta) |
| Informes | `/reports` | Envíos, entregas, manifiestos, gastos e ingresos y caja; exporta CSV |
| Configuración | `/rate-configurations`, `/manage/*` | Un solo ítem en el menú izquierdo; sus subsecciones (Configuración de Cuenta con el formulario completo de la empresa, tarifas por kg y precio libre, ventanillas/POS, tipos de pago por rol, términos y condiciones, tipo de servicio, lista de gastos/ingresos, roles y privilegios, registro de auditoría, sincronización de reporte contable y series y correlativos) van en una barra lateral derecha, como en konnect |
| Control de Facturación Electrónica | `/electronic-invoicing-control` | Cola de documentos con error y reintento (simulado) |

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
