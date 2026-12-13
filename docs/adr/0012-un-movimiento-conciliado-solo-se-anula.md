# Un movimiento conciliado solo se anula

Un movimiento pendiente se edita y se borra. Uno conciliado no, para que no cambie lo que ya se revisó con los pastores: se anula, con un motivo, y el original sigue a la vista.

La **anulación** es la misma plata de vuelta:

- Copia del original el monto, los fondos, las cuentas, el miembro, la clase, el ministerio y el rubro. También copia las marcas de diezmo anónimo y de persona vinculada. Así cada movimiento se suma con sus propios datos.
- Apunta al original con `reversesId` y guarda el motivo. La base exige los dos en toda anulación. El tipo del original, que dice hacia dónde vuelve la plata, no se guarda: se lee del original al cargar los movimientos, y por eso el dominio no revisa si falta.
- Nace pendiente y la toma la primera conciliación que se cierre después, para que los pastores la vean en esa reunión.
- No pide que el miembro, la cuenta o el ministerio sigan activos, porque deshace algo que ya está en el libro. Lo que no puede es cambiar el saldo de un fondo o una cuenta desactivados ([0021](0021-desactivar-no-cambia-lo-registrado.md)).
- No se edita ni se anula, y un movimiento no puede tener dos. Si la anulación está mal y sigue pendiente, se borra y se anula de nuevo; si ya se concilió, se registra otra vez el movimiento.

En el Libro, la anulación de un traslado se lee de vuelta: del destino al origen.

Al editar un ingreso o un gasto pendiente, su tipo no cambia y cumple las reglas de uno nuevo, pero conserva lo que ya tenía aunque se haya desactivado. Los demás pendientes no se editan en el Libro:

- un traslado entre cuentas se borra y se registra de nuevo;
- uno entre fondos, de los que se registraban a mano antes, solo se borra, porque ahora los crea el reparto;
- un saldo inicial se corrige en su conciliación.

Aplica a: `src/domain/ledger.ts`, `src/server/treasury` y `prisma/schema.prisma`.
