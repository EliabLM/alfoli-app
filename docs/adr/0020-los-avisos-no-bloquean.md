# Los avisos no bloquean

Un aviso le cuenta al tesorero que algo no cuadra, y nunca le impide guardar ni cerrar. Vale para todos:

- un gasto o un traslado que deja una cuenta en negativo;
- una salida que deja su fondo en negativo;
- un reparto que saca de una cuenta más de lo que tiene;
- la diferencia de la plata real y la del efectivo contado, con nota o sin ella;
- las quincenas saltadas.

El formulario y el servicio dicen el aviso con las mismas palabras, antes y después de guardar.

El aviso del reparto solo sale si alguna línea saca plata de esa cuenta. Pide cambiar la cuenta de una línea o bajar un monto, y en una cuenta que el libro ya tenía en negativo no habría qué cambiar.

Aplica a: `src/domain/warnings.ts`, `src/domain/fund-ledger.ts`, `src/domain/distribution.ts`, `src/domain/reconciliation.ts`, `src/domain/count.ts` y las pantallas que muestran avisos.
