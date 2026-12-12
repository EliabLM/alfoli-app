# Las secciones salen de una sola lista por rol

La barra del celular, el menú lateral y la pantalla Más leen la misma lista (`navigation.ts`), así que una sección nueva entra en las tres desde ahí. Un ícono nuevo se agrega además en `app-nav.tsx`.

- **Inicio va primero para todos** (spec #181).
- **El pastor solo lee.** Su barra es Inicio · Libro · Actas · Más, con las actas de las conciliaciones en el lugar de Conciliar, y ninguna de sus secciones le ofrece escribir.
- **En el celular, Más es siempre la última pestaña:** reúne la cuenta, el tema, las secciones que no caben y Cerrar sesión. Al tesorero le ofrece además la plantilla de autorización de datos.
- **Más queda marcada** mientras se está en una de sus secciones.
- **Una pantalla que solo sirve para escribir,** como editar un movimiento, devuelve al pastor al Libro.
- **Perfil no es una sección:** se abre desde el pie del menú lateral y desde Más, para cualquier usuario. Por eso el círculo con las iniciales sale en Perfil solo en el computador; en el celular ya salió en Más.

Aplica a: `src/app/(app)/navigation.ts`, `src/app/(app)/app-nav.tsx`, `src/app/(app)/app-sidebar.tsx`, `src/app/(app)/mas` y `src/app/(app)/perfil`.
