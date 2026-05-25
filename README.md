# CDS Backend

Backend reconstruido con NestJS, PostgreSQL obligatorio, Prisma Migrate, cookies `httpOnly`, refresh tokens rotativos, CSRF firmado, auditoria y almacenamiento privado de identificaciones.

## Requisitos

- Node.js 22+
- PostgreSQL 14+
- Variables de entorno basadas en `.env.example`

## Configuracion

```bash
cp .env.example .env
```

Configura como minimo:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/cds?schema=public"
FRONTEND_ORIGINS="http://localhost:5173"
JWT_ACCESS_SECRET="usa-un-secreto-real-de-32-caracteres-o-mas"
JWT_REFRESH_SECRET="usa-otro-secreto-real-de-32-caracteres-o-mas"
QR_SECRET="usa-otro-secreto-real-de-32-caracteres-o-mas"
```

No existe fallback a SQLite. Si falta `DATABASE_URL` o secretos reales, la app no arranca.

## Desarrollo

```bash
npm install
npm run prisma:generate
npm run prisma:migrate
npm run start:dev
```

Crear o actualizar admin inicial:

```bash
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="password-seguro-de-12-o-mas"
npm run seed:admin
```

## Entorno Docker de prueba

Este entorno reconstruye PostgreSQL de pruebas, construye el backend, aplica migraciones, crea un admin inicial y deja Swagger activo.

```bash
npm run docker:test
```

Queda disponible en:

- API: `http://localhost:8000`
- Swagger: `http://localhost:8000/docs`
- Health: `http://localhost:8000/health`
- PostgreSQL: `localhost:5433`

Credenciales del admin de prueba:

```text
admin@test.local
AdminTestPassword123!
```

Comandos utiles:

```bash
npm run docker:test -- -NoReset  # reinicia sin borrar volumenes
npm run docker:test -- -Logs     # sigue logs del backend
npm run docker:test:down         # apaga y elimina volumenes de prueba
```

El compose de pruebas usa `NODE_ENV=development`, por eso Swagger queda expuesto. No uses esas credenciales ni secretos en produccion.

## Produccion

```bash
npm ci
npm run prisma:generate
npm run build
npm run prisma:deploy
npm run start
```

## Endpoints principales

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET /auth/status`
- `GET /profile`
- `GET /admin/users/pending`
- `GET /admin/users/search`
- `POST /admin/users/:id/authorize`
- `POST /admin/users/:id/reject`
- `POST /admin/users/:id/unauthorize`
- `POST /admin/users/:id/reauthorize`
- `GET /admin/users/:id/identification-file`
- `GET /admin/stats`
- `GET /qr/current`
- `POST /qr/scan`
- `GET /admin/access-logs`
- `GET /admin/users-inside`
- `POST /admin/users/:id/manual-exit`
- `GET /public/qr/current`
- `WS /public/ws/kiosk` WebSocket nativo; emite `SCAN_SUCCESS` o `SCAN_FAILURE`
- `GET /health`

Los metodos mutantes autenticados con cookies requieren header `X-CSRF-Token` igual al valor de la cookie `cds_csrf`.

## Verificacion

```bash
npm run build
npm test
npm audit --audit-level=high
```
