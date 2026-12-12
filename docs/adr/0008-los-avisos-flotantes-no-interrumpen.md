# Los avisos flotantes no interrumpen al tesorero

Un aviso flotante dice qué acaba de pasar, y se queda hasta que la persona lo cierra, para que alcance a leerlo. Si no tiene botón, lo quita la pantalla que lo muestra. Si se guardó con advertencias, va en ámbar.

El de "guardado" es distinto, porque sale mientras el tesorero sigue escribiendo, por ejemplo un sobre detrás de otro en la reunión. Se va solo a los 3 segundos, no tiene botón y deja pasar los clics a lo que tapa. Si se guarda otra vez, el tiempo empieza de nuevo con un `key` nuevo.

Aplica a: `src/components/ui/toast.tsx` y a las pantallas de `src/app/(app)` que lo muestran.
