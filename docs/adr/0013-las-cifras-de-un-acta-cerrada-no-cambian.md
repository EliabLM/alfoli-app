# Las cifras de un acta cerrada no cambian

El acta de una conciliación cerrada se arma cada vez que se abre ([0011](0011-los-saldos-se-suman-del-libro.md)). Sus cifras son las del cierre, aunque después cambien las cuentas o las reglas de la app.

**Los nombres sí cambian.** El acta solo guarda el nombre que tenía cada presente al cerrar. Los de miembros, cuentas, fondos, ministerios y rubros se leen del catálogo de hoy: renombrar uno lo cambia también en las actas viejas. Un movimiento que se anula después muestra además la marca «Anulado», sin cambiar ninguna cifra. Esa anulación la toma otra conciliación, así que se busca en todo el libro y no en lo que tomó el acta.

Para que las cifras no cambien:

- **Cuentas.** Lo que se compara al cerrar siempre incluye Efectivo y la primera cuenta digital, «Nequi del tesorero», aunque ya esté desactivada. Son las dos que tenía el libro antes de que se pudieran crear más. Otra cuenta sale solo si tenía plata anotada, aunque fuera cero, o saldo al cerrar; haber tenido movimientos no basta. Así, crear o desactivar una cuenta después no cambia un acta. El costo es que una tercera cuenta sin saldo y sin anotar no aparece.
- **Plata real.** Desde que el Libro es solo del fondo General, la plata real se compara con ese fondo. Las conciliaciones que se cerraron antes la compararon con todos los fondos y conservan sus cifras. Las distingue `generalFundOnly`.
- **Reparto.** Las actas que cerraron antes de que el reparto pasara al libro conservan su pie de bloque.

## Considered Options

- **Mostrar todas las cuentas de hoy:** una cuenta creada o desactivada después cambiaría las actas de antes.
- **Recalcular las actas viejas solo con el fondo General:** cambiarían sus cifras.
- **Mostrar lo que había al cerrar (elegida).**

Aplica a: `src/domain/accounts.ts`, `src/domain/reconciliation.ts`, `src/domain/minutes.ts` y `src/server/treasury/reconciliations.ts`.
