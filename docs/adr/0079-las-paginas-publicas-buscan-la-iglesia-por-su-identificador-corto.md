# Las páginas públicas buscan la iglesia por su identificador corto

Los términos, el aviso de Alfolí y la política de cada iglesia se leen sin sesión, y el tesorero descarga la leyenda del sobre con la dirección de esa política (spec [#371](https://github.com/EliabLM/alfoli-app/issues/371), historias 34 a 36). Una página sin sesión no tiene iglesia en el contexto RLS ([0033](0033-cada-iglesia-ve-solo-lo-suyo.md)): hay que leer una sola iglesia sin abrir la puerta a listarlas.

## El identificador corto

- **Diez caracteres al azar** de un alfabeto de 32 sin ambiguos (`0123456789abcdefghjkmnpqrstvwxyz`, sin `i`, `l`, `o`, `u`): 50 bits, no derivados del id ni del nombre, así que no cambian si la iglesia se renombra y no se adivinan ni se recorren. Es la columna `churches.public_id` (`publicId`), única, con una restricción de formato.
- **Lo da la base**, como valor por defecto de la columna (`generate_church_public_id()`, de los 122 bits de `gen_random_uuid()`). La migración llena así las iglesias que ya existían, y la versión anterior de la app, que inserta iglesias sin nombrar la columna, también las crea con identificador. Es una migración solo aditiva ([0075](0075-lo-nuevo-llega-apagado-por-iglesia.md)).
- Una colisión (una en 2^50 por par) rompería el índice único y fallaría el alta de esa iglesia, que se repite; no se maneja aparte.

## Cómo respeta RLS

- Una política más, solo de lectura, sobre `churches`: `public_policy_by_public_id` deja leer una fila cuando está `ACTIVE` y su `public_id` es igual a `app.public_id`, que la transacción fija con `set_config(..., true)`. La política `church_isolation` no se toca.
- **Por igualdad, nunca por patrón.** Sin identificador, con uno desconocido, con un trozo de uno, con `%` o con una iglesia que no está `ACTIVE`, no coincide ninguna fila: no hay lista ni recorrido. Un identificador inexistente y una iglesia en revisión o retirada dan lo mismo, el 404 de siempre.
- `findPublicChurch` (`src/server/public-pages.ts`) valida el formato antes de tocar la base y pide solo lo que la política necesita: nombre, NIT, ciudad, dirección, teléfono, correo, representante y contacto. El rol de la app podría pedir más columnas de esa fila; la política limita la fila, el código limita las columnas.
- **Sin límite de intentos por IP** en estas páginas: 50 bits no se recorren a mano. Si algún día hace falta, va en el proxy.

## Las páginas

- Tres, en el grupo `src/app/(public)/`, con un `layout.tsx` propio: sin menú, sin sesión y sin aviso de privacidad. `app-structure.test.ts` obliga a que ninguna lea la sesión ni el menú, a que sean dinámicas (`force-dynamic`: el flag y la iglesia se leen en cada petición) y a que pidan `requirePublicFlagOn`.
- `/terminos` y `/aviso-de-privacidad` (el aviso de Alfolí y su política completa) y `/p/<identificador>` (la política de la iglesia). Todas detrás del flag público `public-legal-pages`: apagado, dan 404 también con una iglesia que existe.
- **Qué se indexa.** Los términos y el aviso de Alfolí sí: son del producto y no identifican a nadie. La política de cada iglesia no (`noindex, nofollow`): nombra a la iglesia y a su representante, y la dirección se reparte en el sobre, no en un buscador.
- Los textos de [0077](0077-iglesia-responsable-alfoli-encargado-aceptacion-en-pantalla.md) llenan el hueco del enlace con estas direcciones solo si el flag público está encendido; si no, queda el hueco, porque la dirección daría 404. La base de las direcciones es `BETTER_AUTH_URL`.
- Las dos políticas completas (`church-policy.ts`, `alfoli-policy.ts`) vienen del spec; de «Vigente desde» se quitó la fecha de aceptación, que la página pública no puede leer sin RLS, y queda «diciembre de 2026», la de la versión.

## La leyenda del sobre

- Solo la descarga el tesorero (`asTreasurer`), con la iglesia `ACTIVE` y el flag `envelope-legend`. Imprimir pasa por el mismo servicio, así que también queda: `church.legendDownloaded` en la bitácora (`legend` y `legendFormat`) y `churches.legend_downloaded_at`, que se escribe la primera vez y que el ticket de primeros pasos (#378) lee para marcar el paso.
- El pastor no la ve: la historia 36 es del tesorero y el diseño no le da la pantalla al pastor. Su ruta (`/leyenda`) da 404 y la descarga, 403.
- La línea de consultas usa solo el contacto para consultas; no cae al correo de la iglesia como los textos de 0077, porque el diseño pide avisar cuando falta. Faltar no bloquea: queda `[por completar: contacto para consultas]`.

## Considered Options

- **Una función `SECURITY DEFINER` que devuelva la fila:** con RLS forzado, la función del dueño también está sujeta a la política y habría que apagarla; una política de lectura por igualdad es más corta y se prueba igual.
- **Una tabla aparte con identificador e iglesia, legible por todos:** el rol de la app podría listarla. La política no deja listar nada.
- **El nombre de la iglesia en la dirección:** se adivina y cambia al renombrar.
- **Derivarlo del id:** quien conozca un id lo calcula.
- **Indexar la política de cada iglesia:** no hay razón y sí un costo para la iglesia.
- **Elegida:** identificador al azar por defecto de la base, una política de lectura por igualdad, tres páginas dinámicas detrás de un flag público y la leyenda como lectura que se registra.

Aplica a: `prisma/migrations`, `src/domain/public-pages.ts`, `src/domain/public-documents.ts`, `src/domain/envelope-legend.ts`, `src/domain/legal-text-sources`, `src/server/public-pages.ts`, `src/server/envelope-legend.ts`, `src/app/(public)` y `src/app/(app)/leyenda`.
