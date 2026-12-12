# Un texto largo se rechaza, no se corta

Con `maxLength`, el navegador corta en silencio lo que se pega. Donde un texto de la persona tiene límite, lo pone el servicio, que rechaza el texto entero con su mensaje ([#142](https://github.com/EliabLM/alfoli-app/issues/142)).

El lint rechaza `maxLength` en los `.tsx` de `src`. Un campo que de verdad lo necesite apaga la regla en esa línea y dice por qué: `eslint-disable-next-line no-restricted-syntax -- …`.

Aplica a: `eslint.config.mjs` y los formularios de `src`.
