# La app se verifica en su worktree con un solo comando

Antes de abrir un PR, quien lo escribe levanta su cambio y lo recorre (spec [#405](https://github.com/EliabLM/alfoli-app/issues/405)). El VPS tiene 2 núcleos y sirve producción, así que el comando decide por todos qué puerto, qué base y cuánta máquina se usan, para que nadie lo improvise ni choque con otro.

## Cómo funciona

- **Un comando levanta y otro apaga.** `pnpm verify up` y `pnpm verify down` (`scripts/verify/cli.ts`). `up` aplica las migraciones con el rol dueño, siembra la iglesia de prueba, enciende los flags pedidos y deja el servidor respondiendo en `/api/health`. Imprime la dirección, el PID y los correos y claves de prueba. Si el worktree ya tenía su servidor, lo dice y no levanta otro.
- **Puerto fijo, 3201** (`VERIFY_PORT`). Si está ocupado, `up` nombra el proceso que lo tiene y el worktree donde corre (por `/proc/<pid>/cwd`), sale con código 3 y no lo apaga. `--puerto` existe para las pruebas, que no pueden suponer libre el 3201.
- **La base es la que el dev indica y solo puede ser de esta máquina.** `DATABASE_URL` y `DATABASE_URL_APP` salen del entorno o, si faltan, del `.env` del worktree (solo esas dos variables). `assertSafeDatabase` se niega si el host no es `localhost`, `127.0.0.1` o `::1`, o si el nombre de la base contiene `prod` o `live`. La base de producción vive en Coolify sin puerto público ([`docs/deployment/coolify.md`](../deployment/coolify.md)), así que el host ya la deja fuera; el nombre es una segunda red. El servidor recibe un secreto de Better Auth inventado y nunca el `DATABASE_URL` del dueño.
- **La siembra es la de los E2E.** `seedTestChurch` (`scripts/verify/seed.ts`) crea la iglesia, el tesorero y, con `withPastor`, el pastor de `TEST_CHURCH`, sin repetirlos si ya existen; `e2e/global-setup.ts` la usa también. Los flags se encienden con `flags.set`, el mismo servicio de `scripts/flags.ts`, con `--por` en la bitácora ([0075](0075-lo-nuevo-llega-apagado-por-iglesia.md)). Un flag de alcance `public` se enciende en general, porque no tiene iglesia.
- **`next start` si hay un build, `next dev` si no.** `chooseMode` mira `.next/BUILD_ID`. El build es más liviano y es lo que corre en producción, pero compilar toma minutos; `next dev` evita ese paso a cambio de compilar cada ruta la primera vez que se pide. Ambos arrancan con `nice -n 15`.
- **Se apaga por el PID del grupo de procesos.** El servidor nace como líder de su grupo (`detached`); su PID y su hora de arranque quedan en `.verify/server.json`, que `.gitignore` deja fuera de git. `down` manda `SIGTERM` al grupo y, pasados 5 s, `SIGKILL`, y no termina mientras quede alguien vivo. Se niega a tocar un PID que no encabece su grupo o cuya hora de arranque no coincida (un PID reciclado). Nunca `pkill` ni `killall`.
- **El ayudante de Playwright** (`scripts/verify/browser.ts`) trae `signInAs` (tesorero o pastor), `captureBoth` (página completa a 1366 y a 390 px) y `openSession` (un navegador propio, ya con la sesión abierta).

## Considered Options

- **Siempre `next dev`:** más simple, pero en 2 núcleos cada primera visita a una ruta compila y las capturas salen con el tiempo de compilación en medio.
- **Siempre `next start`:** exige un build antes de cada verificación, aunque el dev solo quiera mirar una pantalla.
- **Matar lo que ocupa el puerto:** puede tumbar el servidor de otro worktree o un servicio ajeno.
- **Aceptar cualquier base con confirmación:** una confirmación se contesta sin leer.
- **Elegida:** puerto fijo que no se quita a nadie, base local, siembra compartida con los E2E y apagado del grupo por PID.

Aplica a: `scripts/verify`, `package.json` y la guía de desarrollo del `README.md`.
