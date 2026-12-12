# Una migración que cambia datos se prueba con los datos de antes

Toda migración nueva que cambie datos lleva su prueba de integración, con datos inventados como los dejaba la app de antes. Algunas de las que ya hay no la tienen, como `entry_member` y `entry_accounts`. La prueba comprueba qué cambia y qué debe quedar igual, como las cifras de las actas cerradas.

Hay dos formas:

- **Volver a correrla en la base de pruebas,** cuando se puede repetir sobre el esquema de hoy. La prueba arma las filas viejas, y si cambió una tabla la deja como la dejan las migraciones, aunque falle.
- **En una base propia,** cuando necesita el esquema de antes. Se construye con las migraciones anteriores, se llena como lo hacía la app de entonces y se aplica la migración. Después se aplican también las que siguieron, porque la app de hoy lee con sus tablas.

La base propia tiene tres detalles que parecen sobrar:

- Cada migración corre en su propia conexión: una que falla deja abierta su transacción.
- Antes de borrar la base se cierran todas las conexiones. No se puede borrar con alguna abierta, y el dueño no puede cerrar las del rol de la app.
- Se crea a mano una tabla `_prisma_migrations`, porque la primera migración le quita los permisos y fallaría si no existe.

## Una migración que no se deshace comprueba antes

Las dos que borraron datos revisan primero que no se pierda nada. La que juntó los fondos en el General no corre si quedaría un saldo inicial anulado por sumar o un movimiento por fuera. La que quitó el medio no corre si algún movimiento o alguna plata real no tiene su cuenta, porque borraría la única copia. Cuando se niega, no cambia nada.

Aplica a: las pruebas `src/server/*-migration.int.test.ts`, `src/server/money-accounts.int.test.ts`, `src/server/members.int.test.ts` y `prisma/migrations`.
