# Lo Sin enviar vive junto a la Copia guardada y se envía uno por uno con su identificador de envío

El [0092](0092-sin-conexion-se-registra-y-se-concilia-en-el-dispositivo.md) dice qué se hace sin red y el [0093](0093-la-copia-guardada-vive-en-indexeddb-y-el-service-worker-solo-guarda-la-app.md), dónde vive la copia. Este dice dónde queda lo **Sin enviar**, cómo suma a las cifras y cómo llega al servidor ([#437](https://github.com/EliabLM/alfoli-app/issues/437), primero con los ingresos), para que los tickets siguientes del spec [#435](https://github.com/EliabLM/alfoli-app/issues/435) agreguen gastos, traslados, salidas, miembros y la conciliación por el mismo camino.

## Decisión

- **Lo Sin enviar vive en la misma base `alfoli-copia`, en el almacén `sin-enviar`,** con una lista ordenada por dueño, `<iglesia>:<usuario>` (`unsent-store.ts`). Escribir la copia de otro dueño no lo toca: lo de una persona espera a que esa misma persona vuelva a entrar, y nunca se envía con otra sesión, porque solo lo lee y lo envía `UnsentProvider` con el dueño de la sesión. Subir de versión la base (`COPY_SCHEMA`) rehace las copias y deja este almacén como estaba. Cerrar sesión borra la base entera, como dice el 0093, hasta que #445 pida confirmarlo; apagar el flag borra solo las copias si queda algo sin enviar.
- **Cada elemento es lo que se mandará y lo que suma, juntos:** `Unsent` (el `kind`, el identificador de envío del [0061](0061-repetir-un-envio-no-registra-dos-veces.md), la hora del dispositivo `deviceAt`, la versión de la app y los campos del formulario como texto) y el `Entry` que el dominio armó con ellos al registrar (`planUnsent`, que usa `planIncome`, la misma regla del servidor). El id de ese `Entry` es el identificador de envío. Lo rechazado guarda `errors` y se queda.
- **Las cifras sin red salen del dominio, no de la pantalla.** `bookWithUnsent` pone lo Sin enviar sobre el Libro de la copia (filas marcadas `unsent`, saldo de cada fila, saldos por cuenta, total, cuentas en negativo y el diezmo de la quincena) y `homeWithUnsent`, sobre el Inicio. Las pruebas comparan cada cifra con la que da el servidor con los mismos movimientos ya guardados. El saldo de una fila Sin enviar se cuenta desde el total hacia atrás: sale exacto mientras toda fila guardada posterior esté en la copia, que es lo normal, porque la copia tiene todos los pendientes.
- **El Libro lee de la copia mientras haya red cortada o algo sin enviar** (`useUnsentLedger`); al vaciarse la lista vuelve a pedir al servidor. El Inicio suma lo Sin enviar a lo que trae (`HomeFigures`), con red o sin ella.
- **Se envía uno por uno, en el orden en que se hizo, con el mismo identificador** (`sendUnsentAction` → `receiveUnsent`). El servicio pide el flag y llama al registro de hoy (`recordIncome`) con sus reglas y bloqueos ([0036](0036-los-cambios-a-la-vez-se-ordenan-en-la-base.md)): un envío repetido devuelve lo guardado y no duplica. Un rechazo vuelve como respuesta con su motivo, no como error; lo que no contesta deja todo en la lista y se reintenta al volver la red o a los 30 s. Lo que la versión de hoy no sabe leer se rechaza con «La app se actualizó: revise y envíe otra vez».
- **La Bitácora guarda la hora del dispositivo en `audit_logs.device_at`,** opcional. `asTreasurer` la recibe y la pone en cada registro de esa transacción; la hora de guardado sigue en `created_at`. La pantalla lee «Registrado sin conexión a las 9:40 a. m., enviado a las 12:15 p. m.» (`offlineNote`). El autor es el de la sesión que envía.
- **El service worker no cambia de versión mientras haya algo sin enviar** en el dispositivo: la página no le pide tomar el control; lo hará en la siguiente carga con la lista vacía.

Para sumar otro tipo de Sin enviar: un `kind` nuevo en `Unsent`, su caso en `planUnsent` y en `receiveUnsent` (que llama al servicio de hoy de ese tipo, con `recorded`), y su prueba de cifras contra el servidor en `unsent.test.ts`.

## Considered Options

- **Un almacén aparte para lo Sin enviar, fuera de `alfoli-copia`:** dos bases que borrar al cerrar sesión y que abrir en cada pantalla, sin ganar nada.
- **Guardar solo el formulario y volver a armar el `Entry` en cada pantalla:** el Inicio sin red no tiene los catálogos; guardarlo una vez al registrar basta, y el servidor vuelve a revisar todo al recibirlo.
- **Enviar todo en una sola petición:** un rechazo frenaría lo demás, y el registro de hoy ya resuelve uno.
- **Una columna de la hora del dispositivo en `entries`:** la hora es de lo que pasó, y eso es de la Bitácora; `entries` no cambia.
- **Elegida:** la lista por dueño en `alfoli-copia`, cifras del dominio, un envío por elemento con su identificador y la hora en la Bitácora.

Aplica a: `src/domain/unsent.ts`, `src/domain/audit.ts`, `src/server/treasury/unsent.ts`, `src/server/treasury/context.ts`, `src/server/audit.ts`, `src/app/(app)/offline`, `src/app/(app)/libro`, `src/app/(app)/(home)`, `src/app/(app)/bitacora` y `prisma/`.
