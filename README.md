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

## Estructura

- `src/data/seed.js`: datos iniciales ficticios · `src/data/store.js`: almacén en localStorage
- `src/components/Layout.jsx`: menú lateral y barra superior · `src/components/ui.jsx`: tabla paginada, modales, campos
- `src/pages/`: una página por menú (`Admin.jsx` y `Config.jsx` agrupan los submenús)
- El login usa el estilo del login de konnect (`src/pages/Login.css`)
