# Los colores salen de los tokens

El color de una pantalla sale de un token de `globals.css`: uno fijo no cambia con el tema y se lee mal en uno de los dos. La prueba `fixed-colours.test.ts` rechaza en `src` los colores en hexadecimal, `rgb`, `hsl` u `oklch`, los de la paleta de Tailwind en fondos, texto, bordes, anillos, rellenos, trazos, degradados, contornos, sombras y divisiones, y las sombras `shadow-sm` a `shadow-2xl`.

- **La marca no cambia con el tema** (Design, «La A no cambia»). Por eso quedan fuera de la prueba los archivos que no pueden leer una variable de CSS o no deben: `lib/brand.ts`, `app/icon.svg`, `app/manifest.ts` y `components/brand-mark.tsx`.
- **No se usa el color del texto como velo** (`bg-foreground/…`): en el tema oscuro es claro y encendería la página.
- **Para que las superficies se distingan también en oscuro,** no se usa `border-secondary`, que se pierde en una tarjeta oscura, y el texto sobre `--accent` usa `--accent-foreground`. La prueba no mira `divide-secondary`, que varias listas todavía usan entre sus filas ([#285](https://github.com/EliabLM/alfoli-app/issues/285)).
- **El tema oscuro solo cambia los valores** de los tokens aprobados: cada color claro tiene su par oscuro.
- **Las cifras, las etiquetas de diferencia y la ayuda de un campo** que lista `theme-tokens.test.ts` cumplen contraste AA (4,5) en los dos temas.

Aplica a: `src/app/globals.css`, las pantallas y componentes de `src`, y las pruebas `src/app/fixed-colours.test.ts` y `src/app/theme-tokens.test.ts`.
