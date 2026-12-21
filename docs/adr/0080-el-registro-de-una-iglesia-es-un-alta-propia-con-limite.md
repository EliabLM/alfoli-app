# El registro de una iglesia es un alta propia, con límite por IP

Una iglesia se registra sola en `/registro` y queda en revisión hasta que Alfolí la active (spec [#371](https://github.com/EliabLM/alfoli-app/issues/371), historias 12 a 25 y 28). El registro abierto de Better Auth sigue apagado: lo que se abre es un alta propia del servicio.

## Cómo funciona

- **Mismo camino que el alta por comando.** `registerChurch` (`src/server/church-signup.ts`) llama a `createChurch` con la opción `signup`: una transacción crea el usuario con su clave (el mismo hash y la misma cuenta `credential` que Better Auth lee al entrar), la iglesia `PENDING` sin `activated_at`, sus catálogos, la membresía de tesorero y las tres aceptaciones con la declaración (`recordLegalAcceptance`, [0077](0077-iglesia-responsable-alfoli-encargado-aceptacion-en-pantalla.md)). Si algo falla, no queda nada: ni una cuenta sin iglesia. Después la server action abre la sesión con `auth.api.signInEmail`; si eso falla, la cuenta ya existe y entra por el ingreso, como en la invitación ([0039](0039-nadie-se-registra-solo.md)).
- **Ninguna ruta de Better Auth crea cuentas.** `disableSignUp` sigue y `src/server/auth.int.test.ts` prueba que `/api/auth/sign-up/email` rechaza el alta.
- **Dos flags, en este orden.** `church-signup` (alcance `public`: sin él, `/registro` da 404 y el ingreso no ofrece «Registrar una iglesia») y `legal-texts`, que la iglesia nueva debe heredar encendido: si no, `createChurch` lanza `FlagOffError` dentro de la transacción y todo se deshace. Una iglesia que naciera sin él, al activarla, tendría que aceptar el aviso provisional que ya aceptó en el registro. Se enciende `legal-texts` en general antes que `church-signup`.
- **La iglesia hereda los flags generales** sin guardar nada: lee el valor general ([0075](0075-lo-nuevo-llega-apagado-por-iglesia.md)).
- **El estado dice «en revisión».** El layout pinta la pantalla de la iglesia pendiente con su fecha de registro y «Revisar de nuevo», que vuelve a pedir la página: ya activa, la app deja al tesorero en Inicio ([0076](0076-una-iglesia-que-no-esta-activa-no-escribe.md)).

## Límite de intentos por IP

Better Auth solo cuenta las rutas suyas y solo en producción: el alta propia no pasa por ahí. El servicio tiene su propio contador (`createAttemptLimiter`, `src/server/attempt-limit.ts`): ventana fija **por IP, 5 intentos por hora**, en memoria, así que empieza de cero al reiniciar la app (igual que el ingreso, [0040](0040-los-intentos-de-entrada-se-cuentan-por-ip.md)). Guarda como máximo 10.000 claves por contador: al llenarse olvida la ventana más antigua, así que la memoria no crece sin límite aunque a cambio esa clave vuelve a empezar. `SIGNUP_MAX_ATTEMPTS` cambia el máximo; Playwright lo sube, porque todas las pruebas entran desde una IP.

- **Cuenta lo que llega a la base,** también el correo ya registrado y un fallo posterior. No cuenta un formulario incompleto (falta un dato o una casilla): no toca nada y un error de captura no debe gastar intentos.
- **La IP sale de `X-Forwarded-For`** con las mismas reglas de 0040: sin proxies de confianza solo vale si trae una sola IP; con `AUTH_TRUSTED_PROXIES` (IP o rangos CIDR) se saltan de derecha a izquierda. Si no la reconoce, todos comparten un solo cubo y un tercero podría dejar sin registro a los demás: es el mismo riesgo del ingreso y se revisa igual.
- **Se rechaza antes de crear nada** y el mensaje es «Demasiados intentos desde esta conexión. Espere un rato y vuelva a intentar; lo escrito sigue aquí.».
- **Un flag apagado se rechaza antes de contar:** nadie gasta intentos de un registro que no existe.

## El correo que ya tiene cuenta se dice

«Ese correo ya tiene cuenta en Alfolí. Entre con él o use otro.» confirma que el correo existe. Es aceptable aquí porque: no hay verificación de correo ni servidor que mande uno ([0030](0030-invitaciones-y-claves.md)), así que sin decirlo el tesorero no sabría por qué no puede registrarse; la invitación ya dice lo mismo («Ese correo ya tiene una cuenta en Alfolí.», [0039](0039-nadie-se-registra-solo.md)); el ingreso no lo revela (el mismo mensaje para un correo o una clave que no coinciden); y el límite de arriba acota cuántos correos se pueden probar desde una conexión. Un correo se compara en minúsculas y sin espacios; dos registros a la vez con el mismo correo dejan uno solo (la restricción única de la base lo decide y el otro recibe el mismo mensaje).

## Activación

`church:pending` lista las iglesias pendientes (id, fecha de registro, nombre, ciudad y representante, separados por tabulador) y `church:activate --iglesia <id> --por <quién>` pasa una a `ACTIVE` y llena `activated_at`. Son envoltorios delgados de `listPendingChurches` y `activateChurch` (`src/server/church-activation.ts`), como `scripts/flags.ts`: corren con `DATABASE_URL`, el rol dueño. La activación deja `church.activated` en la bitácora de la iglesia, con el usuario Sistema y el operador en `after.operator` ([0075](0075-lo-nuevo-llega-apagado-por-iglesia.md)), y en la bitácora del sistema. Activar una iglesia que ya está activa no cambia nada ni escribe; una retirada no se activa (se reactiva, #380).

**El dueño lee todas las iglesias** solo para poder listarlas: la migración `owner_reads_churches` agrega a `churches` una política de solo lectura para el rol que corre las migraciones, válida mientras no haya entrado a una iglesia. Dentro de una iglesia sigue viendo solo esa, y no cambia ninguna que no haya entrado. El rol de la app es otro y no la cubre. Es aditiva: la versión anterior no lo nota.

## Considered Options

- **Abrir el registro de Better Auth con un hook que cree la iglesia:** deja una ruta que crea cuentas sueltas si el hook falla, y la cuenta nace antes que la iglesia.
- **El límite de Better Auth con una regla propia:** no cubre una server action, ni fuera de producción; habría que atravesar su HTTP.
- **Contar también los formularios incompletos:** castiga un error de captura sin proteger nada.
- **Un mensaje igual para un correo nuevo o repetido:** sin correo de verificación no hay cómo contárselo al dueño del correo, y el tesorero se quedaría sin saber qué hacer.
- **Un comando de pendientes que entre a cada iglesia:** no se puede enumerar sin entrar; la política de lectura es lo más corto.
- **Elegida:** un alta propia que reúsa la creación de iglesia, con su límite en memoria y comandos de consola.

Aplica a: `src/domain/church-signup.ts`, `src/server/church-signup.ts`, `src/server/church-activation.ts`, `src/server/attempt-limit.ts`, `src/server/churches.ts`, `src/app/registro`, `src/app/login`, `src/app/(app)/church-status-screen.tsx`, `scripts/church-pending.ts`, `scripts/church-activate.ts`, `prisma/migrations` y `docs/deployment`.
