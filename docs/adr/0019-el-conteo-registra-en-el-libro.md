# El conteo registra movimientos del libro

Cada sobre, ofrenda o transferencia que se registra en el conteo es un movimiento del libro: queda pendiente y lo toma el cierre con los demás. Lleva la fecha de la quincena, como en el libro de papel. El efectivo contado, en cambio, es un total que se anota en la conciliación: no es un movimiento y no cambia ningún saldo.

La cuenta dice cómo llegó la plata: un diezmo en Efectivo es un sobre, y un ingreso en otra cuenta es una transferencia. Una ofrenda en Efectivo es efectivo suelto solo si se registró en el conteo. Una transferencia del conteo va a una cuenta digital activa.

- **Marca de dónde se registró.** Una ofrenda suelta y una transferencia del conteo guardan en qué conciliación se contaron (`looseCashOfId` y `countedTransferOfId`). Sin la marca no se sabría si vienen del conteo o del libro; deducirlo de la bitácora o de la fecha no es fiable.
- **Una ofrenda suelta que se corrige en el Libro y cambia de fondo, de cuenta o de clase deja de ser efectivo suelto.** Una transferencia del conteo que pasa a Efectivo también pierde su marca. El conteo solo corrige y borra sus propias ofrendas; lo demás se corrige o se borra en el Libro.
- **Los totales por cuenta** muestran toda cuenta digital activa, y una desactivada solo si le llegó algo.

El **efectivo contado** se compara con los ingresos en la cuenta Efectivo, de cualquier fondo, porque los billetes no saben de fondos. Las anulaciones de esos ingresos restan y las cuentas digitales no cuentan. Con la conciliación abierta se miran los pendientes; cerrada, los que tomó. Un cero no se puede anotar, y si nada se anotó no hay diferencia.

## En la pantalla

- Una transferencia propone la primera cuenta digital activa, que al empezar es «Nequi del tesorero».
- Lo que llegó por transferencia a otro fondo sale como «Otros fondos», aunque el Design no lo dibuje: sin esa línea no estaría en ningún total.
- Borrar una ofrenda en efectivo la saca también del libro, por eso pide confirmación.

Aplica a: `src/domain/count.ts`, `src/domain/ledger.ts`, `src/domain/tithe-of-tithes.ts`, `src/server/treasury/count.ts` y `src/app/(app)/conciliacion`.
