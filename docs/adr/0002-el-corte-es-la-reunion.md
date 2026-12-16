# El corte de la conciliación es la reunión, no una fecha

Una conciliación se lleva todos los movimientos pendientes en el momento de la reunión con los pastores, sin importar su fecha, y su quincena es el último 15 o fin de mes ya pasado ese día. Con ella se propone el título que se guarda ([0065](0065-el-titulo-de-la-conciliacion-se-guarda.md)). Así lo hace hoy la iglesia piloto: la reunión del 6-dic-2026 cerró la «quincena del 30-nov» con el efectivo del culto del 4-dic incluido. Cada movimiento conserva su fecha real, pero el informe mensual suma las conciliaciones con nombre de ese mes, no los movimientos por fecha, para que un informe entregado no cambie nunca. Como la conciliación se lleva todo lo registrado, el saldo del libro y la plata real (efectivo de los pastores y Nequi) se miden en el mismo instante.

Un contador verá movimientos con fecha de un mes dentro del informe del mes anterior: es intencional.

## Considered Options

- **Por fecha (1–15 y 16–fin):** lo esperado en contabilidad, pero un movimiento olvidado obliga a reabrir una quincena ya revisada con los pastores o a registrarlo con fecha falsa, y una reunión tardía compara el saldo del libro con una plata real que ya incluye movimientos de la quincena siguiente.
- **Por vínculo con fecha de corte:** evita reabrir, pero sigue partiendo en dos la plata que se cuenta junta en la reunión.
- **Por reunión (elegida):** replica la práctica real y no deja diferencias falsas. El costo es que el periodo de un informe no coincide exactamente con el mes calendario.

## Cómo se aplica

- **Un 15 o un fin de mes no ha pasado ese mismo día.** La reunión del 15-dic cierra la quincena del 30-nov.
- **Solo hay una conciliación abierta a la vez,** y una cerrada no se reabre.
- **Para cerrar hace falta al menos una persona presente,** y todas tienen que ser de la iglesia.
- **Un ingreso nuevo propone la fecha de la quincena que cerrará la próxima reunión,** como en el libro de papel. Si hay una conciliación abierta, es la de ella. Si no, es el último 15 o fin de mes ya pasado, o el siguiente si ese ya se cerró.
- **La conciliación de los saldos iniciales es la excepción:** toma la quincena de la fecha de los saldos ([0015](0015-los-saldos-iniciales-son-la-primera-conciliacion.md)).

## En la pantalla

- **Cerrar pide confirmación,** porque no se puede deshacer.

Aplica a: `src/domain/reconciliation.ts`, `src/domain/minutes.ts`, `src/server/treasury` y `src/app/(app)/conciliacion`.
