# El acta se lee como la hoja de la reunión

El acta sigue la hoja de papel de la reunión: el resumen arriba y los movimientos por bloques, cada uno con su subtotal. Un bloque vacío no aparece, salvo Saldos iniciales en el acta de apertura. Estas reglas parecen errores si no se conocen:

- **El resumen es neto, como el de la reunión.** La anulación de un diezmo va en el bloque Anulaciones, pero resta de los diezmos del resumen. Por eso el subtotal del bloque Diezmos puede ser distinto del resumen.
- **Queda es el total menos lo repartido.** Los otros gastos salen solo en su bloque.
- **Anular una línea que el cierre pasó al libro devuelve plata a lo repartido,** para que la cuenta de lo que queda siga cuadrando. Las demás anulaciones de gastos y traslados salen solo en Anulaciones. Entre ellas está la del traslado al diezmo de diezmos de las actas de antes, que no guarda su línea.
- **El signo del subtotal.** Un gasto resta y una anulación va al contrario de su original. Reparto y Traslados suman lo que mueven, sin signo. La anulación de un traslado no suma nada en Anulaciones, porque en el total de los fondos un traslado vale cero.
- **Detalle por cuenta.** Diezmos y Saldos iniciales llevan el subtotal de cada cuenta. El pie del Reparto lleva lo que queda en cada una, si el cierre pasó líneas al libro.

En el bloque **Reparto**:

- El diezmo de diezmos va de primero, como en el papel. Después, las líneas y sus partes en el orden del reparto.
- Todo traslado al fondo Diezmo de diezmos es del reparto, también en las actas de antes. La excepción es el acta de apertura.
- Solo entran gastos y traslados entre fondos, que son plata que sale. Si un ingreso llegara marcado como del reparto, saldría de los diezmos o de las ofrendas.

El **acta de apertura** no tuvo conteo ni reparto:

- No muestra el resumen ni el Control. Si la plata real de una cuenta no cuadró o lleva nota, eso queda en la línea de la cuenta; si no, se perdería.
- Los gastos y traslados que tomó se leen como cualquier otro, sin bloque Reparto.
- Siempre muestra sus saldos por cuenta, aunque estén en cero.
- Un saldo inicial nunca se marca como de fecha anterior, porque viene de antes del libro.

**Acta anterior** y **Acta siguiente** van por la fecha de la reunión. Si hubo dos el mismo día, por el orden en que se cerraron. La conciliación abierta no cuenta.

## Considered Options

- **Que el resumen sume solo los bloques:** cambiaría la cifra que se vio en la reunión.
- **Adivinar qué es del reparto por la fecha o por el rubro:** mezclaría los gastos sueltos del día de la reunión.
- **Marcar los movimientos que crea el cierre (elegida).**

## En la pantalla

- El Control va con borde punteado, para que se lea como constancia y no estorbe.
- **Acta anterior** y **Acta siguiente** sirven para comparar quincenas sin volver a la lista. En la primera y en la última, el botón queda apagado en su sitio, para que la fila no salte.
- De una línea del reparto en varias cuentas, la primera fila dice el concepto y las siguientes solo su cuenta.
- La fila de la anulación de un traslado muestra lo que movió, aunque en el total valga cero.

**En papel no sale la navegación** de la app, solo la página, en blanco y negro con cualquier tema. La impresión fuerza además el esquema de color claro: con los «gráficos de fondo» activados, uno oscuro pinta de negro los márgenes de la hoja ([#212](https://github.com/EliabLM/alfoli-app/issues/212)).

Aplica a: `src/domain/minutes.ts`, `src/domain/reconciliation.ts`, `src/server/treasury/reconciliations.ts`, `src/app/(app)/conciliacion/[id]` y `src/app/globals.css`.
