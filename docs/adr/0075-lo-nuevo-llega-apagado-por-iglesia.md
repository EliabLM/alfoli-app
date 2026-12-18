# Lo nuevo llega apagado por iglesia

Con iglesias reales, un cambio roto que sale directo al fusionar llega a todas a la vez. Por eso lo nuevo llega a producción **apagado**, se enciende primero en la iglesia de prueba y, cuando Eliab lo prueba, para todas. Después se quita el flag del código. Se maneja con un comando, sin panel (spec [#371](https://github.com/EliabLM/alfoli-app/issues/371)). El mecanismo mismo es lo único que sale sin flag.

## Cómo funciona

- **Un solo registro** declara cada flag: `FLAGS` en `src/domain/flag-registry.ts`, con su clave (en inglés, minúsculas y guiones), su descripción en español y su alcance. `church` es un flag de una pantalla o acción de la iglesia; `public` es el de una página sin sesión, como el registro, que no tiene iglesia y solo tiene valor general. Un flag que no está en el registro no compila donde se usa y el comando lo rechaza.
- **Dos niveles en la base:** el valor general (`feature_flags`, sin iglesia) y el de cada iglesia (`church_feature_flags`, con `churchId` y RLS forzado). El de la iglesia manda sobre el general; sin ninguno, el flag está apagado. No se guarda nada al crear una iglesia: la que nace después de encender en general lo hereda porque lee el valor general.
- **Quién escribe:** solo el rol dueño de las tablas. El rol de la app lee el valor general y no puede cambiarlo, y no ve nada de `system_audit_logs`. Por eso el comando usa `DATABASE_URL`, no `DATABASE_URL_APP` ([0033](0033-cada-iglesia-ve-solo-lo-suyo.md)).
- **Migración solo aditiva:** las tres tablas son nuevas y no se toca ninguna existente, así que la versión anterior de la app sigue atendiendo con la base ya migrada.
- **El dominio decide con una función pura** (`resolveFlag`, en `src/domain/flags.ts`); el servicio (`src/server/flags.ts`) la usa para rechazar la acción de un flag apagado, y la UI, para esconder el menú y la pantalla.

## Quién cambió qué

El comando exige `--por <quién>`: el operador que lo corre (por ejemplo `eliab` o `ops`). Queda escrito tal como lo dio, sin comprobarlo: nadie entra a la app como operador, y el sistema de usuarios es el de las iglesias.

- **Todo cambio** va a la **bitácora del sistema** (`system_audit_logs`, `SystemAuditLog`), que no tiene `churchId`. Sirve a lo que ninguna iglesia puede guardar: un cambio general, y el borrado de una iglesia que pide el spec ([#371](https://github.com/EliabLM/alfoli-app/issues/371)); ese ticket la reúsa con `writeSystemAuditLog` (`src/server/audit.ts`), con su propia `action` y `entity`. Solo el dueño la escribe y la lee.
- **Un cambio por iglesia** va además a la bitácora de esa iglesia, donde la iglesia lo lee en español ([0026](0026-la-bitacora-guarda-codigos-y-se-lee-en-espanol.md)): «Sistema encendió una función», con la descripción del flag, si quedó encendida y el operador. Como `audit_logs.user_id` exige un usuario, lo hace el usuario `system` («Sistema»), sin clave ni sesión, que el servicio crea la primera vez. El operador va en el registro (`after.operator`), no como usuario. Esto es lo único de una persona fuera de la app que queda en la bitácora de la iglesia ([0035](0035-la-bitacora-guarda-ids-y-no-nombres.md)).
- **Un cambio que no cambia nada** no deja registro, como en los catálogos ([0034](0034-cada-cambio-se-guarda-con-su-bitacora.md)).
- **La iglesia que se borre** (#380) debe borrar antes sus `church_feature_flags`: la llave foránea es `RESTRICT`, como la de toda tabla de iglesia.

## Crear un flag

1. Declararlo en `src/domain/flag-registry.ts`:

   ```ts
   export const FLAGS = {
     'church-registration': { description: 'Registro público de iglesias', scope: 'public' },
     'excel-export': { description: 'Exportar a Excel', scope: 'church' },
   } as const satisfies FlagRegistry;
   ```

2. **Rechazar la acción en el servicio**, dentro de la misma transacción y antes de mirar los datos (`FlagOffError` es un `NotAllowedError`, así que la server action devuelve su mensaje como cualquier rechazo):

   ```ts
   export function exportLedger(db: Db, userId: string) {
     return inChurchOf(db, userId, async ({ tx, churchId }) => {
       await flags.require(tx, churchId, 'excel-export');
       return buildWorkbook(tx);
     });
   }
   ```

   En una escritura, igual dentro de `asTreasurer(db, userId, async ({ tx, churchId, log }) => { await flags.require(tx, churchId, '…'); … })`. Para un flag `public`, que no tiene iglesia: `await flags.requirePublic(db, 'church-registration')`.

3. **Esconder la UI:**
   - Una sección del menú lleva `flag` y `navigationFor` la quita mientras esté apagada: `{ href: '/exportar', label: 'Exportar', icon: 'ledger', flag: 'excel-export' }` en `src/app/(app)/navigation.ts`.
   - Una página entera, al principio del componente: `await requireFlagOn('excel-export')` (404 si está apagado). Una página pública: `await requirePublicFlagOn('church-registration')`.
   - Un botón o un bloque dentro de una página: `const enabled = await getEnabledFlags();` y `{enabled.has('excel-export') && <Exportar />}`.

   Los tres vienen de `src/server/page-flags.ts` y de `navigation.ts`. Esconder no basta: la acción siempre se rechaza también en el servicio, porque la URL y la server action se pueden llamar sin pasar por el menú.

## Encender y apagar

Con el comando `scripts/flags.ts` (cómo correrlo en producción: [`docs/deployment/coolify.md`](../deployment/coolify.md)):

```
flags list [--iglesia <id>]
flags on <clave> --por <quién> [--iglesia <id>]
flags off <clave> --por <quién> [--iglesia <id>]
```

Sin `--iglesia` el cambio es general. El orden normal: `on` en la iglesia de prueba, probar, `on` en general. Apagar solo en una iglesia (`off --iglesia`) deja un valor propio que gana sobre el general; no hay comando para quitarlo y volver a heredar. Un flag `public` solo acepta el valor general.

## Quitar un flag

Cuando ya está encendido para todas y probado, quitarlo es un PR sin migración: borrar la clave de `FLAGS`, y `tsc` marca cada `flags.require`, cada `flag:` del menú, `requireFlagOn` y `enabled.has` que quedó. Se borran y el código queda sin la condición. Los valores que quedaron en las tablas no se leen más y se dejan.

## Probar sin flags de verdad

El registro de producción no lleva flags falsos. Las pruebas arman el suyo con `createFlags(registro)`, que devuelve lo mismo que `flags` pero con las claves del registro que se le dé, y los tipos de esas claves salen de él:

```ts
const flags = createFlags({ 'new-screen': { description: 'Pantalla nueva', scope: 'church' } } as const);
await flags.set(owner, { key: 'new-screen', enabled: true, churchId, operator: 'ops' });
await expect(inChurchOf(db, userId, ({ tx, churchId }) => flags.require(tx, churchId, 'new-screen'))).resolves.toBeUndefined();
```

`owner` es `createDb(process.env.DATABASE_URL!)`: cambiar un flag necesita el rol dueño. `src/server/flags.int.test.ts` es el ejemplo completo, con dos iglesias, el RLS y una iglesia creada después. Un flag apagado se prueba con la acción rechazada en el servicio y, en la UI, con `filterNavigation` y `visibleByFlag`.

## Considered Options

- **Flags solo por variable de entorno:** obliga a redesplegar para cada cambio y no distingue iglesias.
- **Un panel para encender y apagar:** fuera del alcance del spec; un comando alcanza para Eliab y Ops.
- **Solo un valor general, sin nivel por iglesia:** no permite probar en la iglesia de prueba antes que en las reales.
- **Guardar el valor de cada iglesia al crearla:** habría que recorrer las iglesias al encender en general; leer el general cuando la iglesia no tiene valor propio no necesita nada.
- **Usuario de la bitácora nulo para los cambios por iglesia:** cambiaría una columna que la versión anterior de la app lee; un usuario `system` no cambia nada existente.
- **Elegida:** registro en el código, dos niveles en la base, bitácora del sistema y comando de consola.

Aplica a: `src/domain/flags.ts`, `src/domain/flag-registry.ts`, `src/server/flags.ts`, `src/server/page-flags.ts`, `src/server/audit.ts`, `src/app/(app)/navigation.ts`, `prisma/migrations`, `scripts/flags.ts` y `docs/deployment`.
