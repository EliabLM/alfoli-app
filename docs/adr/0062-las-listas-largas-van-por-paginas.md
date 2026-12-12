# Las listas largas se filtran en el servidor y van por páginas

Con cinco mil movimientos, abrir el Libro mandaba 18 MB al navegador. Ahora el servidor filtra toda la historia y entrega 30 filas, y «Cargar más» trae las 30 siguientes. El Libro es la primera tabla que lo usa; las demás del spec [#255](https://github.com/EliabLM/alfoli-app/issues/255) parten de las mismas piezas.

- **En el Libro se calcula todo y después se filtra y se parte.** El servicio lee todos los movimientos, el dominio suma el saldo de cada uno sobre el libro entero y solo entonces se filtra y se toma la página ([0011](0011-los-saldos-se-suman-del-libro.md)). Los saldos por cuenta, el sobregiro y los totales de diezmos salen de ese mismo cálculo, así que ni un filtro ni una página los cambia. No se suma en SQL: serían dos reglas de saldo que mantener iguales.
- **El cursor es una posición, no una fila ni un número de página.** En el Libro es la fecha, el instante en que se registró y el id, el orden con el que se suma el saldo. Si algo se registra, se corrige o se borra, incluso la fila de donde salió el cursor, la página siguiente empieza en el mismo lugar.
- **Cada respuesta dice en qué revisión está el libro:** cuántos registros tiene la bitácora de la iglesia. Todo cambio deja el suyo y ninguno se borra ([0034](0034-cada-cambio-se-guarda-con-su-bitacora.md)). Se cuentan antes de leer los movimientos, para que un cambio que entre en medio se note en la página siguiente. No sirve el último `seq`, porque de dos cambios a la vez puede confirmarse primero el de número mayor.
- **No se mezclan páginas de dos revisiones.** Un gasto viejo cambia el saldo de todas las filas de arriba, y un movimiento que cambia de fecha podría salir dos veces o ninguna. Si la revisión cambió, la pantalla pide otra vez desde arriba todo lo que tenía y las 30 siguientes, en una sola respuesta.
- **Después de guardar, la lista no se encoge:** se piden tantas filas como había y, si el movimiento guardado es más viejo, se baja hasta él para que se vea resaltado.
- **Los filtros se leen en dos pasos.** Primero, de la dirección, sin el libro; después, el servidor deja los que el libro ofrece e ignora los demás ([0031](0031-los-filtros-del-libro-van-en-la-direccion.md)). Mientras llega lo filtrado, las filas de antes se ven atenuadas y la pantalla dice «Filtrando…», sin contarlas como resultado.
- **Una respuesta que llega tarde se descarta** si mientras tanto se pidió otra cosa.

No se agregó ningún índice: la consulta del Libro lee todos los movimientos de la iglesia, y para eso ya está el que empieza por `church_id`.

La sección «Pagos a personas vinculadas» sigue mostrando todos los suyos: no es una de las tablas del spec.

Las piezas comunes son `pageOf` (`src/domain/pagination.ts`), `src/domain/query-filters.ts`, `usePages` y `LoadMore`.

Aplica a: `src/domain/pagination.ts`, `src/domain/query-filters.ts`, `src/domain/ledger-page.ts`, `src/server/treasury/ledger.ts`, `src/app/(app)/use-pages.ts`, `src/app/(app)/load-more.tsx` y `src/app/(app)/libro`.
