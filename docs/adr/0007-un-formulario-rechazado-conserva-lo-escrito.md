# Un formulario rechazado conserva lo escrito

Cuando el servidor rechaza un formulario, la persona encuentra lo que escribió y lo corrige. React no lo garantiza: reinicia el formulario cada vez que termina su acción, también cuando el servidor rechazó los datos, y cada campo vuelve a su valor por defecto. Sin hacer nada, la pantalla muestra una opción y al guardar otra vez se envía otra.

Por eso el valor por defecto sigue siempre a lo elegido:

- **Texto:** campo controlado, con `value` y su estado.
- **Opciones y casillas:** `defaultChecked` con lo elegido, no `checked`.
- **Listas:** el componente `Select` marca la opción elegida como la opción por defecto (`defaultSelected`) en cada dibujo. React no tiene una propiedad para eso, y `defaultValue` solo se lee la primera vez. Para que corra en cada dibujo, su `ref` es a propósito una función nueva cada vez: si se memoriza, el valor por defecto deja de seguir a lo elegido.

## Sin conexión

Las ofrendas en efectivo, las transferencias y el efectivo contado del conteo dicen en el formulario que no se pudo guardar, con lo escrito todavía ahí. Una redirección, como la de una sesión terminada, no se trata como falta de conexión.

Aplica a: `src/components/ui/select.tsx` y todo formulario de `src/app`.
