# La bitácora guarda códigos y se lee en español

Cada entrada guarda la acción y los valores de antes y después, con ids y códigos en vez de palabras. Al mostrarla, el servicio busca los nombres y el dominio pone las palabras. Un campo o un código que el dominio no conoce sale tal cual, así que uno nuevo necesita su texto en `audit.ts`.

- **Las entradas viejas no se reescriben.** Por eso se siguen leyendo códigos que la app ya no escribe, como el medio de pago de antes de las cuentas.
- **Una acción que el dominio no conoce** se lee «hizo un cambio», nunca con su código.
- **De un cambio se muestra solo lo que cambió;** de algo creado o borrado, todos sus datos. Hay dos excepciones que salen aunque no cambien, porque dicen de qué se habla: la cuenta de una plata real y el rubro de una línea del reparto.
- **El reparto deja una entrada por cada línea** agregada, cambiada o quitada. Una sola por guardado escondería qué cambió. Cambiar solo el orden de las líneas no deja entrada.
- **La carga de saldos iniciales** se nombra «Saldos iniciales», no con la quincena, y en lo que cambió dice la fecha de los saldos ([0015](0015-los-saldos-iniciales-son-la-primera-conciliacion.md)).
- **Un cambio de clave** no guarda ningún valor, y la bitácora lo dice.
- **El cambio de nombre de un usuario** muestra el nombre completo de antes y el de después. En el celular, ese cambio y el de clave se cuentan con su resumen entero, sin cortarlo.
- **«Ver en el libro» solo sale** si lo nombrado todavía existe en el libro.
- **Una cuenta se «reactivó»,** como dice su botón. En los fondos, los rubros, los ministerios y los miembros dice «activó».

Aplica a: `src/domain/audit.ts`, `src/domain/distribution.ts`, `src/server/treasury` y `src/app/(app)/bitacora`.
