# Los saldos se suman del libro

Ningún saldo se guarda: se suma de los movimientos del libro y, en un fondo apartado, también de los de su propio libro ([0004](0004-salidas-fuera-del-libro.md)). Tampoco se guardan el resumen de la quincena ni las cifras del acta. Sí se guarda lo que no sale del libro, como la plata real y el efectivo contado. Lo que decía el libro cuando cerró una conciliación también se suma otra vez, con lo que tomaron ella y las anteriores. Se puede porque cada cierre se lleva todo lo pendiente y lo que toma no cambia. El saldo anterior de un acta es, por eso, lo que tomaron los cierres de antes.

Para que la suma salga bien, los movimientos siguen estas reglas:

- **El monto siempre es positivo.** El tipo dice hacia dónde va la plata. Una anulación es su original al revés.
- **Un traslado es un solo movimiento.** Saca de un lado y pone en otro. En el total de todos los fondos suma cero, y en el acta y el resumen no es un ingreso ni un gasto. En el Libro, que es solo del fondo General, el traslado del reparto sí sale en la columna Gasto, porque esa plata sale del General.
- **Un saldo inicial** suma a su fondo y a su cuenta, pero no es un ingreso.

El saldo de cada renglón se acumula por la fecha que anotó el tesorero y, en una misma fecha, en el orden en que se registraron. La pantalla muestra primero lo más reciente, con ese mismo saldo. Filtrar el Libro no cambia los saldos: cada renglón conserva el suyo, sumado con todos los del Libro. Los totales de diezmos son los mismos en la conciliación y en el Libro.

Aplica a: `src/domain/ledger.ts`, `src/domain/ledger-filters.ts`, `src/domain/reconciliation.ts`, `src/domain/fortnight-summary.ts`, `src/domain/minutes.ts` y `src/server/treasury`.
