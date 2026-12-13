# El Libro del fondo es una sola lista que cambia de forma

En el Design, el Libro del fondo es en el celular una lista por días, con el icono de cada movimiento, y en el PC una tabla con las acciones en su columna. La pantalla dibuja una sola lista y la acomoda según **el ancho que le queda a ella**, no según el de la ventana ([0049](0049-en-el-celular-una-parte-a-la-vez.md) mira la ventana).

- **Por qué una sola.** El Libro dibuja una lista y una tabla y esconde una. Aquí cada salida lleva el formulario de «Borrar», así que dos dibujos serían dos formularios y dos avisos de error por cada una.
- **Por qué el ancho de la lista.** En el PC el formulario va al lado, y con el menú abierto la lista puede quedar más angosta que una tableta. Desde `40rem` de lista salen las columnas y antes, las tarjetas por día. Desde `46rem`, «Repetir», «Corregir» y «Borrar» caben en una línea; antes, se parten en dos.
- **Los días** se arman con todas las filas cargadas, con `ledgerByDay`, la del Libro: un día partido entre dos páginas tiene un solo encabezado. En columnas, el encabezado queda solo para el lector de pantalla, porque cada fila lleva su fecha.
- **El formulario va después de la lista**, para que en una pantalla angosta las filas queden bajo el saldo. Desde `lg` van al lado. Antes de `lg`, «Registrar salida», junto al saldo, lleva hasta él como una salida nueva y no borra lo que ya estuviera escrito para una.
- **Sin permiso de escribir** no hay columna de acciones ni botón. En un fondo desactivado no hay botón ni acciones sobre las salidas ([0021](0021-desactivar-no-cambia-lo-registrado.md)); quedan los enlaces de los movimientos viejos del libro.

Aplica a: `src/app/(app)/fondos/[id]`.
