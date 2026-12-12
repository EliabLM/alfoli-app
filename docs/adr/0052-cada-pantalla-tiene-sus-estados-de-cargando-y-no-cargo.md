# Cada pantalla tiene sus estados de «Cargando» y «No cargó»

- **El estado de una pantalla no cubre a las que cuelgan de ella.** Por eso el Inicio vive en el grupo `(home)`, la lista de Fondos en `(list)` y el Libro en `(book)`: sin el grupo, su «Cargando» saldría también en las demás secciones, en el libro de un fondo o al editar un movimiento.
- **El esqueleto de la Bitácora** no usa un giro de página: el título y el enlace para volver ya son los de verdad.
- **«No cargó»** dice qué falló y ofrece intentar de nuevo. En un bloque de una pantalla (`LoadFailed`), el botón es de tipo `button`, para que nunca envíe el formulario en el que esté. Las pantallas de error del Libro y de Miembros dicen además que lo guardado sigue ahí; lo que falla del mensaje del Libro está en [#281](https://github.com/EliabLM/alfoli-app/issues/281).
- **Reintentar una pantalla que se lee en el servidor** necesita `router.refresh()` además de `reset()`: `reset` solo vuelve a dibujar el mismo fallo. Perfil lo hace; las demás pantallas todavía no ([#283](https://github.com/EliabLM/alfoli-app/issues/283)).

Aplica a: los `loading.tsx` y `error.tsx` de `src/app/(app)` y `src/app/(app)/load-state.tsx`.
