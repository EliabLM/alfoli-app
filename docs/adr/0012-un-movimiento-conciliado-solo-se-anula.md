# Un movimiento conciliado solo se anula

Un movimiento pendiente se edita y se borra. Uno conciliado no, para que no cambie lo que ya se revisó con los pastores: se anula, con un motivo, y el original sigue a la vista.

La **anulación** es la misma plata de vuelta:

- Copia del original el monto, los fondos, las cuentas, el miembro, la clase, el ministerio y el rubro. Así cada movimiento se suma por su cuenta, sin buscar a su pareja.
- Apunta al original y guarda su tipo, que dice hacia dónde vuelve la plata. La base exige los dos en toda anulación, y por eso el dominio no revisa si faltan.
- Nace pendiente y la toma la conciliación siguiente, para que los pastores la vean en la próxima reunión.
- No pide que el miembro, la cuenta o el ministerio sigan activos, porque deshace algo que ya está en el libro. Lo que no puede es cambiar el saldo de un fondo desactivado ([0021](0021-desactivar-no-cambia-lo-registrado.md)).
- No se edita ni se anula, y un movimiento se anula una sola vez. Si la anulación está mal y sigue pendiente, se borra y se anula de nuevo; si ya se concilió, se registra otra vez el movimiento.

En el Libro, la anulación de un traslado se lee de vuelta: del destino al origen.

Al editar un pendiente, su tipo no cambia: un ingreso sigue siendo un ingreso y cumple las reglas de uno nuevo. Un traslado no se edita: se borra y se registra de nuevo. Un saldo inicial se corrige en su conciliación.

Aplica a: `src/domain/ledger.ts`, `src/server/treasury` y `prisma/schema.prisma`.
