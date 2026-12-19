# Nadie se registra solo

El registro público de una iglesia ([0080](0080-el-registro-de-una-iglesia-es-un-alta-propia-con-limite.md)) es un alta propia que reúsa la creación de iglesia: el registro abierto de Better Auth sigue apagado y la iglesia nace en revisión.

No hay registro abierto (`disableSignUp`). Un usuario nace de dos formas:

- **El tesorero, con su iglesia,** por el registro público (0080) o por el comando `scripts/create-church.ts`. La iglesia, el tesorero y los catálogos iniciales se crean en una transacción. Así se da de alta al piloto sin construir un registro abierto.
- **El pastor, por invitación.** El tesorero la crea con el correo y le entrega el enlace. El pastor escribe su nombre y su clave y entra a la iglesia.

En los dos casos la app escribe la credencial igual que Better Auth, para que después se entre con correo y clave.

**El comando pide la clave sin mostrarla,** o la lee de `TREASURER_PASSWORD` para automatizar. Si la entrada se cierra antes de responder (Ctrl+D o fin de archivo), no crea nada.

**La página de la invitación** queda fuera del grupo `(app)`, porque quien la abre no tiene cuenta. No hay sesión: el token del enlace es lo que la autoriza y el servicio lo comprueba. Al crear su clave, el pastor queda dentro; si la sesión no alcanza a abrirse, la cuenta ya existe y entra por el login.

El enlace lleva el token, y la base guarda solo su hash. Con él, quien todavía no tiene usuario solo puede leer esa invitación, el nombre de la iglesia y el de quien lo invitó. El plazo del enlace, cómo se envía otra vez y los límites de la clave están en [0030](0030-invitaciones-y-claves.md).

Aplica a: `src/server/auth.ts`, `src/server/churches.ts`, `src/server/treasury/team.ts`, `src/app/invitacion` y `scripts/create-church.ts`.
