# Despliegue en Coolify

La imagen la construye GitHub Actions (`.github/workflows/build-push.yml`) y queda en `ghcr.io/eliablm/alfoli-app` con las etiquetas `latest` y el SHA del commit. La base de Node sale de Amazon ECR Public (`public.ecr.aws/docker/library/node`) y BuildKit del espejo de Google (`mirror.gcr.io`): la construcción no descarga nada de Docker Hub. En el VPS no se construye nada. Al arrancar, el contenedor aplica las migraciones con el rol dueño (`DATABASE_URL`) y luego inicia el servidor con el rol de la app (`DATABASE_URL_APP`).

Estos pasos los hace Eliab u `ops`; el desarrollo no toca Coolify ni los secretos.

## 1. Imagen en GHCR

Cuándo se construye y cuándo se publica (ADR 0091):

| Cuándo | Workflow | Se construye | Se publica en GHCR |
| --- | --- | --- | --- |
| Cada PR | `CI`, trabajo `imagen` | Sí; si falla, el check obligatorio de `main` sale en rojo | No |
| Push a `main` (fusión de un PR) | `Imagen` (y `CI`, sin publicar) | Sí | Sí, `latest` y el SHA |
| `Imagen` lanzado a mano (`workflow_dispatch`) | `Imagen` | Sí | Solo si se lanza desde `main` |

Si `Imagen` falla en `main`, no hay imagen nueva y `latest` sigue siendo la anterior: antes de desplegar, confirmar que la corrida de ese commit salió en verde.

1. Fusionar el PR en `main`; el workflow publica la imagen.
2. El paquete nace privado. En GitHub, Packages, `alfoli-app`, Package settings: déjalo privado y da acceso de lectura al token que usa Coolify, o hazlo público (el repo ya lo es y la imagen no lleva secretos).

## 2. Base de datos propia (aparte de la de POS)

1. En Coolify, crear un recurso PostgreSQL 17 nuevo, solo para Alfolí, sin puerto público.
2. Crear la base y los dos roles con `scripts/db/provision-roles.sql` (como superusuario, una sola vez; las claves de los roles se generan y se guardan en Coolify, no en el repo):

   ```
   psql "$SUPERUSER_URL" -v ON_ERROR_STOP=1 \
     -v database=alfoli -v owner=alfoli_owner -v owner_password=... \
     -v app=alfoli_app -v app_password=... -f scripts/db/provision-roles.sql
   ```

## 3. Aplicación

1. Nuevo recurso, Docker Image: `ghcr.io/eliablm/alfoli-app:latest`. Puerto 3000.
2. Subdominio provisional de `posagil.com` (por ejemplo `alfoli.posagil.com`; el DNS lo crea quien administre la zona). Coolify emite el certificado con Traefik.
3. Variables de entorno (en Coolify, nunca en el repo):

   | Variable | Valor |
   | --- | --- |
   | `DATABASE_URL` | URL del rol dueño; solo la usan las migraciones al arrancar |
   | `DATABASE_URL_APP` | URL del rol de la app (no es dueño, el RLS forzado lo filtra) |
   | `BETTER_AUTH_SECRET` | 32 caracteres o más, aleatorio |
   | `BETTER_AUTH_URL` | `https://<subdominio>` |
   | `TZ` | `America/Bogota` |
   | `AUTH_TRUSTED_PROXIES` | Opcional; ver abajo |
| `ALFOLI_LEGAL_ADDRESS` | Dirección de Alfolí como responsable y encargado de los datos, por ejemplo `Carrera 9 # 8-7` (valor de ejemplo) |
| `ALFOLI_LEGAL_CITY` | Ciudad de esa dirección, por ejemplo `Villa Ejemplo` |
| `ALFOLI_LEGAL_PHONE` | Teléfono de contacto, por ejemplo `601 000 0000` |
| `ALFOLI_LEGAL_EMAIL` | Correo de contacto, por ejemplo `alfoli@ejemplo.test` |
| `ALFOLI_WITHDRAWAL_DIR` | Carpeta del servidor donde `church:withdraw` deja el Excel de la iglesia retirada: ruta absoluta, fuera del repo y del contenedor efímero (un volumen). Solo la lee el comando de Ops, no la app; ver la sección 4.3 |
| `RESEND_API_KEY` | Llave de la API de Resend para enviar correos (el **Enlace para restablecer** y el aviso de clave cambiada). Se crea en Resend con permiso solo de envío, para el dominio `posagil.com` verificado (SPF y DKIM) |
| `ALFOLI_MAIL_FROM` | Remitente de los correos: `Alfolí <no-responder@posagil.com>` |

   Las cuatro `ALFOLI_LEGAL_` son los datos de contacto que llenan los textos legales (ADR 0077). Son datos personales de quien presta el servicio: se cargan solo en Coolify, nunca en el repo, que es público. Si falta alguna la app no se cae: el texto muestra `[por completar: …]` donde iba el dato y el log del servidor escribe una línea `legal_contact_missing` con los nombres que faltan. Se leen en cada petición, así que basta reiniciar el contenedor tras cambiarlas. Los textos solo se ven con el flag `legal-texts` encendido. `ALFOLI_LEGAL_EMAIL` es además el correo de contacto del aviso «Su clave de Alfolí cambió»; sin ella el aviso sale sin esa frase.
   `RESEND_API_KEY` y `ALFOLI_MAIL_FROM` van juntas (ADR 0089 y 0090). Sin ellas la app arranca y atiende, pero cada correo falla: el log del servidor escribe una línea `password_reset_mail_failed` con `MailNotConfiguredError` y la variable que falta, nunca el enlace, y la pantalla responde lo de siempre. El aviso que no sale deja `password_changed_mail_failed` y la clave queda cambiada. Se leen al primer envío, así que tras cargarlas hay que reiniciar el contenedor. Solo hacen falta con el flag `password-reset` encendido. `ALFOLI_MAIL_LOG` es solo de las pruebas (escribe los correos, con sus enlaces, en el log y en un archivo): nunca se carga en producción.

   **Límite de intentos al pedir el enlace:** 3 por hora por correo y 10 por IP, contados en memoria (empiezan de cero al reiniciar). `PASSWORD_RESET_MAX_ATTEMPTS_PER_EMAIL` y `PASSWORD_RESET_MAX_ATTEMPTS_PER_IP` cambian los máximos; en producción no hace falta cargarlas. Al pasarlos, la pantalla responde lo de siempre, no se envía nada y el log no lo dice. La IP sale de `X-Forwarded-For` con las reglas de la sección 5: detrás de otro proxy sin `AUTH_TRUSTED_PROXIES`, todos comparten un solo cubo de 10 por hora.

   Sin `DATABASE_URL_APP`, `BETTER_AUTH_SECRET` o `BETTER_AUTH_URL` el servidor arranca, pero escribe cuál falta en el log y responde 500 a todo (ADR 0041); el contenedor no arranca sin `DATABASE_URL`.
4. Chequeo de salud: ruta `/api/health`, puerto 3000. Responde `200 {"ok":true,"database":"up"}` con la base arriba y `503 {"ok":false,"database":"down"}` si no. La imagen trae además su propio `HEALTHCHECK`. `ops` puede usar la misma ruta en su revisión diaria.
5. Desplegar. El primer arranque contra una base vacía aplica todas las migraciones; si una falla, el contenedor termina y la app no inicia.

## 4. Primera iglesia

Desde un shell del contenedor (o con la imagen y las mismas variables): `node_modules/.bin/tsx --tsconfig tsconfig.json scripts/create-church.ts --iglesia "<nombre>" --nombre "<tesorero>" --correo <correo>`. Pide la clave sin mostrarla.

## 4.1. Flags: encender, apagar y listar

Lo nuevo llega apagado (ADR 0075). Desde fuera del contenedor, con `docker exec` (Ops):

```
docker exec <contenedor> node_modules/.bin/tsx --tsconfig tsconfig.json scripts/flags.ts list
docker exec <contenedor> node_modules/.bin/tsx --tsconfig tsconfig.json scripts/flags.ts on <clave> --por <quién> --iglesia <id>
docker exec <contenedor> node_modules/.bin/tsx --tsconfig tsconfig.json scripts/flags.ts on <clave> --por <quién>
docker exec <contenedor> node_modules/.bin/tsx --tsconfig tsconfig.json scripts/flags.ts off <clave> --por <quién> [--iglesia <id>]
```

- Sin `--iglesia` el cambio es **general** (todas las iglesias, también las que se creen después); con ella, solo de esa iglesia, y gana sobre el general. `--iglesia` lleva el id que imprimió `church:create`.
- `--por` es obligatorio en `on` y `off`: quién hace el cambio (`ops`, `eliab`). Queda en la bitácora del sistema y en la de la iglesia.
- `list` muestra cada flag declarado, su valor general y, con `--iglesia`, el de esa iglesia, y si queda encendido.
- Una clave que no esté en el registro se rechaza y no escribe nada. Un flag `public` (una página sin sesión) solo acepta el valor general.
- El comando necesita `DATABASE_URL` (el rol dueño), porque el rol de la app no puede escribir el valor general. El contenedor la conserva en su configuración: el arranque solo la quita del proceso del servidor, y un `docker exec` hereda el entorno del contenedor. Si el comando dice que falta, el entorno del contenedor no la trae.
- Salida: `0` si salió bien, `1` si rechazó el cambio (clave o iglesia que no existe) y `2` si faltó algún dato.

## 4.2. Registro de iglesias: pendientes y activación

Una iglesia nueva se registra sola en `/registro` y queda **en revisión** hasta que Alfolí la activa (ADR 0080). Los comandos corren desde fuera del contenedor, con `docker exec` (Ops), y usan `DATABASE_URL`, el rol dueño, como `flags.ts`:

```
docker exec <contenedor> node_modules/.bin/tsx --tsconfig tsconfig.json scripts/church-pending.ts
docker exec <contenedor> node_modules/.bin/tsx --tsconfig tsconfig.json scripts/church-activate.ts --iglesia <id> --por <quién>
```

- `church-pending` imprime una línea por iglesia pendiente, con campos separados por tabulador: id, fecha de registro (hora de Bogotá, `AAAA-MM-DD`), nombre, ciudad y representante. Sin pendientes dice `No hay iglesias pendientes.`. Sale con `0`.
- `church-activate` pasa la iglesia a activa y llena su fecha de activación. `--iglesia` (el id de la lista) y `--por` (`eliab`, `ops`) son obligatorios; sin ellos sale con `2` y no escribe nada. Una id que no existe o una iglesia retirada se rechaza (`1`); activar una que ya está activa no cambia nada. El tesorero que está en la pantalla «Su iglesia está en revisión» toca «Revisar de nuevo» o entra otra vez, y llega a Inicio.
- La activación queda en la bitácora de la iglesia (escrita por «Sistema», con el operador en el registro) y en la bitácora del sistema.
- Cobrar y verificar a la iglesia se hace antes de activarla: Alfolí no cobra por su cuenta.

**Qué suma Ops a su chequeo diario:** correr `church-pending` y, si imprime iglesias, avisar a Eliab por Telegram con la cantidad y el nombre y la ciudad de cada una (el id no hace falta en el aviso). Si dice `No hay iglesias pendientes.`, no avisa. Quien activa es Eliab o quien él diga, con `--por`.

**Encender el registro** (orden): `flags on legal-texts --por <quién>` para todas las iglesias (sin él el registro no puede guardar la aceptación y rechaza), después `flags on public-legal-pages --por <quién>` (los enlaces a términos y aviso en el ingreso) y por último `flags on church-signup --por <quién>`. Apagar `church-signup` cierra `/registro` (404) y quita «Registrar una iglesia» del ingreso; las iglesias ya registradas siguen.

**Límite de intentos:** 5 por hora y por IP, contados en memoria (empiezan de cero al reiniciar). `SIGNUP_MAX_ATTEMPTS` cambia el máximo. La IP sale de `X-Forwarded-For` con las mismas reglas de la sección 5: si hay otro proxy delante de Traefik, `AUTH_TRUSTED_PROXIES` debe llevarlo, o todos los registros compartirían un solo cubo.

## 4.3. Retirar una iglesia, entregar su Excel, reactivarla y borrar sus datos

Cuando una iglesia deja Alfolí (ADR 0082) se le entrega su libro y 30 días después se borran sus datos. Los tres comandos corren desde fuera del contenedor, con `docker exec` (Ops), con `DATABASE_URL` (el rol dueño), y piden siempre `--iglesia <id>` y `--por <quién>` (`eliab`, `ops`); sin ellos salen con `2` y no hacen nada. Salida: `0` bien, `1` rechazado con el motivo, `2` falta algún dato.

**Antes de la primera vez:** crear la carpeta de los Excel en un **volumen persistente** del contenedor (el sistema de archivos del contenedor se pierde al redesplegar) y cargar `ALFOLI_WITHDRAWAL_DIR` con su ruta absoluta. Debe quedar **fuera del repo** (el comando se niega si está dentro del directorio donde corre) y solo para el usuario del proceso: el comando crea la carpeta con permisos `700` y cada archivo con `600`, y vuelve a poner `700` a una carpeta que ya exista. El archivo se llama `<id de la iglesia>-<AAAA-MM-DD>.xlsx` y trae todos los datos de la iglesia: tratarlo como dato personal, sin copiarlo a chats ni a correos.

1. **Retirar** (el día en que la iglesia lo pide, por escrito):

   ```
   docker exec <contenedor> node_modules/.bin/tsx --tsconfig tsconfig.json scripts/church-withdraw.ts --iglesia <id> --por <quién>
   ```

   Marca la iglesia `WITHDRAWN` con la fecha de hoy (hora de Bogotá), cierra las sesiones de sus usuarios que no tienen otra iglesia, deja el Excel en la carpeta y escribe `church.withdrawn` en la bitácora de la iglesia y en la del sistema. Todo en una transacción: si el Excel falla, la iglesia sigue activa y no queda archivo. Imprime la ruta del Excel y la fecha desde la que se pueden borrar los datos. Una iglesia en revisión o ya retirada se rechaza.
2. **Entregar el Excel:** copiar el archivo desde el volumen y entregarlo al representante de la iglesia por un canal que Eliab decida (nunca por un canal público ni adjunto a un issue). Después de entregarlo, borrar la copia del servidor es decisión de Eliab: el borrado de los datos de la iglesia no toca esa carpeta, así que el archivo se queda hasta que alguien lo quite a mano. Anotar la entrega.
3. **Reactivar**, si se arrepiente antes de la fecha del borrado:

   ```
   docker exec <contenedor> node_modules/.bin/tsx --tsconfig tsconfig.json scripts/church-reactivate.ts --iglesia <id> --por <quién>
   ```

   La iglesia vuelve a `ACTIVE` sin fecha de retiro y sus usuarios entran otra vez. Se niega si la iglesia no está retirada o si ya llegó la fecha del borrado. Si se reactiva, borrar a mano el Excel de la carpeta.
4. **Borrar a los 30 días:** desde el día de la fecha del borrado (el día del retiro más 30, hora de Bogotá, la que ve la iglesia en su pantalla) y no antes:

   ```
   docker exec <contenedor> node_modules/.bin/tsx --tsconfig tsconfig.json scripts/church-purge.ts --iglesia <id> --por <quién>
   ```

   Se niega si la iglesia no está retirada o si no llegó esa fecha, y no borra nada. Si procede, en una sola transacción borra todas las filas de la iglesia en todas las tablas, **su bitácora incluida**, y sus usuarios que no tengan otra iglesia, con su correo, su clave y sus sesiones; si algo falla, no se borra nada. Nunca borra al usuario «Sistema» ni toca a otra iglesia. Imprime cuántos usuarios borró y deja `church.purged` en la bitácora del sistema (`system_audit_logs`, sin iglesia): el id de la iglesia, la fecha, quién lo hizo y los conteos. No hay vuelta atrás: confirmar que el `<id>` es el mismo del retiro (`church.withdrawn` en la bitácora del sistema) antes de correrlo. Mientras corre toma un candado sobre unas tablas y espera hasta 15 segundos; si la app las tiene ocupadas y falla por eso, no borró nada y se repite.
5. **Las copias de seguridad** no se editan: vencen solas (spec #371, texto legal 13). El borrado no las toca.

**Aviso al entrar:** el flag `church-withdrawal` (se enciende con `flags on church-withdrawal --por <quién>`, en general o por iglesia) hace que quien acierta su correo y su clave siendo de una iglesia retirada vea en el ingreso «<iglesia> ya no usa Alfolí. Sus datos se borran el <fecha>.» y no entre. Apagado, entra y ve la pantalla «<iglesia> ya no usa Alfolí», con la misma fecha. Los comandos de esta sección no dependen del flag.

## 4.4. Entregar a mano el enlace para restablecer la clave

Cuando el correo del **Enlace para restablecer** no llega (ADR 0089), el Operador lo genera y lo entrega a mano. El comando corre desde fuera del contenedor, con `docker exec` (Ops):

```
docker exec <contenedor> node_modules/.bin/tsx --tsconfig tsconfig.json scripts/user-reset-password.ts --correo <correo> --por <quién>
```

- Imprime un enlace igual al del correo: sirve una sola vez, vence en una hora y anula el anterior. No pide ni muestra ninguna clave.
- **El enlace es una llave de la cuenta.** Entregarlo solo a la persona dueña de ese correo, después de confirmar que es ella (por ejemplo, devolviendo la llamada a un número que ya se conozca), y por un canal seguro y privado: nunca en un grupo, en un issue ni en un chat con un bot. No guardar la salida en un archivo.
- `--correo` y `--por` (`eliab`, `ops`) son obligatorios. Usa `DATABASE_URL` (el rol dueño) y `BETTER_AUTH_URL`, la misma dirección de los correos; sin alguna de las dos no genera nada.
- Con un correo sin cuenta, o de una iglesia retirada, dice por qué y no genera nada.
- Queda en la bitácora del sistema (`system_audit_logs`, acción `user.resetLinkIssued`) quién lo corrió, para qué usuario (su id) y a qué hora, sin el enlace.
- El **Límite de intentos** del pedido por la pantalla no aplica al comando.
- Con el flag `password-reset` apagado genera el enlace y advierte que la pantalla no abrirá hasta encenderlo (`flags on password-reset --por <quién>`); el enlace sigue venciendo a la hora indicada.
- Salida: `0` si imprimió el enlace, `1` si no hay a quién dárselo y `2` si faltó algún dato.

## 5. Límite de intentos de entrada y proxies

El límite de 5 intentos por minuto e IP usa `X-Forwarded-For`. Si el encabezado no trae exactamente una IP, Better Auth usa un solo cubo para todos y un tercero podría dejar fuera al tesorero. Traefik, como único proxy delante de la app, pone una sola IP, y en ese caso no hace falta configurar nada.

Si hay otro proxy delante de Traefik (por ejemplo un CDN), fija `AUTH_TRUSTED_PROXIES` con las IPs o rangos CIDR de esos proxies, separados por coma, y no uses rangos privados amplios que cubran a los clientes.

Comprobación tras desplegar, desde fuera de la red del VPS: haz 6 intentos de entrada con una clave errónea contra `https://<subdominio>/api/auth/sign-in/email` y confirma que el sexto da 429, y que enseguida entra sin problema el tesorero desde otra IP.

Repite los 6 intentos con `-H 'X-Forwarded-For: 1.2.3.4'` y confirma que el tesorero sigue entrando desde otra IP. Si Traefik acepta ese encabezado del cliente (`forwardedHeaders.insecure`), la cadena queda con dos IPs y todos comparten un solo cubo: el tesorero no entraría. En ese caso fija `AUTH_TRUSTED_PROXIES` con la red de Docker de Traefik.

## 6. Actualizar

Un push a `main` publica una imagen nueva; el despliegue en Coolify (manual por ahora) la descarga, aplica las migraciones pendientes y reinicia.

Los respaldos de la base de producción (copias diaria y semanal, restauración de prueba) están en [respaldos.md](respaldos.md).
