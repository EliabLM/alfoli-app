# Desactivar no cambia lo ya registrado

Los fondos, las cuentas, los ministerios, los rubros y los miembros se desactivan para dejar de usarlos. Eso quita opciones hacia adelante y no toca lo de atrás:

- **Solo lo que se elige de nuevo tiene que estar activo.** Lo que un movimiento, un rubro, una línea del reparto o un saldo inicial ya tiene sigue valiendo, aunque después se haya desactivado.
- **Su nombre sigue ocupado,** porque todavía aparece en el libro.
- **Lo que tiene movimientos no se borra,** para que el libro no quede con huecos. Tampoco se borra lo que usan un rubro o un reparto. Una cuenta nunca se borra, y un miembro tampoco, para conservar el historial de sus diezmos.

**Un fondo o una cuenta se desactiva solo con saldo cero,** para no esconder plata. Si uno desactivado todavía tiene saldo, las pantallas lo muestran. En un fondo desactivado ningún cambio puede mover su saldo: ni una salida, ni una anulación, ni un saldo inicial, ni editar el monto de un movimiento. Corregir el concepto o la fecha sí se puede.

**En la búsqueda de miembros,** uno desactivado sale aparte: el tesorero ve por qué no se le ofrece y dónde activarlo. Crear otro con el mismo nombre pide activar el que ya existe.

Aplica a: `src/domain/funds.ts`, `src/domain/fund-ledger.ts`, `src/domain/accounts.ts`, `src/domain/catalog.ts`, `src/domain/line-items.ts`, `src/domain/members.ts`, `src/domain/ledger.ts`, `src/domain/opening-balance.ts`, `src/server/treasury` y `src/app/(app)`.
