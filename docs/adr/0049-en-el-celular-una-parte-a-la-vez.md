# En el celular, una parte a la vez

En el celular, el conteo y la conciliación de los saldos iniciales muestran una parte a la vez, con pestañas fijas arriba. Las del conteo son Efectivo contado, Plata real y Resumen; «Lo que trae el libro» y el reparto no son pestañas. Desde `md` se ven todas a la vez y no hay pestañas.

- Todas las partes quedan montadas, para que no se pierda lo escrito.
- Al elegir una parte desde más abajo, se muestra desde donde empiezan las partes. Primero se dibuja y después se desplaza, porque el alto de la página cambia con la parte.
- Las pestañas tapan lo que queda debajo: los `input` y los pasos «Efectivo contado» y «Plata real» dejan ese margen. Esos dos pasos, además, eligen su pestaña antes de que la página se desplace.

En una pantalla ancha:

- Desde `xl`, el resumen va en una columna al lado, a la vista.
- Las líneas del reparto se ven como una tabla solo desde `2xl`. Más angosta, con el menú y lo que queda a los lados, cinco columnas no le dejan espacio al concepto.

En el panel de registro, el computador pasa de «Registrar» a «Trasladar entre cuentas» con pestañas; en el celular, cada uno es una pantalla.

En **Perfil**, el celular abre cada formulario como una pantalla aparte y el computador muestra los dos a la vez. Los dos quedan montados, para que volver no pierda lo que el computador muestra de una vez.

Aplica a: `src/app/(app)/conciliacion`, `src/app/(app)/libro` y `src/app/(app)/perfil`.
