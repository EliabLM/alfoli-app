# El tema y el menú lateral se recuerdan en el equipo

El tema elegido (Claro, Oscuro o Sistema) y el menú lateral visible u oculto se guardan en cada equipo, no en la cuenta. Así lo pidió el spec #78, que deja fuera guardar el tema en la cuenta. La elección sigue ahí después de cerrar sesión, y el login también la usa.

Ninguna de las dos puede hacer saltar la página al cargar, y por eso cada una se guarda en un lugar distinto:

- **El tema, en `localStorage`,** con next-themes. Un script en la página pone la clase `dark` antes del primer dibujo, así que no aparece primero el tema equivocado. El servidor no conoce la elección: hasta que la página se hidrata, el selector no marca ninguna opción y el ícono del menú oculto muestra Sistema.
- **El menú lateral, en una cookie.** El servidor la lee y dibuja el menú como quedó. Con `localStorage` aparecería abierto y después se cerraría. Sin cookie, la primera vez en un equipo, el menú aparece abierto.

El menú lateral es solo para computador. Es el Sidebar de shadcn recortado a dos estados, visible y oculto con solo los iconos. El celular conserva su barra inferior. Oculto, cada enlace conserva su nombre para los lectores de pantalla y lo muestra al pasar el mouse.

next-themes pone la clase del tema en `<html>` antes de que React hidrate la página, y por eso ese elemento lleva `suppressHydrationWarning`.

Aplica a: `src/components/theme.tsx`, `src/components/ui/sidebar.tsx`, `src/lib/sidebar-state.ts`, `src/app/layout.tsx`, `src/app/(app)/layout.tsx`, `src/app/(app)/app-nav.tsx` y `src/app/(app)/app-sidebar.tsx`.
