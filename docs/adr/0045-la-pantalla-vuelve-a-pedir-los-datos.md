# La pantalla vuelve a pedir los datos después de escribir

El Libro y la conciliación guardan lo que muestran como estado de la pantalla. Las server actions que escriben movimientos, la plata real, el efectivo contado, los saldos iniciales y el reparto no revalidan la ruta. Después de guardar, la pantalla pide los datos otra vez al servidor. Dos casos no:

- **El reparto:** sus líneas viven en la pantalla, se guardan solas y guardarlas no vuelve a pedir nada.
- **Corregir, borrar y anular un movimiento:** se hacen en otra pantalla, que al terminar vuelve a la anterior, y esa carga de nuevo.

La razón es que el Libro tiene un estado de carga. Al refrescar la ruta (`revalidatePath` o `router.refresh`), el refresco pasaba por su límite de Suspense y dejaba el panel pegado en «Guardando…» o sin el movimiento nuevo. La conciliación hace lo mismo que el Libro. Abrir y cerrar una conciliación sí refrescan la ruta, y la pantalla toma lo que llega.

**Next también manda la página entera si la acción escribe una cookie,** aunque no revalide: pasa cuando Better Auth renueva la sesión, que es a lo sumo una vez al día. Por eso ningún formulario espera la página para devolver el botón ([0070](0070-ningun-guardado-espera-sin-limite.md)), salvo los de ministerios y rubros, y los de abrir y cerrar la conciliación, que muestran lo guardado con esa página y la esperan hasta 5 segundos.

**Miembros, Cuentas y la lista de Fondos hacen lo mismo,** por la misma razón: tienen estado de carga, sus server actions no revalidan y la lista es estado de la pantalla. El Libro del fondo tampoco revalida, porque su lista va por páginas ([0062](0062-las-listas-largas-van-por-paginas.md)). Si el servidor rechaza desactivar una cuenta o un fondo, también vuelven a pedir los datos, porque el saldo que se ve puede no ser ya el del libro.

Como la pantalla puede haber cambiado cuando llega la respuesta, lo que dice el aviso se toma de lo que se pidió: la cuenta que ya pasó a la otra lista, la salida que se estaba corrigiendo o el rubro que se borró.

De ahí salen estos cuidados:

- **La conciliación vuelve a pedir todo cuando aparece.** Al volver de otra pantalla, Next puede pintar lo que dibujó la última vez sin preguntar al servidor, porque la precarga del menú lo guarda cuando la ruta no tiene estado de carga.
- **También cuando se vuelve a su pestaña.** Los movimientos se registran solo en el Libro ([0069](0069-la-conciliacion-no-registra-movimientos.md)), que puede estar en otra pestaña, y al volver los totales ya lo incluyen. Es la misma recarga de después de guardar: no toca lo que se esté escribiendo, y si falla, vale la regla de [0046](0046-sin-las-cifras-nuevas-no-se-muestran-las-de-antes.md).
- **En la conciliación, los formularios que guardan lo que muestran se ponen al día con lo que llega.** Las líneas del reparto, mientras la persona no las haya cambiado; desde su primer cambio quedan las suyas. En la plata real y los saldos iniciales, campo por campo: el que no se ha tocado muestra lo guardado y el que se tocó conserva lo escrito.
- **Hasta que el servidor conteste por primera vez, no se guarda sobre lo pintado.** El reparto no se puede editar, porque guarda solo todas sus líneas, y los botones de guardar de la plata real y de los saldos iniciales están desactivados; en esos dos sí se puede escribir. Si la pantalla llega otra vez desde el servidor antes de esa respuesta, también cuenta como contestado.
- **Cerrar o recargar la pestaña con el reparto sin guardar pide confirmación,** con el aviso del navegador, desde el primer cambio hasta que el servidor confirme el último, también si el guardado falló. Moverse dentro de la app no pregunta: lo que está en espera o en cola se sigue guardando, y el aviso sigue puesto hasta que esos guardados terminen. El navegador del celular puede no mostrar el aviso.
- **Un reparto que no se pudo guardar se conserva mientras la app siga abierta,** también si falla después de salir de la pantalla. Se guarda en memoria, en el layout de la app, atado a la iglesia, la persona y la conciliación, y el aviso de cerrar la pestaña sigue puesto. Al volver, cuando el servidor conteste:
  - Si no hay nada guardado, o lo guardado es lo que había antes del cambio o algo que la misma pantalla envió, el reparto muestra el cambio, dice que no se guardó y ofrece «Intentar de nuevo». No se guarda solo.
  - Si ya tiene el cambio, se suelta sin decir nada.
  - Si tiene otro reparto guardado, o ya se escribió encima al volver, no se pisa: se avisa que el cambio no se guardó.
  - Si esa conciliación ya se cerró, se suelta y la pantalla lo dice.

  Con el cambio de vuelta en la pantalla, la conciliación no se cierra sin intentar guardarlo primero. Cerrar sesión lo borra sin avisar, igual que cerrar o recargar la pestaña si la persona lo confirma.
- **El panel de registro envuelve todo el Libro,** para que siga abierto y montado mientras los datos se cargan otra vez, aunque desaparezca el botón que lo abrió.
- **Los miembros creados mientras se registra se guardan para toda la app,** porque cada pantalla recibe su catálogo del servidor y la búsqueda que creó uno puede cerrarse.
- **Un fondo creado desde el reparto** espera a que la conciliación vuelva con su rubro, y ahí se agrega su línea.
- **El estado de carga del Libro vive en el grupo `(book)`,** para que cubra solo el Libro y no las pantallas que cuelgan de él, como la de editar un movimiento.

Aplica a: `src/app/(app)/libro`, `src/app/(app)/conciliacion`, `src/app/(app)/miembros`, `src/app/(app)/cuentas`, `src/app/(app)/fondos`, `src/app/(app)/rubros` y `src/app/(app)/layout.tsx`.
