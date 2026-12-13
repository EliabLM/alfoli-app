# Los saldos iniciales son la primera conciliación

Lo que cada fondo tenía en cada cuenta después de la última reunión en papel entra al libro como movimientos de su propio tipo, dentro de la primera conciliación de la iglesia. Esa conciliación se compara con la plata real y, al cerrarse, los saldos quedan conciliados como cualquier movimiento. Solo se puede abrir si la iglesia no ha tenido ninguna. Lo que traía un fondo creado después va en su propio libro ([0004](0004-salidas-fuera-del-libro.md)).

- **Para cerrarla hay que anotar la plata real de cada cuenta activa,** y la de una desactivada que todavía tenga saldo, aunque sea cero. En las demás es opcional, pero este es el único momento para dejar dicho qué tan lejos de la plata real arranca el libro. La diferencia no impide cerrar.
- **Su quincena es la de la fecha de los saldos,** no la del día en que se cargaron, para que las quincenas saltadas se cuenten desde ahí. Toma esa quincena al cerrar; mientras está abierta tiene la de la reunión, y si no se cargó ningún saldo se queda con ella.
- **Se lleva todo lo pendiente,** igual que las demás ([0002](0002-el-corte-es-la-reunion.md)).

El formulario guarda un movimiento por cada fondo y cuenta con plata, y pone la misma fecha en todas las líneas que envía. Guardarlo otra vez corrige lo que había: una línea en cero borra su saldo (salvo en un fondo o una cuenta desactivados, [0021](0021-desactivar-no-cambia-lo-registrado.md)) y una línea que no llegó se queda como estaba.

El acta de apertura se fecha con los saldos, no con el día en que se cargaron.

La bitácora tampoco la nombra por su quincena, que después tendrá una conciliación real: la nombra «Saldos iniciales», y en lo que cambió dice la fecha de los saldos ([#74](https://github.com/EliabLM/alfoli-app/issues/74), [#76](https://github.com/EliabLM/alfoli-app/issues/76)).

Aplica a: `src/domain/opening-balance.ts`, `src/domain/reconciliation.ts` y `src/server/treasury/opening-balances.ts`.
