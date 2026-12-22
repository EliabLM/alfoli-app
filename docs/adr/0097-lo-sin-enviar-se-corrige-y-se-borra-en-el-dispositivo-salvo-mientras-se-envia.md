# Lo Sin enviar se corrige y se borra en el dispositivo, salvo lo que va en el envío en curso

El [0094](0094-lo-sin-enviar-vive-junto-a-la-copia-y-se-envia-uno-por-uno.md) deja lo Sin enviar en el dispositivo y dice cómo se corrige y se descarta lo rechazado. Este dice lo mismo para lo que **espera** ([#439](https://github.com/EliabLM/alfoli-app/issues/439), spec [#435](https://github.com/EliabLM/alfoli-app/issues/435)), y qué pasa cuando el envío ya empezó.

## Decisión

- **Lo que espera se corrige y se borra en `/sin-enviar`, sin red, para los cuatro tipos** (`INCOME`, `EXPENSE`, `ACCOUNT_TRANSFER`, `OUTFLOW`). La lista «Por enviar (n)» sale en el orden en que se hizo, numerada, con Corregir y Borrar. Usa lo mismo que lo rechazado: `correctUnsent` (vuelve a planear con el dominio, conserva el identificador de envío y su lugar) y `discardUnsent`, por `UnsentProvider.correct` y `discard`, con las hojas `CorrectUnsentSheet` y `DiscardUnsentSheet` y otro texto (`Corregir el registro` / `Guardar cambios` y `¿Borrar este registro?` / `Borrar`). Las cifras salen de lo que hay en la lista, así que corregir las cambia y borrar las quita sin más código; lo borrado no se envía porque ya no está.
- **Lo que va en el envío en curso no se toca.** Al empezar a enviar, el proveedor guarda el lote (`Sending.batch`, los elementos que esperan en ese momento, en orden) y lo que contiene queda bloqueado hasta que el envío termina: `correct` responde `Se está enviando: espere a que termine.` y no cambia nada, y `discard` devuelve `false` y no borra nada. La lista, mientras tanto, no muestra Corregir ni Borrar y dice por fila Enviado, Enviando… o En espera. Lo rechazado, que no va en el lote, se sigue corrigiendo o descartando con el envío en curso. Al terminar o fallar el envío el bloqueo se levanta, y lo que falló vuelve a «Por enviar».
- **La lista se abre sin red desde la barra.** Sin conexión, «N sin enviar» de `ConnectionBar` es un enlace a `/sin-enviar`; así se llega desde cualquier pantalla, también en el celular. La lista no dice «Nada sin enviar» hasta que el dispositivo responde qué guarda (`useUnsentReady`), para no afirmarlo en el instante de abrir.
- **Por qué bloquear en vez de dejar corregir lo que aún no se envió:** el envío trabaja con el lote que tomó al empezar, no relee la lista. Una corrección hecha en medio se guardaría en el dispositivo pero no viajaría, y al llegar la respuesta el elemento se quitaría de la lista como enviado: la corrección se perdería sin avisar. Un borrado en medio no frenaría el envío de lo borrado. Con el bloqueo, lo que se envía es siempre lo que se veía en la lista.

## Límite conocido

Corregir conserva el identificador de envío, y el servidor devuelve lo ya guardado cuando recibe uno repetido ([0061](0061-repetir-un-envio-no-registra-dos-veces.md)). Si un envío llegó al servidor pero la respuesta no volvió (la red se cortó justo ahí), el elemento sigue en la lista; si se corrige antes de que el reintento lo confirme, el servidor responde «ya estaba» con lo primero que guardó y la corrección no se aplica. El tesorero lo ve en el Libro y lo arregla con Editar, con red, porque ya es un movimiento enviado. No se cambia el identificador al corregir porque dejaría un duplicado si el primero sí había llegado.

## Considered Options

- **Dejar corregir y borrar durante el envío:** puede perder la corrección o borrar algo que ya se guardó en el servidor, sin que el tesorero lo sepa.
- **Releer la lista antes de cada envío:** cubre el borrado y la corrección de lo que aún no sale, pero no de lo que ya salió, y deja que el contenido cambie entre el aviso en pantalla y el envío.
- **Pausar el envío al abrir una hoja:** un tesorero con una hoja abierta frenaría todo lo que sigue.
- **Elegida:** bloquear lo que va en el lote y mostrar su estado fila por fila.

Aplica a: `src/app/(app)/offline/unsent.tsx`, `src/app/(app)/offline/unsent-list.tsx`, `src/app/(app)/offline/connection-bar.tsx`, `src/app/(app)/sin-enviar` y `src/domain/unsent.ts`.
