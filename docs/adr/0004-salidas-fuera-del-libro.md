# Las salidas de los fondos van fuera del libro principal

La plata que sale de un fondo apartado (el diezmo de diezmos, protemplo, el gabinete infantil o los que se creen) se registra como una **Salida**: fecha, concepto y monto, en el libro propio de ese fondo. No lleva cuenta, ministerio ni rubro, y ninguna conciliación la toma, así que se corrige y se borra cuando se quiera; la bitácora guarda el antes y el después.

La razón es que de un fondo se busca su trazabilidad: cuánta plata tiene y en qué se fue. Esa plata la guardan los pastores aparte, y el tesorero registra las salidas después de la reunión, cuando reparte lo que la reunión apartó (por ejemplo, del diezmo de diezmos le paga al líder de alabanza y al baterista). El libro principal queda para lo de la reunión: ingresos, reparto y saldo.

El saldo de un fondo apartado es su saldo inicial, más los traslados que le hizo el reparto, menos sus salidas y los gastos viejos que salieron de él desde el libro, con sus anulaciones. Esos gastos viejos se quedan en el libro con su regla de siempre: si ya están conciliados, solo se anulan.

## Consecuencias

- La plata real se compara solo con el fondo General: la plata de los fondos no entra en el conteo.
- El saldo de un fondo no se reparte por cuenta: una salida no dice de qué cuenta salió.
- Una salida no sale en el acta ni en el resumen de la quincena.

## Considered Options

- **Salidas como gastos del libro, con cuenta y conciliadas:** es lo que había. Obligaba a elegir cuenta, ministerio y rubro para cada pago del fondo, a contar la plata de cada fondo dentro de la plata real y a anular para corregir un pago ya conciliado. Se descartó por eso.
- **Salidas fuera del libro, sin cuenta y sin conciliación (elegida):** refleja cómo se maneja la plata de los fondos. El costo es que la app ya no dice en qué cuenta está la plata de un fondo, y que corregir una salida no deja un movimiento inverso: queda en la bitácora.

Aplica a: `src/domain/fund-ledger.ts`, `src/domain/funds.ts`, `src/server/treasury` y `src/app/(app)/fondos`.
