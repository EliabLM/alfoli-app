# La A de Alfolí es un trazo, no texto

La marca es una A blanca de Source Serif 4 Bold sobre el verde de la app, igual en los dos temas. Se dibuja con el trazo de la letra, en unidades de la fuente y con el eje vertical hacia arriba, no como texto. Así aparece de una vez, sin esperar a que cargue la fuente, y los archivos de los íconos dibujan la misma letra.

Hay dos trazos, porque la fuente cambia su dibujo según el tamaño:

- el del logo y los íconos grandes (tamaño óptico 32);
- uno más grueso para la pestaña del navegador (tamaño óptico 8), que se distingue a 16 px.

En el logo, la letra va centrada en un cuadro de 1,5 veces el tamaño de la fuente, como en el Design.

Si cambia la marca, cambian juntos `src/lib/brand.ts` y los archivos de los íconos: `icon.svg`, `favicon.ico` y `apple-icon.png` en `src/app`, e `icon-512.png` en `public`.

**En el celular,** al guardar la página en la pantalla de inicio se ven la A y el nombre. El ícono es un cuadrado lleno con la A dentro del círculo seguro, así que sirve recortado o entero. En el iPhone el nombre es «Alfolí», y la app sigue abriendo como una página del navegador (`capable: false`).

Aplica a: `src/lib/brand.ts`, `src/components/brand-mark.tsx`, `src/app` (íconos y `manifest.ts`) y `public/icon-512.png`.
