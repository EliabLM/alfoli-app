# La conciliación no registra movimientos

Todo movimiento se registra en el Libro. En la conciliación abierta no se anota ningún diezmo, ofrenda, transferencia ni gasto: se revisa lo que trae el libro, se cuenta la plata, se reparte y se cierra. Lo único que entra al libro desde ahí es el reparto, al cerrar ([0017](0017-el-reparto-sale-del-anterior.md)).

Antes el conteo tenía sus propios formularios de sobres, ofrendas en efectivo, transferencias y gastos. El mismo diezmo se podía anotar en dos pantallas, y quien ya había registrado la quincena en el Libro podía contarla otra vez en la reunión. Con un solo sitio no hay esa duda, y lo que se aprende en el Libro sirve siempre ([#330](https://github.com/EliabLM/alfoli-app/issues/330)).

- **Si en la reunión falta algo,** el tesorero lo registra en el Libro y vuelve. Los totales ya lo incluyen ([0045](0045-la-pantalla-vuelve-a-pedir-los-datos.md)), y la fecha que propone el Libro es la de la quincena de esa conciliación ([0002](0002-el-corte-es-la-reunion.md)).
- **Los pasos son Libro, Efectivo contado, Plata real, Reparto y Cerrar.** Los pendientes salen una sola vez, en «Lo que trae el libro» ([0066](0066-lo-que-trae-el-libro-suma-lo-que-toma-el-cierre.md)).
- **Los totales de diezmos** salen solo en el formulario de ingreso del Libro. En la conciliación, esas cifras ya están en el bloque y en el resumen de la quincena.

## Las marcas de los conteos anteriores

Una ofrenda suelta y una transferencia del conteo guardaban en qué conciliación se contaron (`loose_cash_of_id` y `counted_transfer_of_id` en `entries`). Las columnas se conservan con lo que tienen, para no borrar de dónde vino un movimiento ya registrado, pero ya no se anota ninguna y ninguna pantalla las usa: un movimiento con marca se ve, se corrige, se concilia y se imprime como los demás.

La marca se borra solo en dos casos, y el movimiento sigue igual en lo demás:

- **Al corregirlo, si deja de caber.** La base no acepta una marca de ofrenda suelta en algo que no sea una ofrenda en Efectivo, ni una de transferencia en Efectivo ([0037](0037-la-base-de-datos-respalda-las-reglas.md)).
- **Al borrar la conciliación abierta a la que apunta,** porque la base no deja borrarla mientras algo la señale.

## Considered Options

- **Dejar los formularios en la reunión y avisar de lo ya registrado:** el aviso no impide anotar dos veces, y siguen siendo dos pantallas que mantener para lo mismo.
- **Abrir el panel de registro del Libro dentro de la conciliación:** es un solo formulario, pero se vuelve a registrar en dos sitios.
- **Borrar las columnas de las marcas:** nada las necesita, pero borrarlas no se puede deshacer y conservarlas no cuesta.
- **Registrar solo en el Libro (elegida).**

Aplica a: `src/domain/count.ts`, `src/domain/ledger.ts`, `src/server/treasury`, `prisma/schema.prisma`, `src/app/(app)/conciliacion` y `src/app/(app)/libro`.
