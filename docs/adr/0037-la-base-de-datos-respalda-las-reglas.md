# La base de datos respalda las reglas del servicio

El dominio decide y explica con un mensaje. La base de datos sostiene además las reglas de abajo con restricciones, disparadores e índices, así que se cumplen aunque alguien se salte el servicio. Hay pruebas de integración que lo comprueban escribiendo con SQL directo. Otras reglas solo están en el dominio: por ejemplo, la base acepta un movimiento en una cuenta desactivada.

- **Lo conciliado está congelado:** un movimiento conciliado no se cambia ni se borra, y de una conciliación cerrada no cambian el estado, los presentes, la plata real ni el reparto.
- **Una anulación** ([0012](0012-un-movimiento-conciliado-solo-se-anula.md)) es el inverso exacto de un movimiento conciliado que no es otra anulación. Por eso el servicio puede tratar el tipo de lo anulado como uno anulable, sin comprobarlo.
- **La forma de cada movimiento:** un gasto lleva ministerio y un ingreso no, un ingreso no lleva destino, la marca antigua de efectivo suelto pide la cuenta Efectivo y la de transferencia del conteo, una digital ([0069](0069-la-conciliacion-no-registra-movimientos.md)).
- **La clase del ingreso:** un ingreso del fondo General es diezmo u ofrenda, y los demás no llevan clase. Una prueba que busca otro rechazo le pone clase al ingreso o usa un fondo apartado; si no, fallaría antes por la clase.
- **Los rubros:** un traslado lleva su fondo y un pago no, no hay dos del mismo rubro fijo y los fijos no se desactivan.
- **Toda conciliación tiene título** ([0065](0065-el-titulo-de-la-conciliacion-se-guarda.md)): si llega sin él, la base pone la propuesta.
- **Todo es de la misma iglesia:** un movimiento, un rubro o una línea del reparto no apunta a algo de otra.
- **Lo que ya se usó no se borra** ([0021](0021-desactivar-no-cambia-lo-registrado.md)). Cuentan los movimientos del libro, las líneas de un reparto aunque estén en cero, las salidas de un fondo y los rubros que apuntan a él. Lo respaldan las llaves foráneas con `ON DELETE RESTRICT`. En un fondo, los movimientos son también los traslados que recibió, aunque ningún rubro apunte ya a él.

Aplica a: `prisma/migrations` y `src/server/treasury`.
