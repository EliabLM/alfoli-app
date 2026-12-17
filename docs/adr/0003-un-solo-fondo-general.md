# Un solo fondo General para diezmos y ofrendas

> **Nota:** [0074](0074-la-ofrenda-puede-llevar-miembro.md) supera lo del miembro de la ofrenda: la ofrenda sí puede llevar miembro (nunca es anónima), así que lo que dicen aquí el primer punto de la lista y «Una ofrenda no lleva miembro aunque haya llegado en un sobre» ya no vale. Lo demás sigue igual.

Los diezmos y las ofrendas viven en un solo fondo, el **fondo General**: uno por iglesia, que se renombra pero no se desactiva ni se borra. Lo que distingue un diezmo de una ofrenda es la **clase del ingreso**, no el fondo. Las reglas que antes miraban el fondo ahora miran la clase:

- el diezmo lleva miembro, salvo el anónimo, y la ofrenda nunca;
- los totales de diezmos;
- el resumen de la quincena;
- el efectivo contado;
- la base del diezmo de diezmos.

El Saldo anterior, del resumen y de los totales de diezmos, es el saldo del fondo General.

La razón es que en la reunión la plata contada se mezcla: sobres, ofrenda suelta y transferencias terminan en el mismo efectivo y en las mismas cuentas, y de ahí se paga lo que la reunión decide. Con dos fondos, cada gasto obligaba al tesorero a elegir si salía de los diezmos o de las ofrendas, una decisión que en la iglesia nadie toma. Los saldos de cada fondo terminaban con cifras que nadie había decidido.

El fondo dice para qué es la plata, como Diezmo de diezmos, protemplo o gabinete infantil. La clase dice cómo entró.

La migración que lo hace es destructiva y no se deshace:

- crea el fondo General;
- marca la clase de cada ingreso y de su anulación según el fondo donde estaba; un saldo inicial no es diezmo ni ofrenda y queda sin clase;
- mueve a él los movimientos de los fondos de diezmos y de ofrendas, sin cambiar montos, fechas ni cuentas;
- suma en uno los saldos iniciales de los dos fondos que estaban en la misma cuenta;
- borra los traslados entre esos dos fondos, que dentro del General no mueven nada;
- deja los fondos viejos retirados: sin movimientos y desactivados para siempre, porque lo que se registrara en ellos ya no contaría como diezmo ni ofrenda.

De las migraciones, es la única que cambia el fondo o el monto de un movimiento conciliado, o que lo borra. La que pasó las cuentas al libro también tocó los conciliados, pero solo para anotarles su cuenta.

## Considered Options

- **Dos fondos, y que la app saque primero de diezmos:** el gasto no pregunta de qué fondo sale, pero el saldo de ofrendas queda intacto mientras haya diezmos, y el de diezmos refleja una regla de la app, no una decisión de la iglesia.
- **Dos fondos, y que la app saque en proporción:** reparte cada gasto según el peso de cada fondo. Los dos saldos quedan con cifras que nadie decidió, con centavos que hay que redondear y que nadie puede explicar en la reunión.
- **Un fondo General con la clase del ingreso (elegida):** refleja cómo se maneja la plata. El costo es una migración destructiva y que ya no hay un «saldo de ofrendas» aparte: lo que se quiere apartar va a un fondo propio.

## Cómo se aplica

- **El fondo General se reconoce por su tipo, nunca por su nombre.** Un ingreso en él siempre es diezmo u ofrenda. Los ingresos viejos de otro fondo no llevan clase.
- **Una ofrenda no lleva miembro aunque haya llegado en un sobre.** Un gasto no lleva clase ni miembro.
- **La anulación copia la clase de su original,** y así resta de los diezmos o de las ofrendas.
- **El formulario escribe el concepto** («Diezmo», «Diezmo anónimo» u «Ofrenda») y lo cambia cuando cambia la clase. Si el tesorero escribió otro, se conserva.

Aplica a: `src/domain`, `src/server/treasury`, `prisma/schema.prisma` y las pantallas de Libro, Conciliación y Fondos en `src/app/(app)`.
