# Los correos salen de una plantilla común, con HTML y texto plano en el mismo envío

Los dos correos de la clave ([0089](0089-alfoli-envia-correos-con-resend-y-el-restablecimiento-no-revela-cuentas.md), [0090](0090-el-restablecimiento-es-un-servicio-propio-y-el-correo-sale-despues-de-responder.md); issue [#466](https://github.com/EliabLM/alfoli-app/issues/466)) salían en texto plano. Ahora llevan la identidad de Alfolí, y todo correo nuevo se arma con la misma base.

## Cómo funciona

- **`src/server/mail-template.ts` es la base.** Es pura: funciones que devuelven texto, sin red ni entorno. `mailLayout` pone la marca en texto («A» y «Alfolí»), la tarjeta de 600 px, el título (el asunto) y el pie; las piezas son `mailHeading`, `mailParagraph`, `mailButton`, `mailLinkLine`, `mailNotice` y `mailRule`.
- **El escape vive en las piezas.** Cada pieza recibe texto simple y lo pasa por `escapeHtml`; el enlace de un botón o de un `href` se escapa también. Solo `mailLink` devuelve HTML ya armado (`RawHtml`), y `mailParagraph` y `mailNotice` lo dejan pasar sin escaparlo otra vez. Quien arma un correo nuevo no escapa a mano.
- **Tablas y estilos en línea,** sin imágenes, hojas externas ni rastreo: se lee con las imágenes bloqueadas. El modo oscuro va con `prefers-color-scheme` y `[data-ogsc]`; el botón lleva VML para Outlook.
- **Los colores de la plantilla son fijos,** en hexadecimal: un cliente de correo no lee los tokens de `globals.css` ni variables CSS, y el modo oscuro se escribe a mano en la hoja de estilos. Por eso `mail-template.ts` es la excepción de [0053](0053-los-colores-salen-de-los-tokens.md) en `fixed-colours.test.ts`, junto a los archivos de la marca.
- **Cada correo es `{ to, subject, text, html }`.** El texto plano es el texto aprobado y el HTML lo repite; el mailer manda las dos partes en un envío (`text` y `html` a Resend). Con `ALFOLI_MAIL_LOG` la línea `mail_outbox` también lleva `html`.
- **Cada correo vive en su módulo de `src/server/`** (hoy, `password-reset-mail.ts`), que usa la base; el dominio solo conserva el tipo `Mail`.

## Considered Options

- **Armar el HTML en el dominio, como antes:** el dominio no debe saber de tablas ni de colores.
- **Una librería de plantillas (MJML, React Email):** una dependencia y un paso de compilación para dos correos.
- **Escapar al final, sobre el HTML completo:** rompería el que ya lleva marcado; escapar en cada pieza no deja pasar nada sin escapar.
- **Elegida:** base pura en `src/server`, piezas que escapan, y texto plano y HTML en el mismo envío.

Aplica a: `src/server/mail-template.ts`, `src/server/password-reset-mail.ts`, `src/server/mailer.ts`, `src/server/password-reset.ts` y `src/domain/password-reset.ts`.
