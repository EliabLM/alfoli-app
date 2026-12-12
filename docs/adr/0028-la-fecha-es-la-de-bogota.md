# La fecha es la de Bogotá

En v1 todas las iglesias usan `America/Bogota`. «Hoy», la fecha de la reunión y las horas que se muestran salen de esa zona, no de la del servidor. A las 9 p. m. del 6-dic en Bogotá, en UTC ya es 7-dic, y un movimiento registrado a esa hora quedaría con la fecha del día siguiente.

Las pruebas unitarias corren con `TZ=UTC` para comprobar que la zona del servidor no influye.

Aplica a: `src/domain/time.ts`, `vitest.config.ts` y todo lo que muestra o propone una fecha.
