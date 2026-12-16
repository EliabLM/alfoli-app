# Repetir un envío no registra la plata dos veces

Si el servidor guarda y la respuesta se pierde, la persona no sabe si quedó y lo manda otra vez. Por eso cada formulario que registra plata crea un identificador de envío y lo manda con los datos: el sobre, la ofrenda en efectivo, la transferencia del conteo, el ingreso, el gasto, el traslado entre cuentas y la salida de un fondo apartado.

- **En la pantalla** (`useSendOnce`), el identificador nace con el primer envío, se conserva mientras no haya respuesta y cambia al guardar o al recibir un rechazo. Una espera vencida ([0070](0070-ningun-guardado-espera-sin-limite.md)) es no tener respuesta, y si la respuesta llega después, tampoco lo cambia: el reintento siempre es el mismo envío. Dos registros iguales hechos a propósito, uno después de otro, llevan identificadores distintos y quedan los dos.
- **En la base**, `submissions` lo guarda, con clave primaria por iglesia, en la misma transacción que el movimiento (o la salida) y su registro en la bitácora ([0034](0034-cada-cambio-se-guarda-con-su-bitacora.md)). Si algo falla, no queda ninguno y el identificador sigue libre.
- **La repetición la decide la clave primaria, no una consulta previa.** El servicio inserta el identificador antes de leer o bloquear nada, con `ON CONFLICT DO NOTHING`: de dos peticiones iguales a la vez, la segunda espera a la primera y recibe lo que ella guardó.
- **Con los mismos datos** devuelve lo guardado, aunque mientras tanto se haya cerrado la conciliación o desactivado algo. **Con datos distintos**, o si el movimiento ya se borró, no registra nada, avisa que el envío anterior sí quedó y la pantalla vuelve a pedir los datos.
- **La salida se guarda en `fund_entries`**, no en `entries`: ahí se busca lo guardado. El fondo es parte de sus datos.
- **De los datos se guarda un resumen SHA-256**, no una copia: sirve para compararlos y no repite nombres ni montos.
- **El identificador de un movimiento borrado sigue usado.** Por eso es una tabla aparte y no una columna de `entries` ni de `fund_entries`, y `entry_id`, que apunta a una fila de cualquiera de las dos, no lleva llave foránea. El rol de la app no la cambia ni la borra.

## Hasta dónde llega

El identificador vive en el formulario abierto. Si se cierra el panel, se sale del libro del fondo o se recarga la página, el formulario nuevo trae otro y repetir sí duplica: el aviso sigue pidiendo revisar antes. En el caso contrario, un segundo registro igual desde el mismo formulario, después de un envío sin respuesta, cuenta como la repetición.

Un envío sin identificador, como el de una página de la versión anterior durante el despliegue, se registra como antes.

Aplica a: `src/domain/submission.ts`, `src/server/treasury`, `src/app/(app)/use-send-once.ts` y los formularios de `src/app/(app)/libro`, `src/app/(app)/conciliacion` y `src/app/(app)/fondos`.
