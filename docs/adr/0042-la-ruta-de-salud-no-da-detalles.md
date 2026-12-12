# La ruta de salud no da detalles

`/api/health` es pública. Dice si la base de datos responde en 3 segundos, y nada más: el error nunca lleva detalles. La consulta pasa por el mismo cliente que usa la app, con su mismo rol.

Aplica a: `src/server/health.ts` y `src/app/api/health/route.ts`.
