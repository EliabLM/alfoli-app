# El restablecimiento de la clave es un servicio propio, y el correo sale después de responder

El **Restablecimiento de la clave** ([0089](0089-alfoli-envia-correos-con-resend-y-el-restablecimiento-no-revela-cuentas.md), issue [#415](https://github.com/EliabLM/alfoli-app/issues/415)) no usa el que trae Better Auth 1.7: lo hace el servicio, sobre la misma tabla `verifications`, y las rutas de Better Auth para eso responden 404.

## Por qué no el de Better Auth

`/request-password-reset` y `/reset-password` cumplen la mitad: el enlace vence (`resetPasswordTokenExpiresIn`), se gasta al usarlo y `revokeSessionsOnPasswordReset` cierra las sesiones. Pero:

- **Pedir otro no anula el anterior:** cada pedido crea una fila nueva y las viejas siguen sirviendo hasta vencer.
- **No sabe del flag ni del estado de la iglesia:** la ruta queda abierta aunque el flag esté apagado, y a una iglesia retirada le crearía el enlace antes de que el envío pudiera negarse.
- **Espera el envío:** `sendResetPassword` corre dentro de la petición salvo que se configuren tareas de fondo, y el camino sin cuenta no lo hace; el tiempo de respuesta diría si el correo tiene cuenta.

Completarlo exigía un gancho para cada cosa y dejaba una ruta pública que no pasa por el flag. El servicio propio es corto y el comando `user:reset-password` (#418) llama la misma función.

## Cómo funciona

- **Rutas de Better Auth cerradas siempre.** `disabledPaths` compara la ruta exacta y no alcanza a `/reset-password/:token`, así que un complemento (`closedAuthRoutes`, `src/server/closed-auth-routes.ts`) responde 404 a `/request-password-reset`, `/reset-password` y sus subrutas. `src/server/auth.int.test.ts` lo prueba.
- **El token** son 32 bytes al azar en base64url. En `verifications` va solo su SHA-256, con el prefijo `password-reset:` en `identifier` y el id del usuario en `value`: la base no sirve para armar un enlace. No hay migración.
- **Pedir otro borra el anterior** en la misma transacción, con la fila del usuario bloqueada (`FOR UPDATE`), para que dos pedidos a la vez dejen uno solo.
- **Usarlo lo borra** con la condición de que no haya vencido; si no borró una fila, el enlace ya no sirve. Así dos envíos a la vez cambian la clave una sola vez. En la misma transacción cambia la credencial (con `hashPassword` de Better Auth, como el alta) y borra todas las sesiones del usuario.
- **La iglesia retirada** no recibe el enlace, y el que se pidió antes del retiro deja de servir. Una en revisión sí lo recibe. Un usuario sin iglesia (el usuario Sistema) se trata como un correo sin cuenta.
- **La respuesta no espera nada que dependa de la cuenta.** `requestPasswordReset` comprueba el flag y la forma del correo y responde; buscar al usuario, crear el token y enviar el correo van en `defer`, que la server action llena con `after()` de Next y las pruebas con una cola. Con o sin cuenta, la respuesta hace lo mismo. Un fallo deja en el registro del servidor una línea `password_reset_mail_failed` con el nombre y el mensaje del error, nunca el enlace.
- **El enlace va en la ruta** (`/clave-nueva/<token>`), como el de la invitación ([0039](0039-nadie-se-registra-solo.md)). La página pide `no-referrer`.
- **El límite de intentos** (#416) se comprueba en `requestPasswordReset`, después del flag y de la forma del correo y antes de `defer`: 3 pedidos por correo y 10 por IP cada hora, con `createAttemptLimiter` ([0080](0080-el-registro-de-una-iglesia-es-un-alta-propia-con-limite.md)) y la IP de [0040](0040-los-intentos-de-entrada-se-cuentan-por-ip.md). Primero la IP: si ya pasó su máximo, el pedido no gasta el del correo, para que una conexión frenada no deje sin enlace a otra persona. Si pasa la IP y lo frena el correo, sí gasta el de la IP. Un pedido frenado responde `{ ok: true }` y no programa nada: no envía ni anula el enlace anterior. El correo se cuenta por su SHA-256, para que cada clave ocupe lo mismo. `PASSWORD_RESET_MAX_ATTEMPTS_PER_EMAIL` y `PASSWORD_RESET_MAX_ATTEMPTS_PER_IP` cambian los máximos.
- **El comando de respaldo** (#418, `scripts/user-reset-password.ts`) llama `handOutResetLink`, que usa `issueResetLink` y escribe `user.resetLinkIssued` en la Bitácora del sistema dentro de la transacción que crea el token: sin registro no hay enlace. No pasa por el límite de intentos ni exige el flag; con el flag apagado advierte. Sin `BETTER_AUTH_URL` no genera nada.
- **El cambio queda en la Bitácora en la misma transacción** (#417): `resetPassword` escribe `user.passwordReset`, sin `before` ni `after`, en la iglesia del usuario, la misma que muestra la app (la de su primera membresía; hoy nadie puede tener dos). Si el registro no se puede escribir, la clave no cambia y el enlace sigue sirviendo. No pasa por `requireActiveChurch`: una iglesia en revisión también cambia la clave, y queda anotado ([0076](0076-una-iglesia-que-no-esta-activa-no-escribe.md)). Pedir el enlace no escribe nada.
- **El aviso «Su clave de Alfolí cambió»** sale en `defer`, después de la transacción, con la fecha y la hora en Colombia y el correo de `ALFOLI_LEGAL_EMAIL`; sin esa variable va sin la frase de contacto. Si falla, la clave queda cambiada y el registro del servidor dice `password_changed_mail_failed`.

## El servicio de correo

`mailerFrom(env)` (`src/server/mailer.ts`) elige con las variables de entorno:

| Variables | Envío |
| --- | --- |
| `RESEND_API_KEY` y `ALFOLI_MAIL_FROM` | A la API de Resend con `fetch`, sin dependencia nueva. Una respuesta que no es 2xx es `MailSendError`, con el estado y sin el correo. |
| Sin `RESEND_API_KEY`, fuera de producción | Una línea `mail_outbox {"to","subject","text","html"}` en el registro del servidor. |
| Sin `RESEND_API_KEY`, con `ALFOLI_MAIL_LOG` | La misma línea, y además al final del archivo que nombra. Lo usan Playwright (`.e2e/mail.log`) y `pnpm verify` (`.verify/mail.log`), que corren el build de producción. |
| Sin `RESEND_API_KEY` en producción, o con la llave sin `ALFOLI_MAIL_FROM` | Falla al enviar con `MailNotConfiguredError`, que nombra la variable que falta. No escribe el correo ni el enlace. |

`ALFOLI_MAIL_LOG` no se carga en producción: con él, el registro llevaría los enlaces.

## Considered Options

- **El de Better Auth con ganchos** (`sendResetPassword` que borre los anteriores, que se niegue con la iglesia retirada, tareas de fondo y un `onRequest` que mire el flag): más piezas que el servicio y una ruta pública más.
- **Una tabla propia para los tokens:** necesitaría migración, y `verifications` ya existe para esto y la lee el rol de la app.
- **Esperar el envío y que el camino sin cuenta duerma lo mismo:** el tiempo de Resend varía; no esperarlo es más simple y no se nota.
- **El paquete `resend`:** una dependencia para un solo `POST`.
- **El token en la consulta (`?token=`):** igual queda en la dirección; la ruta sigue el patrón de la invitación.
- **Elegida:** servicio propio sobre `verifications`, rutas de Better Auth cerradas, envío después de responder y un correo que se elige por variables.

Aplica a: `src/domain/password-reset.ts`, `src/server/password-reset.ts`, `src/server/mailer.ts`, `src/server/attempt-limit.ts`, `src/server/closed-auth-routes.ts`, `src/server/auth.ts`, `scripts/user-reset-password.ts`, `src/app/olvide-mi-clave`, `src/app/clave-nueva`, `src/app/login`, `playwright.config.ts`, `e2e/mail-log.ts`, `scripts/verify/server.ts` y `docs/deployment`.
