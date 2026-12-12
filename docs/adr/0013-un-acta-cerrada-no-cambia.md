# Un acta cerrada no cambia

El acta de una conciliación cerrada se arma cada vez que se abre ([0011](0011-los-saldos-se-suman-del-libro.md)) y siempre tiene que decir lo mismo, aunque después cambien las cuentas, las personas o las reglas de la app. Por eso no mira cómo está hoy la iglesia:

- **Cuentas.** Siempre muestra Efectivo y la primera cuenta digital, «Nequi del tesorero», aunque ya esté desactivada. Son las dos que tenía el libro antes de que se pudieran crear más. Otra cuenta sale solo si tenía plata anotada, saldo o movimientos. Así, crear o desactivar una cuenta después no cambia un acta. El costo es que una tercera cuenta vacía y sin anotar no aparece.
- **Plata real.** Desde que el Libro es solo del fondo General, la plata real se compara con ese fondo. Las conciliaciones que se cerraron antes la compararon con todos los fondos y conservan sus cifras. Las distingue `generalFundOnly`.
- **Reparto.** Las actas que cerraron antes de que el reparto pasara al libro conservan su pie de bloque.
- **Presentes.** El acta guarda una copia del nombre que cada presente tenía al cerrar, por si lo cambia después. El nombre de un miembro no se copia al movimiento: se lee del catálogo.

## Considered Options

- **Mostrar todas las cuentas de hoy:** una cuenta creada o desactivada después cambiaría las actas de antes.
- **Recalcular las actas viejas solo con el fondo General:** cambiarían sus cifras.
- **Mostrar lo que había al cerrar (elegida).**

Aplica a: `src/domain/accounts.ts`, `src/domain/reconciliation.ts`, `src/domain/minutes.ts` y `src/server/treasury/reconciliations.ts`.
