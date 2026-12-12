# Los saldos iniciales son la primera conciliación

Lo que cada fondo tenía en cada cuenta después de la última reunión en papel entra al libro como movimientos de su propio tipo, dentro de la primera conciliación de la iglesia. Esa conciliación se compara con la plata real y, al cerrarse, los saldos quedan conciliados como cualquier movimiento. Solo se puede abrir si la iglesia no ha tenido ninguna.

- **Para cerrarla hay que anotar la plata real de todas las cuentas,** aunque sea cero. En las demás es opcional, pero este es el único momento para dejar dicho qué tan lejos de la plata real arranca el libro. La diferencia no impide cerrar.
- **Su quincena es la de la fecha de los saldos,** no la del día en que se cargaron, para que las quincenas saltadas se cuenten desde ahí. Toma esa quincena al cerrar; mientras está abierta se llama como la reunión.
- **Se lleva todo lo pendiente,** igual que las demás ([0002](0002-el-corte-es-la-reunion.md)).

El formulario guarda un movimiento por cada fondo y cuenta con plata, todos con la misma fecha. Guardarlo otra vez corrige lo que había: una línea en cero borra su saldo y una línea que no llegó se queda como estaba.

Aplica a: `src/domain/opening-balance.ts`, `src/domain/reconciliation.ts` y `src/server/treasury/opening-balances.ts`.
