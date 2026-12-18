# alfoli-app

Contabilidad simple para iglesias. Antes de trabajar, lee [`AGENTS.md`](AGENTS.md) y [`GLOSSARY.md`](GLOSSARY.md).

## Estructura

```
src/
├── domain/      # reglas puras: sin Next, sin Prisma, sin BD (pruebas unitarias)
├── server/      # servicio: Prisma, RLS por iglesia, Better Auth (pruebas de integración)
├── app/         # páginas de Next: solo hablan con src/server
└── lib/         # ayudas compartidas por servidor y navegador (marca, iniciales, estado del menú, cliente de Better Auth)
prisma/          # esquema y migraciones (RLS escrito a mano en cada migración)
scripts/         # alta de iglesias, SQL de aprovisionamiento y la regla de lint que prohíbe comentarios
e2e/             # Playwright, en laptop y celular
```

## Base de datos

Cada entorno tiene dos roles (ver `scripts/db/provision-roles.sql`):

- `DATABASE_URL`: dueño de las tablas; aplica las migraciones.
- `DATABASE_URL_APP`: rol con el que se conecta la app. No es dueño, así que el RLS forzado siempre lo filtra.

Toda tabla de una iglesia lleva `church_id` y `FORCE ROW LEVEL SECURITY` en su migración. Cada transacción fija `app.church_id` (ver `src/server/tenancy.ts`); sin él no se ve ninguna fila. Una prueba de integración falla si una tabla nueva no cumple.

La bitácora (`audit_logs`) es solo de agregar: su migración le quita al rol de la app `UPDATE`, `DELETE` y `TRUNCATE`. Las escrituras pasan por el servicio de tesorería (`src/server/treasury.ts`), que resuelve la iglesia desde la membresía del usuario, comprueba que sea tesorero y escribe la bitácora en la misma transacción que el cambio.

## Comandos

Copia `.env.example` a `.env` y pon tus valores; los comandos de Prisma y los scripts leen el entorno, así que cárgalo antes (`set -a; . ./.env; set +a`).

| Comando | Qué hace |
| --- | --- |
| `pnpm dev` | App en desarrollo |
| `pnpm lint` | ESLint, tipos y la comprobación de que la regla sin comentarios sigue activa |
| `pnpm lint:prune` | Baja la base de comentarios (`eslint-suppressions.json`) después de borrar alguno |
| `pnpm lint:baseline origin/main` | Falla si el total de esa base sube frente a un commit; el CI lo corre contra `main` |
| `pnpm test` | Pruebas unitarias y de componentes (Vitest; las `*.test.tsx` corren en jsdom) |
| `pnpm db:migrate` | Aplica las migraciones |
| `pnpm test:integration` | Migraciones y pruebas contra PostgreSQL 17 real (vacía la base) |
| `pnpm build && pnpm test:e2e` | E2E con Playwright (vacía la base) |
| `docker build --build-arg NODE_VERSION="$(cat .nvmrc)" .` | Imagen de producción (la construye CI; ver [`docs/deployment/coolify.md`](docs/deployment/coolify.md)) |
| `pnpm church:create --iglesia "<nombre>" --nombre "<tesorero>" --correo <correo>` | Da de alta una iglesia activa y su tesorero; pide la clave sin mostrarla. Acepta los datos de la iglesia con `--ciudad --direccion --telefono --correo-iglesia --representante` (juntos), `--nit` y `--contacto` |
