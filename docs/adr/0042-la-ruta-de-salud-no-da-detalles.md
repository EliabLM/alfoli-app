# La ruta de salud no da detalles

`/api/health` es pública. Dice si la base de datos responde en 3 segundos, y nada más: el error nunca lleva detalles. La consulta pasa por el mismo cliente que usa la app, con su mismo rol.

La usan Coolify, Traefik y la revisión diaria de operaciones: responde 200 si la base contesta y 503 si no. Si falta la configuración de la app, responde 500 como todo lo demás ([0041](0041-la-app-se-construye-sin-base-de-datos.md)). Se evalúa en cada petición (`force-dynamic`), porque una respuesta en caché escondería una base caída.

Aplica a: `src/server/health.ts` y `src/app/api/health/route.ts`.
