# Los avisos no bloquean

Un aviso le cuenta al tesorero que algo no cuadra, y nunca le impide guardar ni cerrar. Vale para todos:

- un gasto o un traslado entre cuentas que deja una cuenta en negativo;
- una salida que deja su fondo en negativo;
- un reparto que saca de una cuenta más de lo que tiene;
- la diferencia de la plata real y la del efectivo contado, con nota o sin ella;
- las quincenas saltadas.

El de la cuenta en negativo sale dos veces con las mismas palabras: en el formulario, antes de guardar, y en la respuesta del servicio. El de la salida sale solo después de guardar, y el del reparto, en la pantalla mientras se arma. Al corregir un gasto o una salida, el aviso se calcula sin contar cómo estaba, como si fuera nuevo.

El aviso del reparto solo sale si alguna línea saca plata de esa cuenta. Pide cambiar la cuenta de una línea o bajar un monto, y en una cuenta que el libro ya tenía en negativo no habría qué cambiar.

## En la pantalla

- El aviso antes de guardar y la diferencia del efectivo contado van en ámbar, no en rojo.
- Una cuenta que ya está en negativo sale en rojo arriba del Libro: esa plata suele estar anotada en la cuenta equivocada.
- Al corregir un movimiento pendiente, los saldos se calculan sin él, para avisar como si se registrara de nuevo. Si se guarda con avisos, se muestran antes de volver.
- Antes de cerrar, la conciliación dice qué plata real no cuadra o no se anotó.
- En la conciliación, el aviso de quincenas saltadas lo ve el tesorero, que es quien abre las reuniones.

Lo que un formulario guardó con advertencias llega en `FormState.warnings`: son notas sobre lo guardado y no son un error.

Aplica a: `src/domain/warnings.ts`, `src/domain/fund-ledger.ts`, `src/domain/distribution.ts`, `src/domain/reconciliation.ts`, `src/domain/count.ts`, `src/server/treasury` y las pantallas que muestran avisos.
