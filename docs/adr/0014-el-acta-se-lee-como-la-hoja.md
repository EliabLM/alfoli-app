# El acta se lee como la hoja de la reunión

El acta sigue la hoja de papel de la reunión: el resumen arriba y los movimientos por bloques, cada uno con su subtotal. Un bloque vacío no aparece. Estas reglas parecen errores si no se conocen:

- **El resumen es neto, como el de la reunión.** La anulación de un diezmo va en el bloque Anulaciones, pero resta de los diezmos del resumen. Por eso el subtotal del bloque Diezmos puede ser distinto del resumen.
- **Queda es el total menos lo repartido.** Los otros gastos salen solo en su bloque.
- **Anular una línea de un reparto devuelve plata a lo repartido,** para que la cuenta de lo que queda siga cuadrando. Anular un gasto suelto sale solo en su bloque.
- **El signo del subtotal.** Un gasto resta y una anulación va al contrario de su original. Reparto y Traslados suman lo que mueven, sin signo.
- **Solo Diezmos y Saldos iniciales** llevan el detalle por cuenta.

En el bloque **Reparto**:

- El diezmo de diezmos va de primero, como en el papel. Después, las líneas y sus partes en el orden del reparto.
- Todo traslado al fondo Diezmo de diezmos es del reparto, también en las actas de antes.
- Solo entra plata que sale. Si un ingreso llegara marcado como del reparto, saldría de los diezmos o de las ofrendas.

El **acta de apertura** no tuvo conteo ni reparto:

- No tiene Control. Si la plata real de una cuenta no cuadró o lleva nota, eso queda en la línea de la cuenta; si no, se perdería.
- Lo que movió se lee como cualquier gasto o traslado.
- Siempre muestra sus saldos por cuenta, aunque estén en cero.
- Un saldo inicial nunca se marca como de fecha anterior, porque viene de antes del libro.

**Acta anterior** y **Acta siguiente** van por la fecha de la reunión. Si hubo dos el mismo día, por el orden en que se cerraron. La conciliación abierta no cuenta.

## Considered Options

- **Que el resumen sume solo los bloques:** cambiaría la cifra que se vio en la reunión.
- **Adivinar qué es del reparto por la fecha o por el rubro:** mezclaría los gastos sueltos del día de la reunión.
- **Marcar los movimientos que crea el cierre (elegida).**

Aplica a: `src/domain/minutes.ts`, `src/domain/reconciliation.ts`, `src/server/treasury/reconciliations.ts` y `src/app/(app)/conciliacion/[id]`.
