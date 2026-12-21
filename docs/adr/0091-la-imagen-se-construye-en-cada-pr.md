# La imagen se construye en cada PR, y su build no revisa las pruebas

Desde el 19 de diciembre de 2026 ninguna imagen se publicó ([issue 424](https://github.com/EliabLM/alfoli-app/issues/424)): `.dockerignore` deja fuera `e2e/`, `next build` revisaba los tipos de todo el repo y `scripts/verify` y después `playwright.config.ts` importaban de allí. Los PR salían en verde porque su build tenía el repo entero.

- **`next build` revisa los tipos con `tsconfig.build.json`** (`typescript.tsconfigPath` en `next.config.ts`). Extiende `tsconfig.json` y deja fuera `e2e`, `scripts/verify`, `playwright.config.ts`, `.claude` y los archivos `*.test.ts(x)`. `pnpm lint` corre `tsc --noEmit` con `tsconfig.json`, que los sigue revisando todos.
- **Excluir no corta un import.** TypeScript revisa lo que un archivo incluido importa, aunque esté excluido. El código de producción no importa de las pruebas ni de `scripts/verify`; lo comprueba `scripts/build/image-type-check.test.ts`.
- **Cada PR construye la imagen sin publicarla.** El trabajo `imagen` de `ci.yml` entra en el check obligatorio. Corre en todos los PR, sin filtro de rutas: un trabajo saltado obligaría a que el check acepte saltos.
- **El PR y `main` construyen con la misma acción** (`.github/actions/build-image`). `build-push.yml` publica en GHCR solo desde `main`; CI solo tiene `contents: read`, no hace login y no escribe la caché de BuildKit, solo la lee.

## Considered Options

- **Meter `e2e/` en la imagen:** la imagen llevaría pruebas, y el build seguiría dependiendo de ellas.
- **`ignoreBuildErrors`:** la imagen se publicaría con errores de tipos.
- **Dejar el workflow `Imagen` en los PR y marcarlo obligatorio:** pide `packages: write` en el PR o dos trabajos en `build-push.yml`, y suma un segundo nombre a la protección de `main`.
- **Elegida:** un tsconfig para el build y el trabajo `imagen` dentro del check que ya es obligatorio.

Aplica a: `next.config.ts`, `tsconfig.build.json`, `Dockerfile`, `.dockerignore`, `.github/workflows` y `.github/actions/build-image`.
