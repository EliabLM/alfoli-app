# Despliegue en Coolify

La imagen la construye GitHub Actions (`.github/workflows/build-push.yml`) y queda en `ghcr.io/eliablm/alfoli-app` con las etiquetas `latest` y el SHA del commit. La base de Node sale de Amazon ECR Public (`public.ecr.aws/docker/library/node`) y BuildKit del espejo de Google (`mirror.gcr.io`): la construcción no descarga nada de Docker Hub. En el VPS no se construye nada. Al arrancar, el contenedor aplica las migraciones con el rol dueño (`DATABASE_URL`) y luego inicia el servidor con el rol de la app (`DATABASE_URL_APP`).

Estos pasos los hace Eliab u `ops`; el desarrollo no toca Coolify ni los secretos.

## 1. Imagen en GHCR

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

   Las cuatro `ALFOLI_LEGAL_` son los datos de contacto que llenan los textos legales (ADR 0077). Son datos personales de quien presta el servicio: se cargan solo en Coolify, nunca en el repo, que es público. Si falta alguna la app no se cae: el texto muestra `[por completar: …]` donde iba el dato y el log del servidor escribe una línea `legal_contact_missing` con los nombres que faltan. Se leen en cada petición, así que basta reiniciar el contenedor tras cambiarlas. Los textos solo se ven con el flag `legal-texts` encendido.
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

## 5. Límite de intentos de entrada y proxies

El límite de 5 intentos por minuto e IP usa `X-Forwarded-For`. Si el encabezado no trae exactamente una IP, Better Auth usa un solo cubo para todos y un tercero podría dejar fuera al tesorero. Traefik, como único proxy delante de la app, pone una sola IP, y en ese caso no hace falta configurar nada.

Si hay otro proxy delante de Traefik (por ejemplo un CDN), fija `AUTH_TRUSTED_PROXIES` con las IPs o rangos CIDR de esos proxies, separados por coma, y no uses rangos privados amplios que cubran a los clientes.

Comprobación tras desplegar, desde fuera de la red del VPS: haz 6 intentos de entrada con una clave errónea contra `https://<subdominio>/api/auth/sign-in/email` y confirma que el sexto da 429, y que enseguida entra sin problema el tesorero desde otra IP.

Repite los 6 intentos con `-H 'X-Forwarded-For: 1.2.3.4'` y confirma que el tesorero sigue entrando desde otra IP. Si Traefik acepta ese encabezado del cliente (`forwardedHeaders.insecure`), la cadena queda con dos IPs y todos comparten un solo cubo: el tesorero no entraría. En ese caso fija `AUTH_TRUSTED_PROXIES` con la red de Docker de Traefik.

## 6. Actualizar

Un push a `main` publica una imagen nueva; el despliegue en Coolify (manual por ahora) la descarga, aplica las migraciones pendientes y reinicia.
