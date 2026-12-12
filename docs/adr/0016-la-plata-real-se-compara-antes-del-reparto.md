# La plata real se compara antes del reparto

En la reunión, los pastores cuentan la plata antes de repartirla, y los movimientos del reparto se crean al cerrar. Por eso la plata real de una conciliación se compara con el libro **sin su propio reparto**: sin los traslados entre fondos que tomó ni los movimientos que creó su cierre. El acta muestra así la diferencia que vio la reunión. Las de antes, que se compararon con todos los fondos, están en [0013](0013-las-cifras-de-un-acta-cerrada-no-cambian.md). La reunión siguiente ya no espera esa plata, porque salió de las cuentas. Los saldos del acta ya traen el reparto descontado, y por eso pueden ser distintos de la cifra con la que se comparó la plata real.

Con ese mismo libro se calcula lo que hay para repartir. Los gastos sueltos registrados antes de la reunión ya están descontados.

En esa comparación:

- **Solo cuenta el fondo General.** Los pastores guardan aparte la plata de los demás fondos ([0004](0004-salidas-fuera-del-libro.md)).
- **Cuentan los movimientos conciliados y los pendientes,** porque esa plata ya está con los pastores o en la cuenta.

Cada movimiento que crea el cierre guarda en `distributionLineId` la línea del reparto de donde salió. Con ella se sabe cuáles dejar fuera, y el acta los ordena.

## Considered Options

- **Restar el reparto propuesto desde que se abre la conciliación:** obligaría a contar la plata después de apartarla.
- **Marcar los movimientos del reparto con un sí o no:** no dice el orden ni el rubro.
- **Comparar antes del reparto y guardar la línea (elegida).**

Aplica a: `src/domain/reconciliation.ts`, `src/domain/distribution.ts`, `src/domain/minutes.ts` y `src/server/treasury/reconciliations.ts`.
