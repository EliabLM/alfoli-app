# Las capturas y la consulta de la evidencia salen del mismo comando

La evidencia de un PR (spec [#405](https://github.com/EliabLM/alfoli-app/issues/405)) son capturas de antes y después y una consulta a la base de datos local. Salen de `pnpm verify` (ADR [0086](0086-la-app-se-verifica-en-su-worktree-con-un-solo-comando.md)) para que cada quien no arme su propio guion de servidores y bases.

## Cómo funciona

- **El recorrido es un guion fuera del repo.** Un `.mts` que llama a `openSession` y `captureBoth` de `scripts/verify/browser.ts` y deja las capturas en `evidenceDirectory()`. No sabe de puertos ni de carpetas: el comando le da `VERIFY_BASE_URL` (la dirección del servidor que levantó) y `VERIFY_OUT` (la carpeta de esa corrida), y `verifyUrl()` y `evidenceDirectory()` los leen.
- **`pnpm verify capture <guion>`** corre el guion contra el servidor que ya está arriba y deja las capturas en `.verify/evidencia` (ignorada por git) o en `--salida`.
- **`pnpm verify compare <commit-base> <guion>`** hace las dos pasadas en secuencia (`runCompare`): crea un worktree temporal del commit base en `/tmp`, le enlaza el `node_modules` de este worktree y corre `prisma generate`; levanta su servidor, corre el guion con salida en `antes/` y lo apaga por PID (`stopServer`); borra el worktree; luego levanta este worktree, corre el guion con salida en `despues/` y lo apaga. El apagado y el borrado van en `finally`: si el guion falla, no queda un servidor ni un worktree vivos, y la pasada de `despues/` no corre. Nunca hay dos servidores a la vez.
- **El commit base se levanta con `next dev`.** No tiene `.next`, y compilarlo (minutos, con dos núcleos y producción en la máquina) solo para dos capturas no vale la pena; `openSession` espera hasta 180 s por cada ruta que compila por primera vez. El comando lo dice al crear el worktree. Si este worktree ya tiene su build, la pasada de `despues/` usa `next start`.
- **El comando no toma el candado de la máquina.** En el VPS se corre envuelto, una sola vez: `flock /tmp/alfoli-pesado.lock pnpm verify compare …`. Si cada paso tomara su `flock`, el comando se esperaría a sí mismo.
- **La base es la misma de `up`.** Ambos pasos usan la `DATABASE_URL` y la `DATABASE_URL_APP` del worktree actual, así que el commit base migra y siembra la misma base que luego usa la rama: las migraciones de la rama aplican en la segunda pasada. La base del VPS es la temporal del dev.
- **`pnpm verify query "<SELECT …>"`** (`runReadOnlyQuery`) usa el rol de la app, no el dueño: pasa `assertSafeDatabase`, abre `BEGIN READ ONLY` con `statement_timeout` de 15 s, fija `app.church_id` (la iglesia de prueba, o `--iglesia`) para que el RLS muestre solo esa iglesia, manda la consulta con un nombre (protocolo extendido, que no admite varias sentencias, así un `COMMIT;` en medio no sale de la transacción de lectura) y siempre hace `ROLLBACK`. `formatTable` la deja como texto alineado; con `--salida` se guarda junto a la consulta. Los errores no repiten la clave de la conexión.
- **Los nombres de las capturas dicen pantalla y ancho:** `libro-laptop-1366.png`, `libro-celular-390.png` (`captureFileName`). El nombre de la pantalla va en minúsculas, números y guiones; cualquier otra cosa se rechaza antes de escribir un archivo.

## Considered Options

- **Un guion que siempre levanta los dos servidores a la vez:** más rápido, pero son dos servidores y dos compilaciones a la vez en una máquina de dos núcleos que sirve producción.
- **Construir el commit base:** salida más cercana a producción, pero minutos de CPU por captura. Queda para quien lo necesite: si el worktree base ya tiene `.next`, `chooseMode` lo usa.
- **Consulta con el rol dueño:** ve las tablas sin RLS, pero eso no es lo que ve la app. Con el rol de la app la evidencia muestra lo que la app guardó y lo que una iglesia puede ver.
- **Validar la consulta con una expresión regular (`SELECT` al inicio):** se burla con comentarios y funciones; la transacción de solo lectura la impone la base.
- **Elegida:** guion corto, `capture` y `compare` que controlan servidores y carpetas, y `query` de solo lectura con el rol de la app.

Aplica a: `scripts/verify` y la guía de «Verificar un cambio» del `README.md`.
