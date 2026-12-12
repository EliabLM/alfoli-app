# Nadie se registra solo

No hay registro abierto (`disableSignUp`). Un usuario nace de dos formas:

- **El tesorero, con su iglesia,** por el comando `scripts/create-church.ts`. La iglesia, el tesorero y los catálogos iniciales se crean en una transacción. Así se da de alta al piloto sin construir un registro abierto.
- **El pastor, por invitación.** El tesorero la crea con el correo y le entrega el enlace. El pastor escribe su nombre y su clave y entra a la iglesia.

En los dos casos la app escribe la credencial igual que Better Auth, para que después se entre con correo y clave.

El enlace lleva el token, y la base guarda solo su hash. Con él, quien todavía no tiene usuario solo puede leer esa invitación, el nombre de la iglesia y el de quien lo invitó. El plazo del enlace, cómo se envía otra vez y los límites de la clave están en [0030](0030-invitaciones-y-claves.md).

Aplica a: `src/server/auth.ts`, `src/server/churches.ts`, `src/server/treasury/team.ts` y `scripts/create-church.ts`.
