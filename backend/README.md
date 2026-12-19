# kargo · backend

API de kargo con el mismo enfoque que konnect: **Express + SQLite**, con respaldo en **Vercel Blob** cuando corre en Render.

Guarda todo el estado de kargo (envíos, manifiestos, usuarios, roles, configuración…) en un solo documento, para que todos los usuarios vean los mismos datos. El frontend lo descarga al iniciar sesión y envía cada cambio.

## Uso local

```
cd backend
npm install
npm run dev          # API en http://localhost:3003
```

En otra terminal, el frontend conectado a esta API (puerto 3004):

```
cd frontend
npm run dev:api
```

`npm run dev` del frontend (puerto 3002) sigue funcionando sin backend, con los datos en el navegador.

La primera vez, la base se crea con los datos de ejemplo de `server/seed.js` (copia de `frontend/src/data/seed.js`; actualízala con `npm run sync-seed`).

## Endpoints

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/api/health` | Estado del servicio y tipo de almacenamiento |
| POST | `/api/auth/login` | `{ username, password }` → `{ token, user }` |
| GET | `/api/state` | Estado completo (sin contraseñas). Requiere `Authorization: Bearer <token>` |
| PUT | `/api/state` | `{ baseVersion, state }`. Si otro usuario guardó antes responde **409** con el estado actual |

Las contraseñas se guardan solo como hash (scrypt) y nunca se devuelven. Las sesiones duran 12 horas.

## Variables de entorno

| Variable | Para qué |
|---|---|
| `PORT` | Puerto (Render lo define; local 3003) |
| `KARGO_SECRET` | Firma de los tokens de sesión. Sin ella, las sesiones se cierran al reiniciar |
| `BLOB_READ_WRITE_TOKEN` | Token de Vercel Blob: los datos se respaldan ahí y sobreviven a reinicios y despliegues |
| `KARGO_SQLITE_PATH` | Ruta de la base SQLite (por defecto `backend/data/kargo.db`; en un disco persistente, p. ej. `/data/kargo.db`) |
| `KARGO_ADMIN_PASSWORD` | Contraseña del usuario `admin` al crear la base por primera vez |
| `KARGO_CORS_ORIGINS` | Dominios permitidos separados por coma (vacío = cualquiera) |

## Despliegue en Render

1. En Render: **New → Blueprint** y elige el repositorio `kargo` (usa `render.yaml`).
2. Completa las variables que pide: `BLOB_READ_WRITE_TOKEN`, `KARGO_ADMIN_PASSWORD` y, opcional, `KARGO_CORS_ORIGINS` con el dominio de Vercel.
3. Cuando esté arriba, en Vercel agrega la variable `VITE_API_URL` con la URL de Render (p. ej. `https://kargo-api.onrender.com`) y vuelve a desplegar el frontend.

En el plan gratis, Render duerme el servicio tras 15 minutos sin uso: el primer ingreso puede tardar alrededor de un minuto.
