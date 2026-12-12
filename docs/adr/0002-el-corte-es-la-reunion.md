# El corte de la conciliación es la reunión, no una fecha

Una conciliación se lleva todos los movimientos pendientes en el momento de la reunión con los pastores, sin importar su fecha, y se nombra con el último 15 o fin de mes ya pasado ese día. Así lo hace hoy la iglesia piloto: la reunión del 6-dic-2026 cerró la «quincena del 30-nov» con el efectivo del culto del 4-dic incluido. Cada movimiento conserva su fecha real, pero el informe mensual suma las conciliaciones con nombre de ese mes, no los movimientos por fecha, para que un informe entregado no cambie nunca. Como la conciliación se lleva todo lo registrado, el saldo del libro y la plata real (efectivo de los pastores y Nequi) se miden en el mismo instante.

Un contador verá movimientos con fecha de un mes dentro del informe del mes anterior: es intencional.

## Considered Options

- **Por fecha (1–15 y 16–fin):** lo esperado en contabilidad, pero un movimiento olvidado obliga a reabrir una quincena ya revisada con los pastores o a registrarlo con fecha falsa, y una reunión tardía compara el saldo del libro con una plata real que ya incluye movimientos de la quincena siguiente.
- **Por vínculo con fecha de corte:** evita reabrir, pero sigue partiendo en dos la plata que se cuenta junta en la reunión.
- **Por reunión (elegida):** replica la práctica real y no deja diferencias falsas. El costo es que el periodo de un informe no coincide exactamente con el mes calendario.

Aplica a: `src/domain/reconciliation.ts`, `src/domain/minutes.ts`, `src/server/treasury` y `src/app/(app)/conciliacion`.
