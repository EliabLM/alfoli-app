# Lo que dibuja el servidor no sale de un archivo de cliente

Todo lo que exporta un archivo con `'use client'` es, para una página de servidor, una referencia de cliente: la página no lleva su código, lleva la ruta del archivo, y React la busca al dibujar en el manifiesto que dejó la compilación. Una compilación terminó sin errores y sin anotar `real-money-section.tsx` en el manifiesto del acta, y el acta dio error en esa compilación ([issue 354](https://github.com/EliabLM/alfoli-app/issues/354)).

- **Una pieza sin estado ni eventos que dibuja el servidor va en su propio archivo, sin `'use client'`,** aunque también la use un componente de cliente. Así están `DifferenceBadge` y `NavIconOf`.
- **`pnpm build` comprueba los manifiestos después de `next build`** (`scripts/build/check-client-references.ts`). Por cada página lee su código de servidor y los trozos que carga, y falla si el archivo de una referencia de cliente no está en el manifiesto de esa página. La imagen se compila con `pnpm build`.
- **Si la comprobación dice que no sabe leer una referencia** o que no encontró ninguna, cambió lo que emite Next: se ajusta la comprobación, no se salta.

La omisión volvió con `LedgerView`, que no tiene ese perfil: la causa de fondo y su corrección están en el [0084](0084-el-cliente-compila-sin-concatenar-modulos.md).

Mira que la referencia esté, que es lo que busca React en el servidor. No mira que sus trozos de JavaScript carguen en el navegador.

Aplica a: `src/app`, `src/components`, `scripts/build` y el guion `build` de `package.json`.
