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
| `pnpm verify up` / `pnpm verify down` | Levanta la app del worktree en el puerto 3201 con la iglesia de prueba, o la apaga por PID (ver «Verificar un cambio» abajo) |
| `pnpm verify capture` / `compare` / `query` | Saca capturas con un guion, las saca de antes y después, o corre una consulta de solo lectura (ver «Verificar un cambio» abajo) |
| `pnpm test` | Pruebas unitarias y de componentes (Vitest; las `*.test.tsx` corren en jsdom) |
| `pnpm db:migrate` | Aplica las migraciones |
| `pnpm test:integration` | Migraciones y pruebas contra PostgreSQL 17 real (vacía la base) |
| `pnpm build && pnpm test:e2e` | E2E con Playwright (vacía la base) |
| `docker build --build-arg NODE_VERSION="$(cat .nvmrc)" .` | Imagen de producción (la construye CI; ver [`docs/deployment/coolify.md`](docs/deployment/coolify.md)) |
| `pnpm user:reset-password --correo <correo> --por <quién>` | Genera el enlace para restablecer la clave, para entregarlo a mano cuando el correo no llega (ver [`docs/deployment/coolify.md`](docs/deployment/coolify.md), sección 4.4) |
| `pnpm church:create --iglesia "<nombre>" --nombre "<tesorero>" --correo <correo>` | Da de alta una iglesia activa y su tesorero; pide la clave sin mostrarla. Acepta los datos de la iglesia con `--ciudad --direccion --telefono --correo-iglesia --representante` (juntos), `--nit` y `--contacto` |

## Verificar un cambio

Antes de abrir un PR, levanta tu cambio y recórrelo (ADR [0086](docs/adr/0086-la-app-se-verifica-en-su-worktree-con-un-solo-comando.md)). Lo que se ve no lo dicen las pruebas.

```bash
set -a; . ./.env; set +a
flock /tmp/alfoli-pesado.lock pnpm verify up --flags table-download,excel-export --por <tu-nombre>
pnpm verify down
```

- **Qué hace `up`:** aplica las migraciones, siembra la iglesia de prueba con su tesorero y su pastor, enciende los flags de `--flags` en esa iglesia (`--por` queda en la bitácora) y espera a que `/api/health` responda. Imprime la dirección (`http://127.0.0.1:3201`), el PID y los correos y claves de prueba.
- **Los correos** no salen: cada uno queda en `.verify/server.log` y en `.verify/mail.log` como una línea `mail_outbox`, con el enlace (ADR [0090](docs/adr/0090-el-restablecimiento-es-un-servicio-propio-y-el-correo-sale-despues-de-responder.md)).
- **La base:** `DATABASE_URL` y `DATABASE_URL_APP` del entorno o del `.env` del worktree; en el VPS, tu base temporal. Se niega si el host no es de esta máquina o si el nombre de la base trae `prod` o `live`.
- **Puerto 3201:** si otro proceso lo tiene, `up` dice cuál y de qué worktree, y no lo apaga. `--puerto <n>` cambia el puerto.
- **Apagar:** `pnpm verify down` manda la señal al grupo del PID guardado en `.verify/server.json` (fuera de git) y no termina mientras quede un proceso vivo. Nunca uses `pkill` ni `killall`.
- **`next start` o `next dev`:** si el worktree tiene un build (`.next/BUILD_ID`) usa `next start`, que es lo liviano; si no, `next dev`, que compila cada ruta la primera vez que se pide. Los dos van con `nice -n 15`. En el VPS, que tiene 2 núcleos y sirve producción, corre `up` con `flock /tmp/alfoli-pesado.lock` como arriba, y haz el build, si lo quieres, con el mismo `flock` y `nice -n 15`.
- **Entrar y capturar con Playwright:** escribe tu recorrido fuera del repo y llama al ayudante.

```ts
import { captureBoth, openSession } from '/ruta/del/worktree/scripts/verify/browser';

const { page, close } = await openSession('treasurer');
await page.goto('http://127.0.0.1:3201/libro');
await captureBoth(page, '/tmp/evidencia/despues', 'libro');
await close();
```

  `openSession('pastor')` entra como el pastor de la iglesia de prueba; `signInAs(page, role)` entra en una página que ya tienes; `captureBoth` saca la página completa a 1366 y a 390 px. Guarda el guion como `.mts` (fuera del worktree no hay `package.json` con `"type": "module"`, y sin eso no admite `await` en la raíz) y córrelo con `pnpm exec tsx --tsconfig tsconfig.json <tu-guion>.mts` desde el worktree.
- **Capturas con nombre y carpeta:** dentro del guion, `captureBoth(page, evidenceDirectory(), 'libro')` deja `libro-laptop-1366.png` y `libro-celular-390.png`; `verifyUrl()` da la dirección del servidor. El guion no sabe de puertos ni de carpetas.

```ts
import { captureBoth, evidenceDirectory, openSession, verifyUrl } from '/ruta/del/worktree/scripts/verify/browser';

const { page, close } = await openSession('treasurer');
try {
  await page.goto(`${verifyUrl()}/libro`);
  await captureBoth(page, evidenceDirectory(), 'libro');
} finally {
  await close();
}
```

- **Correr el guion:** con el servidor arriba (`up`), `pnpm verify capture <guion>` deja las capturas en `.verify/evidencia` (ignorada por git) o en `--salida <carpeta>`.
- **Antes y después:** `flock /tmp/alfoli-pesado.lock pnpm verify compare <commit-base> <guion> --salida <carpeta> --flags … --por <tu-nombre>` crea un worktree temporal del commit base en `/tmp`, levanta su servidor y saca las capturas en `<carpeta>/antes`, lo apaga por PID y borra el worktree, y luego hace lo mismo con este worktree en `<carpeta>/despues`. Nunca hay dos servidores a la vez; si el guion falla no queda nada vivo. El commit base se levanta con `next dev` (no hace build) y el comando lo avisa; no lleva su propio `flock`, envuélvelo tú una sola vez. Lee ADR [0087](docs/adr/0087-las-capturas-y-la-consulta-salen-del-mismo-comando.md).
- **Consultar la base:** `pnpm verify query "SELECT concept, amount FROM entries ORDER BY date" --salida <carpeta>/consulta.txt` corre la consulta con el rol de la app dentro de una transacción de solo lectura, sobre la iglesia de prueba (o `--iglesia <id>`), la imprime como texto y, con `--salida`, la guarda junto a la consulta. Solo acepta una sentencia, se niega a escribir y usa la misma base local que `up`; no imprime credenciales.
- **Su prueba** (`scripts/verify/verify.int.test.ts`) arranca el comando, espera la respuesta, lo apaga y comprueba que no queda ningún proceso vivo. Corre en el CI con las de integración; en el VPS córrela una sola vez.

### Evidencia en el PR

El check `evidencia-pr` (ADR [0088](docs/adr/0088-la-evidencia-del-pr-se-revisa-con-una-funcion-pura.md)) revisa el cuerpo del PR según el tipo del título. `feat`, `fix`, `hotfix`, `refactor` y `perf` piden las secciones «Cómo se probó», «Evidencia» (una imagen o `Sin cambio visible: <motivo>`) y «RED → GREEN»; `chore`, `docs`, `ci`, `test` y `build`, solo «Cómo se probó». Si falla, el resumen del job dice qué falta: edita el cuerpo y se vuelve a correr, sin commit. Para probar un cuerpo antes de abrir el PR: `PR_TITLE="feat: x" PR_BODY="$(cat cuerpo.md)" PR_AUTHOR=yo node scripts/ci/check-pr-evidence.ts`.

El mismo check falla si una línea de un commit del PR, asunto o cuerpo, pasa de 72 caracteres. Quedan fuera las líneas `Co-Authored-By:`, un enlace solo en su línea, los merges y Dependabot; una tilde o un emoji cuentan como uno. El error dice el commit y la línea: corrige con `git commit --amend` o `git rebase -i origin/main` y sube con `git push --force-with-lease`. Para probarlo antes de subir: `BASE_SHA=$(git rev-parse origin/main) HEAD_SHA=$(git rev-parse HEAD) node scripts/ci/check-commit-lines.ts`.
