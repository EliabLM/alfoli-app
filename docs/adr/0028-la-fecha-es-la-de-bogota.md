# La fecha es la de Bogotá

En v1 todas las iglesias usan `America/Bogota`. «Hoy», la fecha de la reunión y las horas que se muestran salen de esa zona, no de la del servidor. A las 9 p. m. del 6-dic en Bogotá, en UTC ya es 7-dic, y un movimiento registrado a esa hora quedaría con la fecha del día siguiente.

La fecha de un movimiento, de una salida, de una quincena o de una reunión es un día, sin hora. La base la guarda en una columna `DATE`, que Prisma devuelve como la medianoche UTC de ese día. Por eso se lee y se escribe en UTC (`dateOnly`, `T00:00:00Z`) y se maneja como texto `AAAA-MM-DD`: leída con la zona de Bogotá, saldría el día anterior.

Para filtrar instantes por día, `startOfDay` toma la medianoche de Bogotá con `-05:00` fijo, porque Colombia no cambia de hora.

La sesión con la base va siempre en UTC (`createDb`). El adaptador de Prisma manda y lee las horas sin zona, como si fueran UTC: con la base configurada en otra zona, las horas salen corridas y un filtro por fechas toma otros días.

Las pruebas unitarias corren con `TZ=UTC` para comprobar que la zona del servidor no influye.

Aplica a: `src/domain/time.ts`, `src/server/db.ts`, `src/server/treasury`, `vitest.config.ts` y todo lo que muestra o propone una fecha.
