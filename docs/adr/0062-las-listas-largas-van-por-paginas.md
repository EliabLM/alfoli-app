# Las listas largas se filtran en el servidor y van por páginas

Con cinco mil movimientos, abrir el Libro mandaba 18 MB al navegador. Ahora el servidor filtra toda la historia y entrega 30 filas, y «Cargar más» trae las 30 siguientes. Lo usan las cinco tablas del spec [#255](https://github.com/EliabLM/alfoli-app/issues/255): el Libro, el Libro del fondo, las conciliaciones cerradas, Miembros y la Bitácora.

- **En el Libro se calcula todo y después se filtra y se parte.** El servicio lee todos los movimientos, el dominio suma el saldo de cada uno sobre el libro entero y solo entonces se filtra y se toma la página ([0011](0011-los-saldos-se-suman-del-libro.md)). Los saldos por cuenta, el sobregiro y los totales de diezmos salen de ese mismo cálculo, así que ni un filtro ni una página los cambia. No se suma en SQL: serían dos reglas de saldo que mantener iguales.
- **El cursor es una posición, no una fila ni un número de página.** En el Libro es la fecha, el instante en que se registró y el id, el orden con el que se suma el saldo. Si algo se registra, se corrige o se borra, incluso la fila de donde salió el cursor, la página siguiente empieza en el mismo lugar.
- **Cada respuesta dice en qué revisión está el libro:** cuántos registros tiene la bitácora de la iglesia. Todo cambio deja el suyo y ninguno se borra ([0034](0034-cada-cambio-se-guarda-con-su-bitacora.md)). Se cuentan antes de leer los movimientos, para que un cambio que entre en medio se note en la página siguiente. No sirve el último `seq`, porque de dos cambios a la vez puede confirmarse primero el de número mayor.
- **No se mezclan páginas de dos revisiones.** Un gasto viejo cambia el saldo de todas las filas de arriba, y un movimiento que cambia de fecha podría salir dos veces o ninguna. Si la revisión cambió, la pantalla pide otra vez desde arriba todo lo que tenía y las 30 siguientes, en una sola respuesta.
- **Después de guardar, la lista no se encoge ni crece:** se piden tantas filas como había y el movimiento guardado se ve resaltado. Si queda más abajo de lo que hay en pantalla, no se baja hasta él: traería todo lo que hay en medio (con 400 movimientos, 257 KB en vez de 20 KB). El servidor lo manda aparte (`saved`), con su posición en lo filtrado (`savedBelow`), y la pantalla lo pone al final, después de decir cuántos faltan entre medio (`placeSaved` y `gapNote`). «Cargar más» lo conserva hasta que las páginas llegan a él. El Libro, el Libro del fondo y Miembros hacen lo mismo.
- **Los filtros se leen en dos pasos.** Primero, de la dirección, sin el libro; después, el servidor deja los que el libro ofrece e ignora los demás ([0031](0031-los-filtros-del-libro-van-en-la-direccion.md)). Mientras llega lo filtrado, las filas de antes se ven atenuadas y la pantalla dice «Filtrando…», sin contarlas como resultado.
- **Una respuesta que llega tarde se descarta** si mientras tanto se pidió otra cosa.

No se agregó ningún índice: la consulta del Libro lee todos los movimientos de la iglesia, y para eso ya está el que empieza por `church_id`.

La sección «Pagos a personas vinculadas» sigue mostrando todos los suyos: no es una de las tablas del spec.

## La Bitácora corta en la base

La Bitácora solo crece y no calcula cifras sobre lo anterior, así que no hace falta leerla entera: el filtro va en la consulta, se cuenta lo filtrado y se piden una fila más de las que se muestran. `pageFrom` arma con eso la misma página que `pageOf`. El cursor es el `seq` del último registro mostrado y la revisión, cuántos registros tiene la bitácora sin filtrar.

«Sobre qué» sale de la entidad de cada registro (`AUDIT_TOPICS`), no de la acción: una acción nueva sobre una entidad conocida cae sola en su grupo. Una entidad nueva hay que agregarla a un grupo.

## Las conciliaciones cerradas

- **Se lee todo y se parte en el dominio,** como el Libro: las diferencias de cada una salen de lo que había en el libro al cerrarla ([0013](0013-las-cifras-de-un-acta-cerrada-no-cambian.md)). `closedPage` deja las que tocan las fechas y toma la página, y las diferencias se calculan solo para las de esa página.
- **Van de la última cerrada a la primera,** y el cursor es el momento del cierre, el de la apertura y el id. La revisión es la misma del Libro.
- **Las fechas miran la quincena de la conciliación,** no el día de la reunión ni las fechas de sus movimientos ([0002](0002-el-corte-es-la-reunion.md)): del 1 al 15 o del 16 a fin de mes. Sale si un solo día de la quincena cae en el rango (`touchesFortnight`). La de los saldos iniciales usa la quincena de la fecha de los saldos.
- **La abierta va aparte,** arriba: no entra en el filtro ni en el total.
- **La pantalla de Conciliación ya no recibe las cerradas con la abierta** (`loadMeeting` las quita): llegarían todas al navegador. El servicio las sigue calculando para el Libro y para las cifras de la abierta.
- **La lista dice poco de cada una,** como el Design: quincena, reunión, movimientos y cómo cerró (`closingSummary`). Los presentes, las notas y el traslado al Diezmo de diezmos están en el acta.
- **Al abrirse vuelve a pedir,** para que volver atrás desde un acta no muestre una lista vieja ([0045](0045-la-pantalla-vuelve-a-pedir-los-datos.md)).

## Miembros filtra en el servidor, sin SQL

El servicio lee todos los miembros de la iglesia y el dominio busca, filtra por estado y toma la página (`memberPage`). No se busca en SQL: la búsqueda usa la misma clave que la regla de nombre único ([0025](0025-un-nombre-no-se-repite-por-mayusculas-o-tildes.md)), y así una comilla tipográfica encuentra un apóstrofo. Los diezmos se cuentan solo para las filas de la página y la de quien se acaba de guardar. Quien queda más abajo por su nombre llega aparte, como en el Libro, y va en el lugar que le da este orden.

El orden es el de la búsqueda del Libro: con texto, primero los nombres que empiezan por él; después, por nombre. El cursor lleva el nombre y el id de la última fila, y `pageOf` recibe cómo saber qué va después, porque este orden no es el de sus posiciones como texto. La revisión es la misma cuenta de la bitácora que la del Libro.

En la dirección van `buscar`, tal como se escribió, y `estado`. La dirección se escribe cuando el tesorero deja de teclear un cuarto de segundo, y ahí se pide al servidor: las acciones van en fila y cada letra esperaría a la anterior. Los números de Todos, Activos y Desactivados cuentan dentro de la búsqueda.

La lista completa se sigue leyendo donde se escoge o se compara un nombre: el Libro, la ventana de miembro nuevo y la ficha, cuando un guardado se rechaza, para ofrecer activar al repetido aunque no esté en pantalla.

## El historial del miembro

- **Se lee todo y se parte en el dominio,** como el Libro: `memberHistoryPage` deja las líneas del periodo, suma los totales sobre todas ellas y toma la página. Los totales y el «De las N líneas» no cambian con «Cargar más».
- **El filtro es el año y el mes de la fecha del movimiento** (`HistoryPeriod`), y un movimiento anulado cae en el periodo de su fecha, no en el de su anulación. En la dirección van `anio` (un año o `todos`) y `mes` (1 a 12), leídos en dos pasos ([0031](0031-los-filtros-del-libro-van-en-la-direccion.md)): la dirección los lee sin la base, y el servidor deja solo los años que el miembro tiene más el actual. Sin `anio` es el año actual; con `todos` el mes no cuenta.
- **El cursor es la posición** (fecha, instante en que se registró e id) y la revisión es la de la bitácora, como en el Libro.
- **Las cuentas y las quincenas llegan para todas las líneas del miembro,** no solo para las de la página, porque «Cargar más» junta las filas de varias respuestas pero se queda con lo demás de la última.
- **La dirección conserva `buscar` y `estado` de Miembros** para el botón de volver; los filtros del historial se escriben junto a ellos.

## El Libro del fondo

- **Como el Libro, se calcula entero y después se filtra y se parte.** `fundLedger` suma el saldo de cada fila sobre toda la historia del fondo y `fundLedgerPage` filtra y toma la página. El saldo del fondo y el aviso de negativo salen del mismo cálculo. El cursor y la revisión son los del Libro.
- **Entra / Sale dice de qué lado es el movimiento, no en qué columna sale** (`fundSide`). Entra: el saldo inicial, los traslados que le llegaron y los ingresos viejos. Sale: las salidas y los gastos y traslados viejos que salieron del fondo. Una anulación cae del lado de lo que anula, aunque su plata vaya al contrario: la de un gasto viejo sale en «Sale» con su monto en la columna Entra, y la de un traslado del reparto, en «Entra» con su monto en la columna Sale. Así cada movimiento aparece junto a su anulación. En la dirección va como `sentido`, con las palabras `entra` y `sale`; con las dos, o con ninguna, salen todos.
- **Las salidas no revalidan la ruta,** como lo demás que guarda una pantalla con estado ([0045](0045-la-pantalla-vuelve-a-pedir-los-datos.md)): al refrescarla llegaría solo la primera página. Después de registrar, corregir o borrar, o al saber que un envío anterior sí quedó ([0061](0061-repetir-un-envio-no-registra-dos-veces.md)), la pantalla pide tantas filas como tenía. La salida guardada llega aparte si queda más abajo y los filtros la dejan ver, con su Saldo sobre toda la historia del fondo, y borrar otra salida la sigue pidiendo.
- **Al abrirse vuelve a pedir,** porque un movimiento viejo se corrige o se anula en otra pantalla.

## Las fechas

- En la dirección van `desde` y `hasta` como días (`AAAA-MM-DD`). Un atajo escribe las dos, así que el enlace dice lo mismo otro día; el atajo se ve marcado cuando las fechas coinciden con él.
- Los atajos de quincena salen de `fortnightOf`, la misma función que da la quincena de una conciliación ([0002](0002-el-corte-es-la-reunion.md)): la anterior termina donde ella dice y esta es la que sigue.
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

`FilterBar` recibe los filtros como datos (fechas, búsqueda, u opciones de una o varias) y pinta las píldoras del PC, la hoja del celular y los filtros puestos. Unas opciones con `direct` van a la vista en la barra, sin menú. Con `inline` no hay píldoras ni hoja: la búsqueda y las opciones, de a una, quedan a la vista, como en Miembros. Cada tabla pasa los suyos; `ListSection` la deja pegada arriba en el celular y `NoResults` es el «sin resultados».

Las piezas comunes son `pageOf` y `pageFrom` (`src/domain/pagination.ts`), `src/domain/query-filters.ts`, `src/domain/date-filters.ts`, `usePages`, `LoadMore` y `FilterBar`.

Aplica a: `src/domain/pagination.ts`, `src/domain/query-filters.ts`, `src/domain/date-filters.ts`, `src/domain/audit-filters.ts`, `src/domain/entry-kinds.ts`, `src/domain/range-summary.ts`, `src/domain/ledger-filters.ts`, `src/domain/ledger-page.ts`, `src/domain/fund-ledger-filters.ts`, `src/domain/fund-ledger-page.ts`, `src/domain/reconciliation-page.ts`, `src/domain/members.ts`, `src/domain/member-filters.ts`, `src/domain/member-page.ts`, `src/domain/member-history.ts`, `src/domain/member-history-filters.ts`, `src/server/treasury/ledger.ts`, `src/server/treasury/audit.ts`, `src/server/treasury/reconciliations.ts`, `src/server/treasury/outflows.ts`, `src/server/treasury/members.ts`, `src/app/(app)/use-pages.ts`, `src/app/(app)/load-more.tsx`, `src/app/(app)/filter-bar.tsx`, `src/app/(app)/libro`, `src/app/(app)/bitacora`, `src/app/(app)/conciliacion`, `src/app/(app)/miembros`, `src/app/(app)/miembros/[id]` y `src/app/(app)/fondos/[id]`.
