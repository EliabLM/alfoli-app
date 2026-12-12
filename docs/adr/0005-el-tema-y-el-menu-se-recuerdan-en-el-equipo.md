# El tema y el menú lateral se recuerdan en el equipo

El tema elegido (Claro, Oscuro o Sistema) y el menú lateral visible u oculto se guardan en cada equipo, no en la cuenta. Una misma persona usa la app en el computador y en el celular, y lo que le sirve en uno no tiene que servirle en el otro. La elección sigue ahí después de cerrar sesión, y el login también la usa.

Ninguna de las dos puede hacer saltar la página al cargar, y por eso cada una se guarda en un lugar distinto:

- **El tema, en `localStorage`,** con next-themes. Un script en la página pone la clase `dark` antes del primer dibujo, así que no aparece primero el tema equivocado. El servidor no conoce la elección: hasta que la página se hidrata, el selector no marca ninguna opción y el ícono del menú oculto muestra Sistema.
- **El menú lateral, en una cookie.** El servidor la lee y dibuja el menú como quedó. Con `localStorage` aparecería abierto y después se cerraría. Sin cookie, la primera vez en un equipo, el menú aparece abierto.

El menú lateral es solo para computador. Es el Sidebar de shadcn recortado a dos estados, visible y oculto con solo los iconos. El celular conserva su barra inferior.

## Considered Options

- **Guardarlos en la cuenta:** la elección seguiría a la persona de un equipo a otro. Se descartó porque cada equipo puede necesitar una distinta.
- **En el equipo (elegida):** el costo es elegir otra vez en cada equipo nuevo.

Aplica a: `src/components/theme.tsx`, `src/components/ui/sidebar.tsx`, `src/lib/sidebar-state.ts`, `src/app/(app)/layout.tsx` y `src/app/(app)/app-sidebar.tsx`.
