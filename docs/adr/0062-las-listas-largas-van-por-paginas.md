# Las listas largas se filtran en el servidor y van por páginas

Con cinco mil movimientos, abrir el Libro mandaba 18 MB al navegador. Ahora el servidor filtra toda la historia y entrega 30 filas, y «Cargar más» trae las 30 siguientes. Lo usan el Libro y la Bitácora; las demás tablas del spec [#255](https://github.com/EliabLM/alfoli-app/issues/255) parten de las mismas piezas.

- **En el Libro se calcula todo y después se filtra y se parte.** El servicio lee todos los movimientos, el dominio suma el saldo de cada uno sobre el libro entero y solo entonces se filtra y se toma la página ([0011](0011-los-saldos-se-suman-del-libro.md)). Los saldos por cuenta, el sobregiro y los totales de diezmos salen de ese mismo cálculo, así que ni un filtro ni una página los cambia. No se suma en SQL: serían dos reglas de saldo que mantener iguales.
- **El cursor es una posición, no una fila ni un número de página.** En el Libro es la fecha, el instante en que se registró y el id, el orden con el que se suma el saldo. Si algo se registra, se corrige o se borra, incluso la fila de donde salió el cursor, la página siguiente empieza en el mismo lugar.
- **Cada respuesta dice en qué revisión está el libro:** cuántos registros tiene la bitácora de la iglesia. Todo cambio deja el suyo y ninguno se borra ([0034](0034-cada-cambio-se-guarda-con-su-bitacora.md)). Se cuentan antes de leer los movimientos, para que un cambio que entre en medio se note en la página siguiente. No sirve el último `seq`, porque de dos cambios a la vez puede confirmarse primero el de número mayor.
- **No se mezclan páginas de dos revisiones.** Un gasto viejo cambia el saldo de todas las filas de arriba, y un movimiento que cambia de fecha podría salir dos veces o ninguna. Si la revisión cambió, la pantalla pide otra vez desde arriba todo lo que tenía y las 30 siguientes, en una sola respuesta.
- **Después de guardar, la lista no se encoge:** se piden tantas filas como había y, si el movimiento guardado es más viejo, se baja hasta él para que se vea resaltado.
- **Los filtros se leen en dos pasos.** Primero, de la dirección, sin el libro; después, el servidor deja los que el libro ofrece e ignora los demás ([0031](0031-los-filtros-del-libro-van-en-la-direccion.md)). Mientras llega lo filtrado, las filas de antes se ven atenuadas y la pantalla dice «Filtrando…», sin contarlas como resultado.
- **Una respuesta que llega tarde se descarta** si mientras tanto se pidió otra cosa.

No se agregó ningún índice: la consulta del Libro lee todos los movimientos de la iglesia, y para eso ya está el que empieza por `church_id`.

La sección «Pagos a personas vinculadas» sigue mostrando todos los suyos: no es una de las tablas del spec.

## La Bitácora corta en la base

La Bitácora solo crece y no calcula cifras sobre lo anterior, así que no hace falta leerla entera: el filtro va en la consulta, se cuenta lo filtrado y se piden una fila más de las que se muestran. `pageFrom` arma con eso la misma página que `pageOf`. El cursor es el `seq` del último registro mostrado y la revisión, cuántos registros tiene la bitácora sin filtrar.

«Sobre qué» sale de la entidad de cada registro (`AUDIT_TOPICS`), no de la acción: una acción nueva sobre una entidad conocida cae sola en su grupo. Una entidad nueva hay que agregarla a un grupo.

## Las fechas

- En la dirección van `desde` y `hasta` como días (`AAAA-MM-DD`). Un atajo escribe las dos, así que el enlace dice lo mismo otro día; el atajo se ve marcado cuando las fechas coinciden con él.
- Los atajos de quincena salen de `fortnightOf`, la misma función con la que se nombra una conciliación ([0002](0002-el-corte-es-la-reunion.md)): la anterior termina donde ella dice y esta es la que sigue.
- Si `desde` es posterior a `hasta`, las dos se quedan en la dirección para poder corregirlas, pero no filtran.

## El tipo y el resumen del rango

El filtro Tipo se apoya en `entryKind`, que clasifica cada línea del libro por su tipo de movimiento, la clase del ingreso y la marca de anónimo ([0022](0022-las-reglas-miran-el-tipo-no-el-nombre.md)). En la dirección va como `tipo`, con palabras separadas por comas. Un saldo inicial no es de ningún tipo, así que cualquier filtro de tipo lo deja fuera; lo mismo un ingreso sin clase.

`rangeSummary` suma sobre todas las líneas que pasan los filtros, no sobre la página. Ingresos y gastos siguen las columnas del Libro:

- Una anulación cuenta en la columna donde sale, no como resta de la de su original: la de un gasto es un ingreso. Así las cifras cuadran con las filas, también cuando el original está fuera del rango. El acta, en cambio, resta la anulación en su resumen ([0014](0014-el-acta-se-lee-como-la-hoja.md)).
- Un saldo inicial va en el saldo antes del rango, aunque su fecha caiga dentro: no es un ingreso ([0015](0015-los-saldos-iniciales-son-la-primera-conciliacion.md)). Sin fecha Desde, esa cifra se llama «Saldo inicial».
- Con cuenta, cada línea cuenta lo que movió en ella, con los traslados entre cuentas.

Los dos saldos salen solo con fechas, o con fechas y cuenta. Con otro filtro quedan ingresos y gastos, y si nada del rango pasa, no hay resumen. Con solo fechas, el saldo al final es el saldo corrido de la última línea hasta la fecha Hasta.

Mientras hay resumen, reemplaza la tarjeta de los saldos por cuenta; la cuenta se sigue escogiendo en la barra.

## La barra

`FilterBar` recibe los filtros como datos (fechas, u opciones de una o varias) y pinta las píldoras del PC, la hoja del celular y los filtros puestos. Cada tabla pasa los suyos; `ListSection` la deja pegada arriba en el celular y `NoResults` es el «sin resultados».

Las piezas comunes son `pageOf` y `pageFrom` (`src/domain/pagination.ts`), `src/domain/query-filters.ts`, `src/domain/date-filters.ts`, `usePages`, `LoadMore` y `FilterBar`.

Aplica a: `src/domain/pagination.ts`, `src/domain/query-filters.ts`, `src/domain/date-filters.ts`, `src/domain/audit-filters.ts`, `src/domain/entry-kinds.ts`, `src/domain/range-summary.ts`, `src/domain/ledger-filters.ts`, `src/domain/ledger-page.ts`, `src/server/treasury/ledger.ts`, `src/server/treasury/audit.ts`, `src/app/(app)/use-pages.ts`, `src/app/(app)/load-more.tsx`, `src/app/(app)/filter-bar.tsx`, `src/app/(app)/libro` y `src/app/(app)/bitacora`.
