# Los intentos de entrada se cuentan por la IP del cliente

Se permiten 5 intentos de entrada seguidos por IP; después hay que esperar un minuto. El límite es de la ruta de entrada de Better Auth, que solo lo aplica en producción y lleva la cuenta en memoria: al reiniciar la app empieza de cero. La IP sale de `X-Forwarded-For`, y Better Auth solo confía en ese encabezado si trae una sola IP, que es lo que manda Traefik cuando es el único proxy delante de la app.

Si no reconoce la IP, todos los intentos comparten una sola cuenta y un tercero puede dejar al tesorero sin entrar.

Si hay otro proxy delante, `AUTH_TRUSTED_PROXIES` lleva sus IPs o rangos CIDR, separados por coma, y Better Auth los salta para llegar a la IP del cliente. Cómo configurarlo y comprobarlo está en [Despliegue en Coolify](../deployment/coolify.md).

`AUTH_SIGN_IN_MAX_ATTEMPTS` sube el límite solo para las pruebas E2E. Todas entran desde una sola IP y la cuenta solo se olvida tras 60 segundos sin intentos, así que el valor de Playwright alcanza para la suite completa y para `--repeat-each`.

El registro de una iglesia lee la IP igual y tiene su propio contador ([0080](0080-el-registro-de-una-iglesia-es-un-alta-propia-con-limite.md)).

Aplica a: `src/server/auth.ts`, `src/server/trusted-proxies.ts` y `playwright.config.ts`.
