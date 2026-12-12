# La app se construye sin base de datos, pero no atiende sin su configuración

`next build` importa los módulos del servidor en un lugar donde no hay base de datos. Por eso el cliente de Prisma (`getDb`) no se conecta hasta la primera consulta, y que falte `DATABASE_URL_APP` no rompe el build.

A cambio, quien revisa la configuración es `src/instrumentation.ts`: si falta una variable obligatoria, el servidor escribe cuál en el log y responde 500 a todo, también a la ruta de salud. El proceso no termina.

`pg` y el adaptador de Prisma corren solo en el servidor y quedan fuera del empaquetado (`serverExternalPackages`).

El cliente se guarda en `globalThis` para que la recarga en desarrollo use siempre el mismo grupo de conexiones.

Aplica a: `src/server/db.ts`, `src/instrumentation.ts` y `next.config.ts`.
