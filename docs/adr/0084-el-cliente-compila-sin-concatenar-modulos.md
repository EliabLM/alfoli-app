# El cliente compila sin concatenar módulos

Dos compilaciones salieron sin errores y sin anotar un archivo de cliente en el manifiesto de sus páginas: `real-money-section.tsx` en el acta ([issue 354](https://github.com/EliabLM/alfoli-app/issues/354)) y `ledger-view.tsx` en tres páginas del Libro ([issue 392](https://github.com/EliabLM/alfoli-app/issues/392)). Mover una pieza a otro archivo, como hizo el [0073](0073-lo-que-dibuja-el-servidor-no-es-de-cliente.md), arregla esa pieza y no la causa.

- **El compilador del cliente no concatena módulos** (`concatenateModules: false` en el `webpack` de `next.config.ts`, solo cuando no es el servidor). Es la única forma en que el plugin de manifiestos de Next 15.5.29 omite una referencia sin avisar: `flight-manifest-plugin.js` anota el archivo si `chunkGraph.getModuleId` le da un id, y si no, solo si la conexión apunta a un módulo concatenado con id. Un módulo de entrada de cliente sin id y sin concatenado con id se salta sin error. Sin concatenación, todo módulo que está en un trozo tiene id.
- **`pnpm build` sigue comprobando los manifiestos** (0073). Es el freno: si la omisión llegara por otro camino, la compilación falla y la imagen no se publica, porque el `Dockerfile` compila con `pnpm build` y `build-push.yml` publica en el mismo paso que compila.
- **No se vuelve a encender la concatenación** para ganar un kilobyte. Costó cerca de 1 kB de JavaScript compartido y de 1 a 3 kB en las pantallas más cargadas.

**Comprobado:** el código del plugin en 15.5.29 y su igualdad con 15.5.31 (la última de la serie 15.5 al escribir esto: los tres archivos de la compilación de referencias son idénticos); que `diezmo/page.tsx` y `trasladar/[accountId]/page.tsx` reexportan `../page`, así que las tres páginas del Libro comparten un solo módulo de entrada de cliente; que, en 30 compilaciones de `main` con una sonda en el plugin, todas las referencias de `ledger-view.tsx` pasaron por la rama del módulo concatenado y el id de ese módulo cambió de una compilación a otra.

**Inferido:** qué hace que, en una compilación de cada tantas, ese módulo concatenado quede sin id. En 130 compilaciones de `main` en la CI no se reprodujo, así que la prueba de que ya no ocurre es el código, no la estadística.

Aplica a: `next.config.ts`, `scripts/build` y el guion `build` de `package.json`.
