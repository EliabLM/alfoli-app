# Los avisos flotantes no interrumpen al tesorero

Un aviso flotante dice qué acaba de pasar y, en general, se queda hasta que la persona lo cierra. Si no tiene botón, lo quita la pantalla que lo muestra. Si se guardó con advertencias, va en ámbar.

El de "guardado" es distinto, porque sale mientras el tesorero sigue escribiendo, por ejemplo un sobre detrás de otro en la reunión. Se va solo a los 3 segundos, no tiene botón y deja pasar los clics a lo que tapa. Si se guarda otra vez, el tiempo empieza de nuevo con un `key` nuevo.

«Sus cambios», en Perfil, dura 4 segundos, y si se guarda otra vez el tiempo empieza de nuevo.

Al abrir el formulario de Miembros se quita el último aviso, para que no tape los botones en el celular.

Con el panel de registro abierto, el aviso va dentro de él: fuera, el panel modal se queda con los clics y con el lector de pantalla. El de «Miembro creado y elegido» se quita cuando se quita el miembro, para no tapar el del diezmo guardado.

Aplica a: `src/components/ui/toast.tsx` y a las pantallas de `src/app/(app)` que lo muestran.
