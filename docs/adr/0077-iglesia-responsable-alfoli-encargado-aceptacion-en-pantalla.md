# Iglesia responsable, Alfolí encargado, aceptación en pantalla

Amplía el [0029](0029-el-aviso-de-privacidad-lleva-version.md). La iglesia es la responsable de los datos de sus miembros y Alfolí los trata por cuenta de ella, como encargado; de los datos de los tesoreros y pastores, Alfolí es el responsable (spec [#371](https://github.com/EliabLM/alfoli-app/issues/371)). Eso se dice en tres textos, cada uno con su versión, y el tesorero los acepta en pantalla.

## Los tres textos

- `TERMS`: términos de servicio y contrato de transmisión de datos. Los acepta la iglesia.
- `ALFOLI_NOTICE`: aviso de privacidad de Alfolí. Lo acepta el propio usuario.
- `CHURCH_NOTICE`: aviso de privacidad de la iglesia. Lo acepta la iglesia.

Cada uno vive en el dominio: la versión en `LEGAL_TEXT_VERSIONS` y el texto en `src/domain/legal-text-sources/`, tal como lo entregó el spec, con campos entre corchetes. `renderLegalText` los llena con los datos de la iglesia (`Church`, ADR 0076) y los de Alfolí. Para subir la versión de un solo texto se cambia su entrada de `LEGAL_TEXT_VERSIONS`: solo ese se vuelve a pedir.

## Cómo queda la aceptación

- Una fila de `privacy_acceptances` por texto y versión, con `text_type`, `text_version`, la fecha (`accepted_at`) y `represents_church`. Es el mismo registro de solo agregar del 0029: el rol de la app no tiene `UPDATE` ni `DELETE`.
- **La declaración de representación va dentro de la casilla de los términos.** Quien la marca declara que es tesorero y actúa en nombre del representante legal o pastor responsable; la fila de `TERMS` guarda `represents_church = true` con su fecha. No hay una casilla aparte.
- `notice_version` de una fila nueva es `TIPO:versión` (`acceptanceKey`). Así el índice único que ya existía, `(church_id, user_id, notice_version)`, sigue haciendo que aceptar dos veces deje una sola fila, y la versión anterior de la app, que escribe `notice_version` sin los campos nuevos, sigue funcionando con la base migrada.
- **Lo aceptado del aviso provisional no cuenta.** Esas filas no tienen `text_type`: `pendingLegalTexts` solo mira las que lo tienen. No se tocan ni se borran.
- Cada texto aceptado deja `legal.accepted` en la bitácora, en la misma transacción, con el tipo, la versión y la declaración (ADR 0026).
- **Solo el tesorero acepta**, con la iglesia `ACTIVE` ([0076](0076-una-iglesia-que-no-esta-activa-no-escribe.md)) y el flag encendido: `acceptLegalTexts`. El servicio rechaza si falta marcar algún texto pendiente.
- **`recordLegalAcceptance(tx, …)` no comprueba nada de eso.** Escribe las filas y la bitácora dentro de la transacción que le den, para que el registro de una iglesia (#377), que nace `PENDING`, guarde la aceptación junto con la iglesia y el tesorero.

## Qué hace la app con ellas

- `requireAppAccess` manda a `/privacidad` al tesorero con algún texto pendiente y, la primera vez, al pastor.
- **El pastor no acepta nada.** Lee los tres y toca «Entendido». Que ya los leyó se recuerda en la cookie `alfoli_legal_seen`, con su id y las versiones vigentes (`legalSeenToken`): al subir una versión, el pastor vuelve a verlos. Es un recuerdo del navegador, no una aceptación: no hay fila ni bitácora, y en otro navegador los vuelve a ver una vez.
- Todos, también el pastor, los releen en Más → Textos legales (`/textos-legales`).
- La pantalla pide una casilla por texto. «Aceptar y continuar» siempre está activo: con algo sin marcar, no envía, pone en rojo esas tarjetas y dice qué falta.

## Datos que faltan

- **Contacto de Alfolí.** Dirección, ciudad, teléfono y correo salen de las variables `ALFOLI_LEGAL_ADDRESS`, `ALFOLI_LEGAL_CITY`, `ALFOLI_LEGAL_PHONE` y `ALFOLI_LEGAL_EMAIL`, nunca del repo, que es público. Si falta alguna, la app no se cae: el texto muestra `[por completar: …]` y el log del servidor dice cuáles faltan (`legal_contact_missing`, una vez por proceso). Cómo cargarlas: [`docs/deployment/coolify.md`](../deployment/coolify.md).
- **Datos de la iglesia.** Una iglesia que existía antes de los datos de la iglesia no los tiene. El tesorero no queda bloqueado: `/iglesia` está detrás de la misma entrada que pide los textos, así que exigirlos antes de aceptar lo dejaría sin salida. Los textos muestran el mismo hueco `[por completar: …]`, la pantalla dice qué datos faltan y dónde completarlos, y como los textos se llenan al leerlos, quedan completos apenas la iglesia los escribe. El NIT, que es opcional, se lee «sin NIT»; si no hay contacto para consultas se usan el correo y el teléfono de la iglesia.
- **Enlaces a la política.** Con el flag público `public-legal-pages` encendido, el enlace es la dirección de la página pública ([0079](0079-las-paginas-publicas-buscan-la-iglesia-por-su-identificador-corto.md)); apagado, queda el hueco `[por completar: …]`, porque la dirección daría 404.

## Quitar el flag

`legal-texts` ([0075](0075-lo-nuevo-llega-apagado-por-iglesia.md)) deja el camino viejo aparte, para borrarlo sin tocar lo nuevo: el aviso provisional (`PRIVACY_NOTICE`, `PRIVACY_NOTICE_VERSION`, `mustAcceptPrivacyNotice`, `authorizationTemplate` en `src/domain/privacy.ts`), `src/app/privacidad/accept-form.tsx`, `plantilla/route.ts`, `acceptPrivacyNotice` y `acceptedPrivacyVersion` en `src/server/privacy.ts`, la rama `else` de `requireAppAccess`, la parte de `page.tsx` que muestra el aviso provisional, el enlace de la plantilla en Miembros y en Más. Las filas aceptadas del aviso provisional se quedan en la tabla.

## Considered Options

- **Una casilla para los tres textos y otra para la declaración:** el spec pide aceptar cada uno por su versión; con una sola casilla no se puede volver a pedir solo el que cambió.
- **Una casilla aparte para la declaración:** la declaración es parte de aceptar los términos en nombre de la iglesia; va dentro de esa casilla.
- **Botón apagado hasta marcar todo:** no dice qué falta; el botón activo con el error sí.
- **Una tabla nueva de aceptaciones:** la versión anterior de la app lee `privacy_acceptances`; sumarle columnas con vacío no la rompe y el registro de solo agregar ya existe.
- **Guardar en la base que el pastor leyó los textos:** el pastor no acepta, así que no hay nada que probar; la cookie alcanza para no mostrarlos cada vez. Si Eliab quiere constancia de lectura, es una tabla aparte.
- **Bloquear la aceptación si faltan datos de la iglesia:** deja sin salida a una iglesia antigua (ver arriba).
- **Elegida:** tres textos con versión propia, una fila por texto, la declaración en la casilla de los términos y el servicio listo para que el registro guarde la aceptación en su transacción.

Aplica a: `src/domain/legal-texts.ts`, `src/domain/legal-text-sources`, `src/server/legal-texts.ts`, `src/server/legal-contact.ts`, `src/server/current.ts`, `src/app/privacidad`, `src/app/(app)/textos-legales`, `prisma/migrations` y `docs/deployment`.
