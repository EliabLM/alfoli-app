# La evidencia del PR se revisa con una función pura que corre en Node sin instalar nada

El spec [#405](https://github.com/EliabLM/alfoli-app/issues/405) pide que el cuerpo de cada PR traiga lo que se probó y la evidencia que toca según el tipo de cambio. Lo revisa el check `evidencia-pr` (`.github/workflows/evidencia-pr.yml`).

## Cómo funciona

- **La regla es `checkPrEvidence`** (`scripts/ci/pr-evidence.ts`): recibe título, cuerpo y autor, y devuelve `ok`, el tipo y la lista de lo que falta. No lee archivos ni el entorno, así que se prueba con cuerpos escritos a mano (`pr-evidence.test.ts`). `formatPrEvidenceReport` arma el mensaje.
- **El tipo sale del título.** `feat`, `fix`, `hotfix`, `refactor` y `perf` piden «Cómo se probó», «Evidencia» y «RED → GREEN»; cualquier otro tipo de Conventional Commits (`chore`, `docs`, `ci`, `test`, `build`, `style`, `revert`) pide solo «Cómo se probó». Un título sin tipo falla, porque sin tipo no se sabe qué pedir.
- **«Evidencia» lleva una imagen** (`![…](…)` o `<img src>`) **o una línea `Sin cambio visible: <motivo>`** con motivo. Una imagen o una línea dentro de un bloque de código no cuenta, ni una de otra sección.
- **Una sección existe si hay un encabezado con su nombre** (cualquier nivel, sin importar tildes ni mayúsculas) **y trae contenido.** Llega hasta el siguiente encabezado del mismo nivel o mayor, así que sus subtítulos son parte de ella. Los comentarios HTML de una plantilla y los encabezados dentro de un bloque de código no cuentan.
- **Dependabot se reconoce por el autor** (`github.event.pull_request.user.login` es `dependabot[bot]`), no por el título, que cualquiera puede copiar.
- **El workflow solo llama al script** (`scripts/ci/check-pr-evidence.ts`). Título, cuerpo y autor entran por `PR_TITLE`, `PR_BODY` y `PR_AUTHOR`, nunca dentro de `run`; los permisos son `contents: read`. El informe sale por la consola y por `GITHUB_STEP_SUMMARY`.
- **Corre en Node sin `pnpm install`.** Node 22 quita los tipos de un `.ts` sin más, siempre que el módulo se importe con su extensión: por eso `tsconfig.json` lleva `allowImportingTsExtensions` y el script importa `./pr-evidence.ts`. El job hace un checkout parcial de `.nvmrc` y `scripts/ci`, y tarda lo que tarda levantar Node. Un archivo de `scripts/ci` solo puede usar sintaxis de TypeScript que se borra al quitar los tipos (nada de `enum` ni de `namespace`) y solo módulos de Node, porque ahí no hay dependencias instaladas.

## Las líneas de commit (#430)

El mismo check revisa que ninguna línea de un mensaje de commit del PR, asunto o cuerpo, pase de 72 caracteres. Va en `evidencia-pr` porque ya es obligatorio en `main`: así bloquea sin tocar la protección de la rama.

- **La regla es `checkCommitLines`** (`scripts/ci/commit-lines.ts`): recibe de cada commit su SHA, cuántos padres tiene, el correo del autor y el mensaje completo. Una tilde o un emoji compuesto cuentan como un carácter (grafemas, con `Intl.Segmenter`).
- **Quedan fuera** las líneas `Co-Authored-By:`, un enlace solo en su línea, los commits de merge y los de Dependabot. Aquí Dependabot se reconoce por el correo de autor de cada commit, no por el autor del PR: un commit de una persona en un PR de Dependabot sí se revisa.
- **Los commits se leen con `git log`** (`scripts/ci/check-commit-lines.ts`), de la base a la cabeza del PR, con `fetch-depth: 0` en el checkout; no usa token ni tiene el tope de 250 commits de la API. `BASE_SHA`, `HEAD_SHA` y `BASE_REF` entran por variables de entorno. Lo que ya está en la rama de destino no se revisa.
- **Si no puede leer los commits, falla.** Sin SHA válidos o sin historial no da el PR por bueno.
- **El mensaje de un commit es texto ajeno:** el informe le quita los caracteres de control y parte `::` y `##[`, para que no emita comandos de workflow.
- **Es un paso aparte que corre aunque falle la evidencia** (`!cancelled()`), así el job muestra los dos fallos.
- **El título del PR no tiene este límite** en el check.

## Considered Options

- **Un `actions/github-script` con la regla escrita en el YAML:** no se prueba con Vitest y mezcla la regla con el workflow.
- **`pnpm install` y `tsx`:** funciona, pero instala todo el proyecto (con `prisma generate`) para leer un texto.
- **`pull_request_target`:** lee el cuerpo con permisos de escritura; no hace falta y abre una puerta.
- **Pedir también `Sin cambio visible:` en los PR de `chore`:** esos PR no llevan evidencia visual; basta «Cómo se probó».
- **Elegida:** función pura en `scripts/ci`, probada con Vitest, y un workflow de `pull_request` que corre el script con Node.

Aplica a: `scripts/ci` (la evidencia y las líneas de commit) y `.github/workflows/evidencia-pr.yml`. El check, una vez fusionado, se agrega a los obligatorios de `main` (el nombre es `evidencia-pr`).
