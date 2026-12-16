# Lo que trae el libro suma lo que toma el cierre

El bloque «Lo que trae el libro» reparte en filas los mismos movimientos pendientes que toma el cierre (`pendingEntries`, [0002](0002-el-corte-es-la-reunion.md)). **Cada pendiente sale en una fila y solo en una,** y la suma de las filas, sin contar Diezmo total y Ofrenda total, es lo que esos movimientos cambian en las cuentas. Lo que el cierre crea del reparto no está en el bloque, porque todavía no está en el libro.

- **«Otros» recibe todo lo que no es un diezmo, una ofrenda ni un gasto.** Son los traslados entre cuentas y las anulaciones. También recibe lo pendiente de antes de que el libro fuera solo del General ([0004](0004-salidas-fuera-del-libro.md)): un ingreso a otro fondo o un traslado entre fondos. Un tipo nuevo de movimiento cae ahí hasta que tenga su fila. Sin eso, el cierre se llevaría un movimiento que el bloque no muestra.
- **El signo es el del libro.** Los gastos restan. Un traslado cuenta como movimiento y suma cero, aunque su línea muestra lo que movió. Una anulación va al contrario de su original.
- **Una anulación no resta de su fila.** La de un diezmo va en «Otros», así que Diezmo total puede ser mayor que el Diezmo del resumen de la quincena, que es neto. El acta hace lo mismo con su bloque Diezmos ([0014](0014-el-acta-se-lee-como-la-hoja.md)).

Los saldos iniciales tienen su propia pantalla, y ahí no sale el bloque.

## Considered Options

- **Dejar en «Otros» solo traslados entre cuentas y anulaciones:** es lo que dice el spec ([#330](https://github.com/EliabLM/alfoli-app/issues/330)), pero un pendiente viejo de otro fondo no saldría en ninguna fila.
- **Restar cada anulación de su fila:** el total de los diezmos sería el del resumen, pero no coincidiría con los diezmos que se registraron.
- **Una fila para todo lo que no cabe en las demás (elegida).**

## En la pantalla

- Las filas vienen cerradas y cada una se abre por su cuenta. Diezmo total y Ofrenda total no se abren, porque sus movimientos ya están en las dos filas de arriba. Una fila sin movimientos tampoco.
- El detalle no va por páginas ([0062](0062-las-listas-largas-van-por-paginas.md)): es lo pendiente de una quincena.
- El tesorero abre cada movimiento en el Libro y vuelve a la conciliación. El pastor ve lo mismo sin ese enlace, porque la pantalla de editar no es suya.
- «Ver en el libro» abre otra pestaña, para que la conciliación siga como estaba. Al volver, se pone al día ([0045](0045-la-pantalla-vuelve-a-pedir-los-datos.md)).

Aplica a: `src/domain/ledger-summary.ts`, `src/server/treasury/reconciliations.ts` y `src/app/(app)/conciliacion`.
