# Despliegue en Coolify

La imagen la construye GitHub Actions (`docs/deployment/build-push.yml`, pendiente de moverlo a `.github/workflows/`) y queda en `ghcr.io/eliablm/alfoli-app` con las etiquetas `latest` y el SHA del commit. En el VPS no se construye nada. Al arrancar, el contenedor aplica las migraciones con el rol dueño (`DATABASE_URL`) y luego inicia el servidor con el rol de la app (`DATABASE_URL_APP`).

Estos pasos los hace Eliab u `ops`; el desarrollo no toca Coolify ni los secretos.

## 1. Imagen en GHCR

0. Instalar el workflow: `git mv docs/deployment/build-push.yml .github/workflows/build-push.yml` y subirlo con una cuenta con permiso `workflow` (el token de los agentes no lo tiene). Ajusta el `paths` si hace falta.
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

   El servidor no arranca sin `DATABASE_URL_APP`, `BETTER_AUTH_SECRET` y `BETTER_AUTH_URL`; el contenedor no arranca sin `DATABASE_URL`.
4. Chequeo de salud: ruta `/api/health`, puerto 3000. Responde `200 {"ok":true,"database":"up"}` con la base arriba y `503 {"ok":false,"database":"down"}` si no. La imagen trae además su propio `HEALTHCHECK`. `ops` puede usar la misma ruta en su revisión diaria.
5. Desplegar. El primer arranque contra una base vacía aplica todas las migraciones; si una falla, el contenedor termina y la app no inicia.

## 4. Primera iglesia

Desde un shell del contenedor (o con la imagen y las mismas variables): `node_modules/.bin/tsx --tsconfig tsconfig.json scripts/create-church.ts --iglesia "<nombre>" --nombre "<tesorero>" --correo <correo>`. Pide la clave sin mostrarla.

## 5. Límite de intentos de entrada y proxies

El límite de 5 intentos por minuto e IP usa `X-Forwarded-For`. Si el encabezado no trae exactamente una IP, Better Auth usa un solo cubo para todos y un tercero podría dejar fuera al tesorero. Traefik, como único proxy delante de la app, pone una sola IP, y en ese caso no hace falta configurar nada.

Si hay otro proxy delante de Traefik (por ejemplo un CDN), fija `AUTH_TRUSTED_PROXIES` con las IPs o rangos CIDR de esos proxies, separados por coma, y no uses rangos privados amplios que cubran a los clientes.

Comprobación tras desplegar, desde fuera de la red del VPS: haz 6 intentos de entrada con una clave errónea contra `https://<subdominio>/api/auth/sign-in/email` y confirma que el sexto da 429, y que enseguida entra sin problema el tesorero desde otra IP.

Repite los 6 intentos con `-H 'X-Forwarded-For: 1.2.3.4'` y confirma que el tesorero sigue entrando desde otra IP. Si Traefik acepta ese encabezado del cliente (`forwardedHeaders.insecure`), la cadena queda con dos IPs y todos comparten un solo cubo: el tesorero no entraría. En ese caso fija `AUTH_TRUSTED_PROXIES` con la red de Docker de Traefik.

## 6. Actualizar

Un push a `main` publica una imagen nueva; el despliegue en Coolify (manual por ahora) la descarga, aplica las migraciones pendientes y reinicia.
