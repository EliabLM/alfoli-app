# Los saldos se suman del libro

Ningún saldo se guarda: cada uno se suma de los movimientos. Tampoco se guardan el resumen de la quincena ni el acta. Lo que decía el libro cuando cerró una conciliación también se suma otra vez, con lo que tomaron ella y las anteriores. Se puede porque cada cierre se lleva todo lo pendiente y lo que toma no cambia.

Para que la suma salga bien, todo movimiento sigue las mismas reglas:

- **El monto siempre es positivo.** El tipo dice hacia dónde va la plata. Una anulación es su original al revés.
- **Un traslado es un solo movimiento.** Saca de un lado y pone en otro. No cuenta como ingreso ni como gasto, y en el libro completo suma cero.
- **Un saldo inicial** suma a su fondo y a su cuenta, pero no es un ingreso.

El saldo de cada renglón se acumula por la fecha que anotó el tesorero y, en una misma fecha, en el orden en que se registraron. La pantalla muestra primero lo más reciente, con ese mismo saldo. Filtrar el Libro no cambia ninguna cifra: cada renglón conserva el saldo de todo el libro.

Aplica a: `src/domain/ledger.ts`, `src/domain/ledger-filters.ts`, `src/domain/reconciliation.ts`, `src/domain/fortnight-summary.ts` y `src/domain/minutes.ts`.
