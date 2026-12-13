# Los cambios a la vez se ordenan en la base de datos

Dos pestañas, o dos personas, pueden tocar lo mismo al mismo tiempo. Donde un cruce dañaría las cifras, el servicio bloquea una fila hasta que termina la transacción, para que lo que leyó siga siendo cierto cuando guarda:

- **La conciliación** (`lockReconciliation`): la bloquean el cierre, el conteo, la plata real, el efectivo contado, el reparto y los saldos iniciales. Nada de eso entra en una que se está cerrando, y un segundo cierre espera y la encuentra cerrada.
- **El fondo** (`lockFund`): mientras dura el bloqueo no cambian su saldo ni si está activo. Lo usan desactivarlo o reactivarlo, sus salidas, los saldos iniciales y la corrección, el borrado y la anulación de un movimiento suyo en el Libro.
- **La cuenta** (`lockAccount`), al desactivarla o reactivarla: su saldo se suma después de bloquearla.
- **El usuario,** al cambiar su nombre: de dos cambios a la vez, cada registro dice el nombre que de verdad reemplazó.

## Quien mueve plata retiene dónde cae

Antes de leer los catálogos, la operación bloquea en modo compartido (`FOR SHARE`) lo que puede desactivarse mientras tanto. Si guarda primero, quien desactiva espera, suma el saldo y se rechaza. Si desactiva primero, la operación espera, lee que está desactivada y rechaza lo que se elige de nuevo o movería su saldo ([0021](0021-desactivar-no-cambia-lo-registrado.md)).

| Operación | Cuentas que retiene | Fondos apartados que retiene |
| --- | --- | --- |
| Ingreso, gasto y transferencia del conteo | la elegida | ninguno: van al General |
| Traslado entre cuentas | las dos | ninguno: es del General |
| Saldos iniciales | las de sus líneas | los de sus líneas (`lockFund`) |
| Corregir un movimiento | la que tenía y la elegida | los que tenía y el elegido (`lockFund`) |
| Borrar o anular un movimiento | las suyas | los suyos (`lockFund`) |
| Cierre | todas | todos (`shareSetAsideFunds`) |
| Salida de un fondo apartado | ninguna: no toca cuentas | el suyo (`lockFund`) |

El sobre y el efectivo suelto, con su corrección y su borrado, solo tocan Efectivo, que no se desactiva. Guardar el reparto no mueve plata: el cierre vuelve a mirar el fondo de cada traslado.

El saldo de una cuenta o de un fondo apartado desactivados no cambia, ni a la vez ni una operación después de otra: corregir, borrar o anular un movimiento, guardar un saldo inicial y cerrar un reparto se rechazan si lo moverían.

Los bloqueos compartidos no se esperan entre sí, así que dos movimientos del General no esperan uno por otro. El rol de la app no necesita un permiso nuevo: `FOR SHARE` pide `UPDATE`, que ya tiene sobre `funds` y `money_accounts`.

**Para no quedarse esperando el uno al otro,** se bloquea en este orden: el envío ([0061](0061-repetir-un-envio-no-registra-dos-veces.md)), la conciliación, los fondos en el orden de sus ids y las cuentas en el de los suyos. Quien desactiva toma un solo bloqueo de estos.

`lockSetAsideFunds` y `shareSetAsideFunds` **nunca bloquean el fondo General.** No se desactiva, y bloquearlo frenaría las demás escrituras.

## Cambiar un catálogo guarda solo lo que cambia

Cambiar el nombre no bloquea. En fondos, cuentas, ministerios, rubros y miembros, cada cambio escribe solo las columnas que cambia, así que no devuelve a activo lo que otro acaba de desactivar. La bitácora toma el estado de la fila ya guardada.

## Cuando lo decide un índice único

Para lo que solo puede existir una vez no hace falta un bloqueo: la base deja pasar al primero y rechaza al segundo. El servicio convierte ese rechazo en un mensaje claro. Así funcionan los nombres de los catálogos y de los miembros ([0025](0025-un-nombre-no-se-repite-por-mayusculas-o-tildes.md)), la única conciliación abierta, la única anulación de un movimiento, el saldo inicial por fondo y cuenta y la invitación pendiente. Aceptar dos veces el aviso de privacidad tampoco falla: queda un solo registro.

Aplica a: `src/server/treasury`, `src/server/profile.ts` y `src/server/privacy.ts`.
