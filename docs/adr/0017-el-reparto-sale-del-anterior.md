# El reparto sale del anterior y pasa al libro al cerrar

Casi todo el reparto se repite cada quincena. Por eso sale lleno con las líneas del último reparto cerrado: conceptos, montos, cuentas y ministerios. Si no hay uno, sale con los rubros activos, menos Otros gastos, en el orden del catálogo: todos en Efectivo y en cero, menos el monto del diezmo de diezmos, que es el de su propuesta.

**Lo que no pasa igual al reparto siguiente:**

- Las líneas de Otros gastos, que son solo de esa quincena, y las de un rubro desactivado.
- El diezmo de diezmos. Va de primero y con la propuesta de la reunión, aunque en el anterior se haya quitado. Del anterior solo toma una cuenta, aunque estuviera dividido ([0018](0018-el-diezmo-de-diezmos-se-propone-en-miles.md)).
- Una parte en una cuenta desactivada pasa a Efectivo y se suma a lo que haya ahí. Un ministerio desactivado se cambia por el que el rubro trae por defecto, como se explica abajo.

**El ministerio por defecto de un pago** es el del rubro y, si está desactivado, Administración, que no se desactiva ([0022](0022-las-reglas-miran-el-tipo-no-el-nombre.md)). Vale para la plantilla, con reparto anterior o sin él, y para una línea que se agrega: no se ofrece lo que ya no se puede elegir. El rubro no cambia: al reactivar su ministerio, vuelve a proponerlo. Una línea ya guardada conserva su ministerio aunque después se desactive.

**Mientras la conciliación está abierta:**

- Una línea en cero se guarda. No crea movimientos, pero sigue en la plantilla.
- A Otros gastos con plata le puede faltar el concepto: la línea lo marca y se guarda igual. El guardado es automático y de todo el reparto a la vez, así que rechazarla dejaría sin guardar lo demás. El cierre sí exige el concepto.
- Una cuenta desactivada sigue en «Lo que queda» mientras tenga saldo o una línea guardada tenga una parte en ella. Así lo que queda por cuenta suma lo mismo que el total.
- La pantalla crea el id de cada línea, un UUID. El servicio rechaza una línea que sea de otra conciliación.

Si el tesorero nunca guardó el reparto, el cierre arma el mismo que salió lleno y lo guarda, para que el siguiente salga de él.

**Al cerrar,** cada parte con plata crea un movimiento con la fecha de la reunión, en la cuenta de la parte:

- Un pago es un gasto del fondo General con el rubro, el ministerio y el concepto de su línea, o el nombre del rubro si no tiene concepto.
- Un traslado va del General al fondo de su rubro. No guarda el rubro: se sabe por su línea.
- Si después de guardar la línea se desactivó el rubro o el ministerio, pasa igual. Si se desactivó el fondo de destino, el cierre lo rechaza, porque ese fondo no recibe plata. Si se desactivó la cuenta de una parte con plata, también lo rechaza, porque le cambiaría el saldo ([0021](0021-desactivar-no-cambia-lo-registrado.md)): la conciliación sigue abierta para cambiar la cuenta de la línea o reactivarla.

## Considered Options

- **Dejar en la plantilla lo desactivado, marcado con error.** Se prefirió no ofrecerlo.
- **Que el servidor cree los ids:** obligaría a devolverlos a la pantalla en cada guardado.
- **Mover a Efectivo la parte guardada en una cuenta que se desactivó:** cambiaría lo guardado sin que el tesorero lo pida.
- **Rechazar al cerrar todo lo desactivado:** obligaría a rehacer líneas ya guardadas.
- **Usar siempre el ministerio del rubro:** ignoraría el que eligió el tesorero.
- **Guardar la línea con el ministerio desactivado del rubro:** el reparto aceptaría un ministerio que no se puede elegir.

## En la pantalla

- El reparto se guarda solo un momento después del último cambio, de a uno y siempre con las últimas líneas. Si hay un cambio en espera al salir, ocultar o cerrar la pestaña, se guarda de inmediato, porque el navegador puede no esperar.
- Cerrar la conciliación guarda primero ese cambio, para que el cierre no le gane. Si no se puede guardar, no se cierra.
- Mientras el tesorero no toque nada y no haya nada guardado, las líneas siguen la plantilla del servidor, así que la propuesta del diezmo de diezmos se mueve con lo que se registra en el Libro. Se compara el contenido sin los ids, porque la plantilla trae ids nuevos en cada carga. Crear un fondo cuenta como tocarlo.
- Cada parte tiene una clave que solo vive en la pantalla, para que cambiar su cuenta conserve los mismos campos.
- El campo de un monto en cero sale vacío, para escribir sin borrar.
- «Agregar línea» pone la línea en cero y en Efectivo (o en la primera cuenta activa), al final y sin tocar las demás. La del diezmo de diezmos va de primera.
- El ministerio de una línea solo se puede cambiar si hay más de uno activo: con uno solo no hay nada que elegir.

Aplica a: `src/domain/distribution.ts`, `src/server/treasury/distribution.ts`, `src/server/treasury/reconciliations.ts` y `src/app/(app)/conciliacion`.
