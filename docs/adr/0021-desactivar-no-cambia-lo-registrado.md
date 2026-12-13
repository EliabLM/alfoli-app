# Desactivar no cambia lo ya registrado

Los fondos, las cuentas, los ministerios, los rubros y los miembros se desactivan para dejar de usarlos. Eso quita opciones hacia adelante y no toca lo de atrás:

- **Solo lo que se elige de nuevo tiene que estar activo.** Lo que un movimiento, un rubro, una línea del reparto o un saldo inicial ya tiene sigue valiendo, aunque después se haya desactivado. La excepción es lo que todavía movería un saldo: el cierre rechaza un traslado del reparto a un fondo desactivado y una parte en una cuenta desactivada ([0017](0017-el-reparto-sale-del-anterior.md)).
- **Su nombre sigue ocupado,** porque todavía aparece en el libro.
- **Lo que tiene movimientos no se borra,** para que el libro no quede con huecos. Tampoco se borra lo que usan un rubro o un reparto. Una cuenta nunca se borra, y un miembro tampoco, para conservar el historial de sus diezmos.

**Un fondo o una cuenta se desactiva solo con saldo cero,** para no esconder plata. El saldo de una cuenta es el del fondo General. Si una cuenta desactivada todavía tiene saldo, sigue en el Libro, el Inicio y la conciliación; un fondo, en los desactivados de la pantalla Fondos, pero no en el Inicio. En un fondo o una cuenta desactivados ningún cambio puede mover su saldo: ni una salida, ni una anulación, ni un saldo inicial, ni borrar un movimiento o editar su monto o su cuenta, ni el cierre de un reparto. Tampoco si las dos operaciones ocurren a la vez ([0036](0036-los-cambios-a-la-vez-se-ordenan-en-la-base.md)). Lo que no cambia el saldo sí se puede: corregir el concepto, la fecha, el ministerio o el rubro de un movimiento pendiente del libro. Una salida no se toca hasta reactivar el fondo. Una cuenta que ya estaba desactivada con saldo se queda así, y se arregla reactivándola.

**Una cuenta se desactiva sin preguntar,** porque se puede reactivar; si todavía tiene plata, su fila dice por qué no y cómo moverla. Un fondo y un miembro sí preguntan antes.

**En la búsqueda de miembros,** uno desactivado sale aparte: el tesorero ve por qué no se le ofrece y dónde activarlo. Crear otro con el mismo nombre pide activar el que ya existe, igual que en las cuentas.

Aplica a: `src/domain/funds.ts`, `src/domain/fund-ledger.ts`, `src/domain/accounts.ts`, `src/domain/catalog.ts`, `src/domain/line-items.ts`, `src/domain/members.ts`, `src/domain/ledger.ts`, `src/domain/distribution.ts`, `src/domain/opening-balance.ts`, `src/server/treasury` y `src/app/(app)`.
