# Qué pantallas tienen «Cargando» y «No cargó»

Inicio, Libro, Bitácora, Cuentas, la lista de Fondos, Miembros y Perfil tienen su «Cargando» (`loading.tsx`) y su «No cargó» (`error.tsx`). Ministerios, Rubros, Equipo, Conciliación y Más no los tienen.

- **Esos estados cubren también las pantallas que cuelgan de la carpeta donde están.** Los de la Bitácora salen además al abrir una de sus entradas, y el «No cargó» del Libro cubre todo lo que está bajo `libro`.
- **Donde no deben cubrirlas, la pantalla está en un grupo de rutas:** el Inicio en `(home)` y la lista de Fondos en `(list)`, con sus dos estados, y el Libro en `(book)`, solo con el de «Cargando». Sin el grupo, el «Cargando» del Inicio saldría en las demás secciones, el de Fondos en el libro de un fondo y el del Libro al corregir o anular un movimiento. El de `(book)` sí cubre `diezmo` y `trasladar/<cuenta>`, que son el Libro con un formulario abierto ([0050](0050-un-enlace-que-abre-un-formulario-tiene-su-direccion.md)).
- **El esqueleto del Libro** tiene la forma de la página, con su título y sin giro de página.
- **El esqueleto de la Bitácora** no usa un giro de página: el título y el enlace para volver ya son los de verdad.
- **«No cargó»** dice qué falló y ofrece intentar de nuevo. En un bloque de una pantalla (`LoadFailed`), el botón es de tipo `button`, para que nunca envíe el formulario en el que esté. Las pantallas de error del Libro y de Miembros dicen además que lo guardado sigue ahí; lo que falla del mensaje del Libro está en [#281](https://github.com/EliabLM/alfoli-app/issues/281).
- **Reintentar una pantalla que se lee en el servidor** necesita `router.refresh()` además de `reset()`: `reset` solo vuelve a dibujar el mismo fallo. Las siete lo hacen con un mismo botón (`RetryButton`), dentro de una transición: mientras llegan los datos dice «Reintentando…» y no acepta otro toque. Sin conexión (`navigator.onLine`) no pide nada: sin red, `router.refresh()` hace que Next cargue la página entera y la persona queda en la página «sin conexión» del navegador, fuera de la app.

Aplica a: los `loading.tsx` y `error.tsx` de `src/app/(app)`, `src/app/(app)/load-state.tsx` y `src/app/(app)/retry-button.tsx`.
