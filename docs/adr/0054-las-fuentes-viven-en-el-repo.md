# Las fuentes viven en el repo

El build no depende de que Google responda: las fuentes están en `src/app/fonts` y se cargan con `next/font/local`.

Cada familia trae sus dos subconjuntos latinos. El básico se precarga y el extendido se descarga solo si un carácter lo necesita. `next/font` solo acepta literales, y por eso los rangos de `unicode-range` están repetidos en `layout.tsx` en vez de salir de una constante.

Aplica a: `src/app/layout.tsx`, `src/app/fonts` y `src/app/fonts.test.ts`.
