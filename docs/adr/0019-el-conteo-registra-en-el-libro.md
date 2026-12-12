# El conteo registra movimientos del libro

Lo que se cuenta en la reunión no vive aparte: cada sobre, ofrenda o transferencia es un movimiento del libro, queda pendiente y lo toma el cierre con los demás. Lleva la fecha de la quincena, como en el libro de papel.

La cuenta dice cómo llegó la plata: lo que entra a Efectivo es un sobre o una ofrenda suelta, y lo que entra a otra cuenta es una transferencia. Una transferencia del conteo va a una cuenta digital activa.

- **Marca de dónde se registró.** Una ofrenda suelta y una transferencia del conteo guardan en qué conciliación se contaron (`looseCashOfId` y `countedTransferOfId`). Sin la marca no se sabría si vienen del conteo o del libro; deducirlo de la bitácora o de la fecha no es fiable.
- **Una ofrenda suelta que se corrige en el Libro y cambia de fondo o de cuenta deja de ser efectivo suelto.** El conteo solo corrige y borra sus propias ofrendas; lo demás se borra en el Libro.
- **Los totales por cuenta** muestran toda cuenta digital activa, y una desactivada solo si le llegó algo.

El **efectivo contado** se compara con los ingresos en la cuenta Efectivo, de cualquier fondo, porque los billetes no saben de fondos. Las anulaciones de esos ingresos restan y las cuentas digitales no cuentan. Con la conciliación abierta se miran los pendientes; cerrada, los que tomó. Un cero vale lo mismo que no haber anotado nada: no muestra diferencia.

Aplica a: `src/domain/count.ts`, `src/domain/ledger.ts`, `src/domain/tithe-of-tithes.ts`, `src/server/treasury/count.ts` y `src/app/(app)/conciliacion`.
