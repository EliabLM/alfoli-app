# Los primeros pasos se marcan con los datos y la guía se cierra a mano

Una iglesia recién activada ve en Inicio una guía de cuatro pasos (spec [#371](https://github.com/EliabLM/alfoli-app/issues/371), historias 39 a 43). Detrás del flag `first-steps`, solo para el tesorero.

## Qué se guarda y qué se calcula

- **Se calcula** el estado de cada paso con `firstSteps` (`src/domain/first-steps.ts`, función pura). Nadie lo marca a mano, así que no se desfasa de los datos:
  - **Saldo inicial:** hay algún movimiento `OPENING_BALANCE` en el libro o en un fondo.
  - **Invitar a los pastores:** hay alguna invitación de rol pastor, aceptada o no. Se mira la invitación y no la membresía: lo que pide el paso es invitar.
  - **Contacto de la iglesia:** los datos de la iglesia pasan `planChurchDetails` (el NIT sigue siendo opcional) y el contacto para consultas no está vacío.
  - **Leyenda:** `churches.legend_downloaded_at` ([0079](0079-las-paginas-publicas-buscan-la-iglesia-por-su-identificador-corto.md)).
- **Se guarda** una sola cosa nueva: `churches.first_steps_closed_at`. Nace nula; cerrar la guía la escribe una vez y deja `church.firstStepsClosed` en la bitácora con quién la cerró, en la misma transacción. Cerrarla otra vez no cambia nada ni escribe otra línea. Una guía cerrada no vuelve, tampoco si se apaga y se enciende el flag.

## Cuándo se oculta

Solo al cerrarla. Con los cuatro pasos hechos sigue a la vista, con todo marcado y un botón «Cerrar la guía», porque desaparecer sola le quitaría a la tesorera el aviso de que terminó. Quien la ve es solo el tesorero: `getFirstSteps` devuelve nada para el pastor.

## El enlace de cada paso

El de la leyenda y el del contacto se muestran solo si su pantalla está encendida (`envelope-legend`, `church-details`); apagadas darían 404. El del saldo inicial va a `/conciliacion`, donde se cargan, y no a Cuentas como en el diseño.

Aplica a: `src/domain/first-steps.ts`, `src/server/treasury/first-steps.ts` y `src/app/(app)/(home)`.
