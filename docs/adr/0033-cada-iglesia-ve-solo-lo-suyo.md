# Cada iglesia ve solo lo suyo, aunque falte un filtro

Una consulta a la que se le olvide filtrar no debe mostrar los datos de otra iglesia. Por eso quien separa las iglesias es PostgreSQL, con RLS forzado, y no un filtro en cada consulta:

- **Las migraciones corren como el dueño de las tablas** (`DATABASE_URL`).
- **La app se conecta con un rol que no es dueño de las tablas** (`DATABASE_URL_APP`), así que el RLS siempre le aplica. Como es forzado, también le aplica al dueño: una migración o una prueba que necesite ver las filas de todas las iglesias lo levanta con `NO FORCE ROW LEVEL SECURITY` y lo vuelve a poner antes de terminar.
- **Toda lectura o escritura de datos de una iglesia va después de `enterChurch`,** dentro de la misma transacción. Sin iglesia elegida, la base no muestra ninguna fila.
- **La iglesia sale de la membresía del usuario, nunca de lo que mande el navegador.** Antes de elegirla, la transacción solo puede leer las membresías de ese usuario (`asUser`, `inChurchOf`) o, con el enlace de una invitación, esa invitación (`withInvitation`).

Los usuarios y sus sesiones son globales, de Better Auth, sin RLS: las tablas permiten que un usuario esté en varias iglesias. En v1 cada usuario es de una sola ([0030](0030-invitaciones-y-claves.md)).

## Los dos roles

`scripts/db/provision-roles.sql` crea la base y los dos roles, una sola vez y como superusuario. `provision-roles.mjs` corre ese mismo archivo con node-postgres donde no hay `psql`, como el contenedor de Playwright del CI, con las mismas variables. Solo entiende lo que ese archivo usa: `:"nombre"` para un identificador, `:'nombre'` para un valor y un `\connect`. Si el SQL empieza a usar algo más, hay que enseñárselo.

## Los ids que llegan del navegador

- El id de algo de otra iglesia no se ve, y la respuesta es la misma que si no existiera ([0027](0027-el-dominio-decide-y-el-servicio-guarda.md)). Hay una excepción, porque los usuarios son globales: invitar un correo que ya tiene cuenta en otra iglesia se rechaza ([0030](0030-invitaciones-y-claves.md)) con «Ese correo ya tiene una cuenta en Alfolí». El mensaje no dice en cuál.
- Un id que no es un UUID tiene también esa respuesta en los movimientos, las salidas, las conciliaciones y la bitácora, que lo comprueban antes de consultar, y al desactivar un fondo o una cuenta, porque el bloqueo compara el id como texto. No la tiene al borrar un fondo, un ministerio o un rubro, al editar un rubro ni al reenviar una invitación: consultan sin comprobarlo y sale el error de la base. Ninguna pantalla manda un id así.
- El id de una cuenta se comprueba en cada lugar donde la conciliación lo recibe.
- El id de una línea del reparto lo crea el navegador ([0017](0017-el-reparto-sale-del-anterior.md)). Si ya es de otra conciliación de la misma iglesia, se rechaza con un mensaje. Si es de otra iglesia, el RLS no la deja ver y el id repetido choca en la base, con un error sin mensaje.

Aplica a: `src/server`, `prisma/migrations`, `prisma.config.ts`, `scripts/db` y `src/server/tenancy.int.test.ts`, que lo comprueba en las tablas.
