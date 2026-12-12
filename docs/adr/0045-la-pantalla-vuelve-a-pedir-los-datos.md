# La pantalla vuelve a pedir los datos después de escribir

El Libro y la conciliación guardan lo que muestran como estado de la pantalla. Las server actions que escriben movimientos, el conteo, la plata real, el efectivo contado, los saldos iniciales y el reparto no revalidan la ruta. Después de guardar, la pantalla pide los datos otra vez al servidor. Dos casos no:

- **El reparto:** sus líneas viven en la pantalla, se guardan solas y guardarlas no vuelve a pedir nada.
- **Corregir, borrar y anular un movimiento:** se hacen en otra pantalla, que al terminar vuelve a la anterior, y esa carga de nuevo.

La razón es que el Libro tiene un estado de carga. Al refrescar la ruta (`revalidatePath` o `router.refresh`), el refresco pasaba por su límite de Suspense y dejaba el panel pegado en «Guardando…» o sin el movimiento nuevo. La conciliación hace lo mismo que el Libro. Abrir y cerrar una conciliación sí refrescan la ruta, y la pantalla toma lo que llega.

**Miembros, Cuentas y la lista de Fondos hacen lo mismo,** por la misma razón: tienen estado de carga, sus server actions no revalidan y la lista es estado de la pantalla. Si el servidor rechaza desactivar una cuenta o un fondo, también vuelven a pedir los datos, porque el saldo que se ve puede no ser ya el del libro.

Como la pantalla puede haber cambiado cuando llega la respuesta, lo que dice el aviso se toma de lo que se pidió: la cuenta que ya pasó a la otra lista, la salida que se estaba corrigiendo o el rubro que se borró.

De ahí salen estos cuidados:

- **La conciliación vuelve a pedir todo cuando aparece.** Al volver de otra pantalla, Next puede pintar lo que dibujó la última vez sin preguntar al servidor, porque la precarga del menú lo guarda cuando la ruta no tiene estado de carga. Aun así, el reparto, la plata real y los saldos iniciales pueden quedarse con los datos viejos ([#280](https://github.com/EliabLM/alfoli-app/issues/280)).
- **El panel de registro envuelve toda la página,** para que siga abierto y montado mientras los datos se cargan otra vez, aunque desaparezca el botón que lo abrió.
- **Los miembros creados mientras se registra se guardan para toda la app,** porque cada pantalla recibe su catálogo del servidor y la búsqueda que creó uno puede cerrarse.
- **Un fondo creado desde el reparto** espera a que la conciliación vuelva con su rubro, y ahí se agrega su línea.
- **El estado de carga del Libro vive en el grupo `(book)`,** para que cubra solo el Libro y no las pantallas que cuelgan de él, como la de editar un movimiento.

Aplica a: `src/app/(app)/libro`, `src/app/(app)/conciliacion`, `src/app/(app)/miembros`, `src/app/(app)/cuentas`, `src/app/(app)/fondos`, `src/app/(app)/rubros` y `src/app/(app)/layout.tsx`.
