# El efectivo contado se compara con lo registrado en Efectivo

El efectivo contado es un total que se anota en la conciliación: no es un movimiento y no cambia ningún saldo. Se compara con los ingresos en la cuenta Efectivo, de cualquier fondo, porque los billetes no saben de fondos. Las anulaciones de esos ingresos restan y las cuentas digitales no cuentan. Con la conciliación abierta se miran los pendientes; cerrada, los que tomó. Un cero no se puede anotar, y si nada se anotó no hay diferencia.

La cuenta dice cómo llegó la plata: un diezmo en Efectivo es un sobre, y un ingreso en otra cuenta es una transferencia.

**El desglose sale de la clase y la cuenta de cada ingreso,** no de dónde se registró: sobres, ofrendas en efectivo y, solo si hay alguno, otros ingresos en efectivo, que son los pendientes viejos de otro fondo. Así «Ofrendas en efectivo» dice lo mismo aquí que en «Lo que trae el libro» ([0066](0066-lo-que-trae-el-libro-suma-lo-que-toma-el-cierre.md)).

Este ADR decía también que el conteo registraba movimientos del libro. Ya no: lo cambió el [0069](0069-la-conciliacion-no-registra-movimientos.md).

Aplica a: `src/domain/count.ts`, `src/domain/tithe-of-tithes.ts`, `src/server/treasury/reconciliations.ts` y `src/app/(app)/conciliacion`.
