# Un formulario rechazado conserva lo escrito

Cuando el servidor rechaza un formulario, la persona encuentra lo que escribió y lo corrige. React no lo garantiza: reinicia el formulario cada vez que termina su acción, y cada campo vuelve a su valor por defecto. Con `useFormAction` la acción termina al enviar, antes de que el servidor conteste. Sin hacer nada, la pantalla muestra una opción y al guardar otra vez se envía otra.

Por eso el valor por defecto sigue siempre a lo elegido:

- **Texto:** campo controlado, con `value` y su estado.
- **Opciones y casillas:** `defaultChecked` con lo elegido, no `checked`. La excepción es la casilla «Anónimo» del diezmo: usa `checked` porque también se marca desde la lista de la búsqueda, y un `ref` le pone además `defaultChecked`, para que el reinicio tras un rechazo no la desmarque. El tipo del diálogo de miembro nuevo también usa `checked`, porque el diálogo no envía con la acción del formulario.
- **Listas:** el componente `Select` marca la opción elegida como la opción por defecto (`defaultSelected`) en cada dibujo. React no tiene una propiedad para eso, y `defaultValue` solo se lee la primera vez. Para que corra en cada dibujo, su `ref` es a propósito una función nueva cada vez: si se memoriza, el valor por defecto deja de seguir a lo elegido.

## Sin conexión

Cuando la petición falla, el formulario lo dice en español y conserva lo escrito: la pantalla no se cae. Lo hace `orOffline`, que envuelve la server action; una redirección, como la de una sesión terminada, no se trata como falta de conexión. Vale para los formularios de la conciliación, el Libro, los fondos y sus salidas, Cuentas, Miembros, ministerios, rubros, Equipo, la invitación y el aviso de privacidad. El reparto se guarda solo y avisa en su propia línea ([0045](0045-la-pantalla-vuelve-a-pedir-los-datos.md)). El nombre y la clave de Perfil avisan igual, sin tratar la redirección como un fallo. Entrar dice que no se pudo y devuelve el botón.

**Una petición que no llegó no es un rechazo.** `orOffline` la marca con `offline`. En Fondos y en Cuentas, un rechazo al desactivar vuelve a pedir la lista; una petición fallida no, porque sin conexión la lista se cambiaría por «No cargó». La pregunta de desactivar un fondo se queda, para repetirla, y la cuenta no ofrece trasladar la plata.

**Si el servidor no contesta a tiempo, tampoco se espera más** ([0070](0070-ningun-guardado-espera-sin-limite.md)). `orOffline` marca esa respuesta también con `expired`, y los formularios que no registran plata dicen «El servidor no respondió a tiempo. El cambio pudo quedar guardado: compruébelo antes de intentarlo de nuevo.»

**La invitación envuelve su server action solo después de hidratar.** Antes va la server action tal cual, para que el formulario se pueda enviar sin JavaScript ([0058](0058-la-clave-nunca-va-en-la-direccion.md)).

**Al cerrar la conciliación no se afirma que no se cerró.** El servidor puede haberla cerrado y haberse perdido solo la respuesta, y un cierre no se deshace: el aviso dice que no se sabe y pide recargar.

**Los que registran plata tampoco afirman que no se guardó:** el sobre, la ofrenda en efectivo (al anotarla y al corregirla), la transferencia del conteo, el ingreso, el gasto, el traslado entre cuentas y la salida de un fondo. En todos, repetir el envío desde el mismo formulario no registra la plata dos veces ([0061](0061-repetir-un-envio-no-registra-dos-veces.md)), y por eso dicen «No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.»

Los demás, si la petición falló, dicen que no se guardó (o no se abrió, creó, borró o anuló) aunque en ese caso puede haber quedado: repetirlos no crea nada dos veces. La plata real, el efectivo contado y los saldos iniciales reemplazan lo que había. Corregir, renombrar, activar o desactivar deja lo mismo. Un segundo envío para borrar, anular o abrir se rechaza, igual que crear otro fondo, cuenta, miembro, ministerio o rubro con el mismo nombre, invitar el mismo correo o usar otra vez una invitación. Aceptar de nuevo el aviso de privacidad no escribe nada. «Enviar otra vez» una invitación hace un enlace nuevo y anula el anterior, así que repetirlo solo cambia cuál sirve.

Aplica a: `src/components/ui/select.tsx`, `src/app/(app)/or-offline.ts` y todo formulario de `src/app`.
