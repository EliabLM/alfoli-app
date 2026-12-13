# Los filtros del Libro van en la dirección

Los filtros viven en la dirección de la página, con palabras en español, porque el usuario la ve y la comparte. Un valor que la pantalla no ofrece se ignora, como si no hubiera filtro.

- **Los ministerios, rubros y miembros que se ofrecen son los que aparecen en el Libro,** también si están desactivados. Las cuentas se ofrecen todas.
- **Filtrar no cambia los saldos.** Siguen siendo los de todo el libro ([0011](0011-los-saldos-se-suman-del-libro.md)).
- **Un traslado entre cuentas pertenece a las dos.** Al filtrar por una, sale con signo: positivo si la plata llegó a ella y negativo si salió.
- **No hay filtro de fondo,** porque el Libro es el del General ([0004](0004-salidas-fuera-del-libro.md)).

- En el celular, los saldos por cuenta ocupan solo su alto, como en el Design, para que la lista quede cerca.
- Tocar el saldo de una cuenta filtra el Libro por ella, y tocarlo otra vez quita ese filtro.
- Cambiar un filtro cambia la dirección y pide al servidor la primera página de lo filtrado ([0062](0062-las-listas-largas-van-por-paginas.md)).
- **Editar y anular llevan los filtros en su dirección y vuelven con ellos,** al guardar, borrar, cancelar y cuando ya no se puede editar o anular. `entryReturnPath` los lee con el lector de cada tabla, así que no hay una dirección de regreso libre que pueda llevar fuera de Alfolí; volver atrás en el historial fallaría con la página abierta directo. El Libro del fondo agrega `fondo`, porque un traslado del reparto es del fondo General y sin él se volvería al Libro: solo se acepta un fondo apartado de la iglesia. Desde la conciliación (`volver=conciliacion`) se vuelve a ella.

Aplica a: `src/domain/ledger-filters.ts`, `src/domain/query-filters.ts`, `src/domain/entry-return.ts`, `src/app/(app)/libro` y `src/app/(app)/fondos/[id]`.
