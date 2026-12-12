# Los cambios a la vez se ordenan en la base de datos

Dos pestañas, o dos personas, pueden tocar lo mismo al mismo tiempo. Donde un cruce dañaría las cifras, el servicio bloquea una fila hasta que termina la transacción, para que lo que leyó siga siendo cierto cuando guarda:

- **La conciliación** (`lockReconciliation`): la bloquean el cierre, el conteo, la plata real, el efectivo contado, el reparto y los saldos iniciales. Nada de eso entra en una que se está cerrando, y un segundo cierre espera y la encuentra cerrada.
- **El fondo** (`lockFund`): mientras dura el bloqueo no cambian su saldo ni si está activo. Lo usan desactivarlo o reactivarlo, sus salidas, los saldos iniciales y la corrección, el borrado y la anulación de un movimiento viejo suyo en el Libro.
- **La cuenta** (`lockAccount`), al desactivarla o reactivarla: su saldo se suma después de bloquearla.
- **El usuario,** al cambiar su nombre: de dos cambios a la vez, cada registro dice el nombre que de verdad reemplazó.

Un movimiento que ya se insertó retiene su fondo y su cuenta por la llave foránea, sin bloqueo propio: quien los desactiva espera y lo suma.

**Lo que falta (#274).** Al revés no hay protección. Si un movimiento nuevo o el cierre leyeron la cuenta o el fondo activos y otro los desactiva antes de que guarden, la plata entra igual. Cambiar el nombre de un fondo tampoco bloquea: si se cruza con su desactivación, lo deja activo.

`lockSetAsideFunds` tiene dos cuidados que no se deben quitar:

- **Nunca bloquea el fondo General.** No se desactiva, y bloquearlo frenaría todas las demás escrituras.
- **Bloquea en el orden de los ids,** para que dos cambios sobre los mismos fondos no se queden esperando el uno al otro.

## Cuando lo decide un índice único

Para lo que solo puede existir una vez no hace falta un bloqueo: la base deja pasar al primero y rechaza al segundo. El servicio convierte ese rechazo en un mensaje claro. Así funcionan los nombres de los catálogos y de los miembros ([0025](0025-un-nombre-no-se-repite-por-mayusculas-o-tildes.md)), la única conciliación abierta, la única anulación de un movimiento, el saldo inicial por fondo y cuenta y la invitación pendiente. Aceptar dos veces el aviso de privacidad tampoco falla: queda un solo registro.

Aplica a: `src/server/treasury`, `src/server/profile.ts` y `src/server/privacy.ts`.
