# Sin las cifras nuevas no se muestran las de antes

Después de guardar, si las cifras no se pueden cargar otra vez, el Libro y la conciliación abierta no muestran las que tenían: son las de antes del cambio. Lo registrado está guardado.

La excepción es el panel «Registrar gasto» de la conciliación: sigue con las cuentas de la carga inicial, muestra sus saldos y calcula con ellos el aviso ([#272](https://github.com/EliabLM/alfoli-app/issues/272)).

Tampoco se ofrece lo que se haría a ciegas:

- En el conteo, los formularios de sobres, ofrendas y transferencias se esconden sin sus listas, porque guardar otra vez registraría dos veces. El del sobre sigue diciendo que el último se guardó.
- El efectivo contado no se corrige sin sus cifras: sería corregir a ciegas.
- Las cuentas van sin saldo en las transferencias del conteo y en el panel de registro del Libro.
- La conciliación no se puede cerrar, porque no se puede deshacer. El formulario sigue montado, con los presentes que ya estaban marcados.
- Las líneas del reparto se quedan en la memoria de la pantalla mientras se cargan otra vez: solo espera lo que se dibuja.
- En los saldos iniciales, lo recién guardado no cuenta como «cambios sin guardar», aunque todavía no coincida con las cifras de antes.

Aplica a: `src/app/(app)/libro` y `src/app/(app)/conciliacion`.
