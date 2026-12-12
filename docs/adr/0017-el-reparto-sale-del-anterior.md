# El reparto sale del anterior y pasa al libro al cerrar

Casi todo el reparto se repite cada quincena. Por eso sale lleno con las líneas del último reparto cerrado: conceptos, montos, cuentas y ministerios. Si no hay uno, sale con todos los rubros activos en cero, en Efectivo y en el orden del catálogo.

**Lo que no pasa igual al reparto siguiente:**

- Las líneas de Otros gastos, que son solo de esa quincena, y las de un rubro desactivado.
- El diezmo de diezmos. Siempre va de primero y con la propuesta de la reunión; del anterior solo toma la cuenta ([0018](0018-el-diezmo-de-diezmos-se-propone-en-miles.md)).
- Una parte en una cuenta desactivada pasa a Efectivo y se suma a lo que haya ahí. Un ministerio desactivado se cambia por el del rubro. La plantilla no debe ofrecer lo que ya no se puede elegir.

**Mientras la conciliación está abierta:**

- Una línea en cero se guarda. No crea movimientos, pero sigue en la plantilla.
- A Otros gastos con plata le puede faltar el concepto: la línea avisa y se guarda igual. El guardado es automático, y rechazarla perdería lo demás que se escribió. El cierre sí exige el concepto.
- Una cuenta desactivada sigue en «Lo que queda» mientras una línea guardada tenga una parte en ella. Así lo que queda por cuenta suma lo mismo que el total.
- La pantalla crea el id de cada línea, un UUID. El servicio rechaza una línea que sea de otra conciliación.

**Al cerrar,** cada parte con plata crea un movimiento con la fecha de la reunión, en la cuenta de la parte:

- Un pago es un gasto del fondo General con el rubro, el ministerio y el concepto de su línea.
- Un traslado va del General al fondo de su rubro.
- Si después de guardar la línea se desactivó el rubro, el ministerio o la cuenta, pasa igual. Si se desactivó el fondo de destino, el cierre lo rechaza, porque ese fondo no recibe plata.

## Considered Options

- **Dejar en la plantilla lo desactivado, marcado con error.** Se prefirió no ofrecerlo.
- **Que el servidor cree los ids:** obligaría a devolverlos a la pantalla en cada guardado.
- **Mover a Efectivo la parte guardada en una cuenta que se desactivó:** cambiaría lo guardado sin que el tesorero lo pida.
- **Rechazar al cerrar todo lo desactivado:** obligaría a rehacer líneas ya guardadas.
- **Usar siempre el ministerio del rubro:** ignoraría el que eligió el tesorero.

Aplica a: `src/domain/distribution.ts`, `src/server/treasury/distribution.ts`, `src/server/treasury/reconciliations.ts` y `src/app/(app)/conciliacion`.
