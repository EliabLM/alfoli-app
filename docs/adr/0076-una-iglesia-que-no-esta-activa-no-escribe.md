# Una iglesia que no está activa no escribe

La iglesia tiene un estado: `PENDING` (en revisión), `ACTIVE` o `WITHDRAWN` (retirada), spec [#371](https://github.com/EliabLM/alfoli-app/issues/371). Solo la `ACTIVE` escribe: una en revisión espera que Alfolí la active y una retirada ya no usa la app. Las dos siguen leyendo.

## Cómo funciona

- **Un solo punto por donde pasa toda escritura.** `requireActiveChurch(tx, churchId)`, en `src/server/treasury/context.ts`, lee el estado dentro de la misma transacción y lanza `NotAllowedError` con el mensaje de `writeRejection` (`src/domain/church-details.ts`): «Su iglesia está en revisión: todavía no puede registrar nada.» o «Esta iglesia ya no usa Alfolí.». Lo llaman `asTreasurer` (toda escritura de tesorería, antes de mirar el rol), `inActiveChurchOf` (las escrituras del usuario en el perfil: nombre y clave), `acceptPrivacyNotice` y `acceptInvitation`. Un servicio nuevo que escribe usa `asTreasurer` o `inActiveChurchOf`; si no puede, llama `requireActiveChurch` él mismo. La excepción es el cambio de clave con el enlace ([0090](0090-el-restablecimiento-es-un-servicio-propio-y-el-correo-sale-despues-de-responder.md)): es de la cuenta, una iglesia en revisión también lo hace y su registro en la bitácora se escribe.
- **No hay una lista que mantener a mano.** `src/server/church-status.int.test.ts` recorre `treasuryWrites` (`src/test/treasury-writes.ts`), la misma lista que obliga a clasificar cada función exportada de tesorería como lectura o escritura (`pastor-read-only.int.test.ts`). Un export nuevo sin clasificar rompe esa prueba, y uno clasificado como escritura se prueba contra las dos iglesias sin activar.
- **El mensaje llega como cualquier rechazo.** `NotAllowedError` es un `TreasuryError`: la server action lo devuelve en el aviso de error de siempre.
- **El layout** (`src/app/(app)/layout.tsx`) pinta la pantalla completa de la iglesia en revisión o retirada, sin menú (`church-status-screen.tsx`). `requireAppAccess` no manda a aceptar el aviso de privacidad a una iglesia que no está activa: esa aceptación también se rechazaría.
- **No va detrás de un flag.** El estado es seguridad, no una función visible. Hoy toda iglesia es `ACTIVE`: la migración deja ese valor por defecto, así que la versión anterior de la app, que inserta iglesias sin la columna, también las crea activas. Nada cambia a la vista hasta que el registro (#377) cree iglesias `PENDING`. El alta por comando (`church:create`) crea la iglesia `ACTIVE` con su fecha de alta (`activated_at`); las que ya existían quedan sin esa fecha y la pantalla usa la de creación.
- **Migración solo aditiva** ([0075](0075-lo-nuevo-llega-apagado-por-iglesia.md)): el tipo `ChurchStatus` y las columnas nuevas de `churches` (datos de contacto y fechas) admiten vacío en la base; el formulario de «Datos de la iglesia» las exige, la base no, porque las iglesias que ya existen no las tienen.

## Considered Options

- **Comprobar el estado en cada server action:** una acción que se olvide escribe. El punto común no deja nada afuera.
- **Rechazar solo en el layout:** una server action se llama sin pasar por el layout (ADR 0075 dice lo mismo de los flags).
- **Una política de RLS por estado:** el rechazo llegaría como un error de la base, sin el mensaje que lee el tesorero.
- **Elegida:** la comprobación en el contexto de escritura del servicio y la pantalla en el layout.

Aplica a: `src/server/treasury/context.ts`, `src/server/privacy.ts`, `src/server/profile.ts`, `src/server/treasury/team.ts`, `src/server/churches.ts`, `src/server/current.ts`, `src/domain/church-details.ts`, `src/app/(app)/layout.tsx` y `prisma/migrations`.
