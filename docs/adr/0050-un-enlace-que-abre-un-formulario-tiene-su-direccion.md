# Un enlace que abre un formulario tiene su propia dirección

«Registrar diezmo» del Inicio y «Trasladar entre cuentas» de Cuentas llevan al Libro por una dirección propia (`/libro/diezmo` y `/libro/trasladar/<cuenta>`), no con un parámetro en `/libro`.

La razón es que Next guarda una sola precarga por ruta. Si los enlaces la comparten, el que se precargaba de segundo no mostraba el esqueleto mientras cargaba. La cuenta va en la ruta para que dos de esos enlaces tampoco la compartan.

El Libro lee esa dirección una sola vez y deja `/libro` (con sus filtros, si trae), para que al recargar no se abra otra vez el formulario.

Aplica a: `src/app/(app)/libro`, `src/app/(app)/(home)` y `src/app/(app)/cuentas`.
