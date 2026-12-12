# En el celular, una parte a la vez

En el celular, el conteo y la conciliación de los saldos iniciales muestran una parte a la vez, con pestañas fijas arriba. Los gastos sueltos del conteo no son una pestaña. Desde `md` se ven todas a la vez y no hay pestañas.

- Todas las partes quedan montadas, para que no se pierda lo escrito.
- Al elegir una parte desde más abajo, se muestra desde donde empiezan las partes. Primero se dibuja y después se desplaza, porque el alto de la página cambia con la parte.
- Las pestañas tapan lo que queda debajo: los `input` y el paso «Plata real» dejan ese margen. Ese paso, además, elige su pestaña antes de que la página se desplace.

En una pantalla ancha:

- Desde `xl`, el efectivo contado y el resumen van en una columna al lado, a la vista. Si es más alta que la pantalla, se desplaza sola.
- Las líneas del reparto se ven como una tabla solo desde `2xl`. Más angosta, con el menú y lo que queda a los lados, cinco columnas no le dejan espacio al concepto.

En el panel de registro, el computador pasa de «Registrar» a «Trasladar entre cuentas» con pestañas; en el celular, cada uno es una pantalla.

En **Perfil**, el celular abre cada formulario como una pantalla aparte y el computador muestra los dos a la vez. Los dos quedan montados, para que volver no pierda lo que el computador muestra de una vez.

Aplica a: `src/app/(app)/conciliacion`, `src/app/(app)/libro` y `src/app/(app)/perfil`.
