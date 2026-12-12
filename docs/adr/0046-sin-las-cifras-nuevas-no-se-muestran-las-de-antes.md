# Sin las cifras nuevas no se muestran las de antes

Después de guardar, si las cifras no se pueden cargar otra vez, el Libro y la conciliación abierta no muestran las que tenían: son las de antes del cambio. Lo registrado está guardado.

La misma regla vale en Cuentas y Fondos: `useReloadable` lleva un estado aparte de las cifras, el bloque las muestra solo cuando están al día y, de varias peticiones, solo cuenta la última, lleguen en el orden que lleguen.

Tampoco se ofrece lo que se haría a ciegas:

- En el conteo, los formularios de sobres, ofrendas y transferencias se esconden sin sus listas, porque guardar otra vez registraría dos veces. El del sobre sigue diciendo que el último se guardó.
- En la conciliación, «Registrar gasto» no se ofrece sin las cifras, y el panel que ya estaba abierto esconde sus formularios, con lo escrito todavía ahí. Si antes se guardó un gasto, los dos dicen que el último se guardó. El panel de registro del Libro sí deja registrar.
- Lo que no depende de las cifras, como anotar la plata real, se sigue pudiendo escribir.
- El efectivo contado no se corrige sin sus cifras: sería corregir a ciegas.
- Las cuentas van sin saldo en las transferencias del conteo y en el panel de registro, del Libro y de la conciliación.
- La conciliación no se puede cerrar, porque no se puede deshacer. El formulario sigue montado, con los presentes que ya estaban marcados.
- Las líneas del reparto se quedan en la memoria de la pantalla mientras se cargan otra vez: solo espera lo que se dibuja.
- En los saldos iniciales, lo recién guardado no cuenta como «cambios sin guardar», aunque todavía no coincida con las cifras de antes.

Aplica a: `src/app/(app)/libro`, `src/app/(app)/conciliacion`, `src/app/(app)/cuentas`, `src/app/(app)/fondos`, `src/app/(app)/load-state.tsx` y `src/app/(app)/use-reloadable.ts`.
