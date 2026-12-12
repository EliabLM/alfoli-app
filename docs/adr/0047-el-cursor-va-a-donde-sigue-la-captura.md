# El cursor va a donde sigue la captura

En la reunión se anota un diezmo detrás de otro, con el teclado o con el dedo. La pantalla deja el cursor en lo que sigue.

**La búsqueda del miembro:**

- Las flechas recorren las coincidencias, Enter elige la marcada y Escape cierra la lista. Ninguna de esas teclas llega al navegador: Enter guardaría el formulario y Escape borraría el texto. El cursor no sale de la búsqueda, y las flechas son la forma de llegar a una opción con el teclado.
- «Diezmo anónimo» es la primera opción y la marcada antes de escribir. Al escribir se marca la primera coincidencia o, si no hay ninguna y se puede crear, «Crear»; nunca la anónima.
- Al quitar el miembro elegido, la búsqueda vacía recibe el cursor.
- Escape sobre la lista abierta cierra la lista y no el panel, y sobre el diálogo de miembro nuevo, solo el diálogo.
- La ayuda de las teclas, en el conteo, sale solo desde `md`, donde hay teclado.

**Lo que sigue:**

- Al elegir el miembro o marcar anónimo, el cursor pasa al monto dentro del mismo toque o la misma tecla, para que el celular abra el teclado numérico.
- En el panel, después de un diezmo sigue el siguiente: el fondo, la cuenta y la fecha se quedan, y la búsqueda vacía recibe el cursor. Cada guardado cuenta una sola vez, aunque se vaya a Gasto y se vuelva.
- En el conteo, guardar un sobre o una transferencia deja el formulario listo para el siguiente. Una ofrenda por transferencia no tiene búsqueda, y el cursor vuelve a su concepto. Enter en el concepto pasa al monto.

**En el celular:**

- En el formulario de movimientos, un rechazo del servidor queda debajo de los campos, tapado por el pie del panel: cada rechazo nuevo se trae a la vista. En el computador la pantalla no se mueve.
- Al recibir el cursor, la búsqueda se desplaza a la vista: debajo de algo fijo el navegador la da por visible y no la mueve.

**Crear un miembro sin salir de la captura:**

- El diálogo se dibuja fuera del formulario, pero React le entrega su envío: se detiene ahí.
- Mientras se crea no se puede cancelar, porque el miembro existiría igual.
- El diálogo termina de cerrarse antes de mover el cursor, que solo entonces puede ir al monto o volver a la búsqueda. Si no, un Enter inmediato le pedía abrirse al diálogo ya cerrado y no pasaba nada.

Aplica a: `src/app/(app)/libro` y `src/app/(app)/conciliacion`.
