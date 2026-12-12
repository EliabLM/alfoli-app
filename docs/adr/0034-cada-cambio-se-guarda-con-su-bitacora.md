# Cada cambio se guarda en una transacción, con su registro en la bitácora

Las server actions no escriben en la base: llaman al servicio de tesorería o, en los casos de la lista de abajo, a otro módulo de `src/server`. Cada operación que escribe saca la iglesia de la membresía del usuario, comprueba el rol, carga el estado, le pregunta al dominio ([0027](0027-el-dominio-decide-y-el-servicio-guarda.md)) y guarda el resultado junto con su registro en la bitácora, todo en una transacción. Si algo falla, no queda ni el cambio ni su registro.

- **Solo escribe el tesorero** (`asTreasurer`). El rol se comprueba antes de mirar los datos. La prueba `pastor-read-only.int.test.ts` falla mientras una función nueva del servicio no esté clasificada como lectura o como escritura, y comprueba que cada una de las escrituras rechaza al pastor.
- **Un cambio que no cambia nada** no guarda ni deja registro en los catálogos, el nombre del usuario, los saldos iniciales, el efectivo suelto, la plata real, el efectivo contado y el reparto. Guardar sin cambios un movimiento en el Libro o una salida sí queda en la bitácora.
- **Las funciones que reciben la transacción** (`loadEntries`, `saveEntry`, `lockReconciliation` y las demás) son para usarlas dentro de una operación que ya comprobó el rol.

Otras escrituras no pasan por `asTreasurer`, y también dejan su registro en la bitácora:

- el alta de la iglesia (`createChurch`), que corre por comando;
- los cambios de cada uno en Perfil, que también hace el pastor, solo sobre su propia cuenta. La clave la cambia Better Auth con otra conexión ([0038](0038-el-nombre-y-la-clave-solo-desde-perfil.md));
- aceptar el aviso de privacidad, que comprueba el rol por su cuenta ([0029](0029-el-aviso-de-privacidad-lleva-version.md));
- aceptar una invitación, porque el invitado todavía no tiene usuario: presenta el token del enlace. Usuario, credencial, membresía, invitación usada y registro van juntos.

Entrar y salir no queda en la bitácora: las sesiones las maneja Better Auth.

Aplica a: `src/server/treasury`, `src/server/audit.ts`, `src/server/churches.ts`, `src/server/profile.ts`, `src/server/privacy.ts` y toda server action de `src/app`.
