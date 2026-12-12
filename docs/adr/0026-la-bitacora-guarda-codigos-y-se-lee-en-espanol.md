# La bitácora guarda códigos y se lee en español

Cada entrada guarda la acción, los ids y los valores de antes y después, tal como están en la base. Al mostrarla, el servicio busca los nombres y el dominio pone las palabras. Nadie ve un código.

- **Las entradas viejas no se reescriben.** Por eso se siguen leyendo códigos que la app ya no escribe, como el medio de pago de antes de las cuentas.
- **Una acción que el dominio no conoce** se lee «hizo un cambio», nunca con su código.
- **Solo se muestra lo que cambió.** Hay dos excepciones que siempre salen, porque dicen de qué se habla: la cuenta de una plata real y el rubro de una línea del reparto.
- **El reparto deja una entrada por cada línea** agregada, cambiada o quitada. Una sola por guardado escondería qué cambió.
- **La carga de saldos iniciales** se nombra con la fecha de los saldos, no con la quincena.
- **Un cambio de clave** no guarda ningún valor, y la bitácora lo dice.
- **Un cambio de nombre** muestra el nombre completo de antes y el de después.
- **Los verbos son los de los botones,** como «reactivó».

Aplica a: `src/domain/audit.ts`, `src/domain/distribution.ts`, `src/server/treasury` y `src/app/(app)/bitacora`.
