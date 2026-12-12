# Un formulario rechazado conserva lo escrito

Cuando el servidor rechaza un formulario, la persona encuentra lo que escribió y lo corrige. React no lo garantiza: reinicia el formulario cada vez que termina su acción, también cuando el servidor rechazó los datos, y cada campo vuelve a su valor por defecto. Sin hacer nada, la pantalla muestra una opción y al guardar otra vez se envía otra.

Por eso el valor por defecto sigue siempre a lo elegido:

- **Texto:** campo controlado, con `value` y su estado.
- **Opciones y casillas:** `defaultChecked` con lo elegido, no `checked`. La excepción es la casilla «Anónimo» del diezmo: usa `checked` porque también se marca desde la lista de la búsqueda, y un `ref` le pone además `defaultChecked`, para que el reinicio tras un rechazo no la desmarque. El tipo del diálogo de miembro nuevo y la casilla del aviso de privacidad también usan `checked`: el diálogo no envía con la acción del formulario, y la del aviso no devuelve rechazos.
- **Listas:** el componente `Select` marca la opción elegida como la opción por defecto (`defaultSelected`) en cada dibujo. React no tiene una propiedad para eso, y `defaultValue` solo se lee la primera vez. Para que corra en cada dibujo, su `ref` es a propósito una función nueva cada vez: si se memoriza, el valor por defecto deja de seguir a lo elegido.

## Sin conexión

En la conciliación y en el Libro, cuando la petición falla, el formulario lo dice en español y conserva lo escrito: la pantalla no se cae. Lo hace `orOffline`, que envuelve la server action; una redirección, como la de una sesión terminada, no se trata como falta de conexión. Vale para el conteo, la plata real, los saldos iniciales, abrir, cerrar, «Crear fondo» desde el reparto y para registrar, trasladar entre cuentas, corregir, borrar y anular un movimiento. El reparto se guarda solo y avisa en su propia línea ([0045](0045-la-pantalla-vuelve-a-pedir-los-datos.md)). El nombre y la clave de Perfil avisan igual, y tampoco tratan la redirección como un fallo.

**Al cerrar la conciliación no se afirma que no se cerró.** El servidor puede haberla cerrado y haberse perdido solo la respuesta, y un cierre no se deshace: el aviso dice que no se sabe y pide recargar.

**Los que registran plata tampoco afirman que no se guardó:** el sobre, la ofrenda en efectivo (al anotarla y al corregirla), la transferencia del conteo, el ingreso, el gasto y el traslado entre cuentas. Dicen «No sabemos si se guardó. Cuando vuelva la conexión, revise si ya aparece antes de repetirlo.» Repetir el envío desde el mismo formulario no registra la plata dos veces; si se cierra y se vuelve a abrir, sí ([0061](0061-repetir-un-envio-no-registra-dos-veces.md)).

Los demás dicen «No se guardó» (o no se abrió, creó, borró o anuló) aunque en ese caso puede haber quedado: repetirlos no duplica nada. La plata real, el efectivo contado y los saldos iniciales reemplazan lo que había; corregir un movimiento escribe el mismo de nuevo; y un segundo envío para borrar, anular, abrir o crear un fondo se rechaza.

Los formularios de Fondos, Cuentas, Miembros, los catálogos y Equipo no usan `orOffline` ([#302](https://github.com/EliabLM/alfoli-app/issues/302)).

Aplica a: `src/components/ui/select.tsx`, `src/app/(app)/or-offline.ts` y todo formulario de `src/app`.
