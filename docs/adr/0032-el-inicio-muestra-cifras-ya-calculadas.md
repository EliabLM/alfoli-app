# El Inicio muestra cifras que ya calcula otra pantalla

Las cifras del Inicio salen de las mismas funciones del resumen de la quincena, el Libro, Fondos y el acta, para que digan lo mismo que esas pantallas.

- **Para la próxima reunión** nombra la quincena de la conciliación abierta. Si no hay una, usa la misma regla que se la pondría al abrirla hoy, aunque esa quincena ya tenga una cerrada. Las anulaciones restan de las cifras, pero no se cuentan como movimientos registrados.
- **Saldos** muestra solo los fondos activos.
- **Última reunión** solo nombra las cuentas que no cuadraron. Una cuenta sin plata real anotada no es una diferencia. La carga de los saldos iniciales no cuenta como reunión.

El bloque **Tendencia** no suma plata: solo convierte las cifras del dominio en alturas. No dibuja nada negativo, y cada barra dice sus cifras completas en su nombre accesible, aunque arriba las muestre cortas.

En las hojas de **Para la próxima reunión** y **Última reunión**, cada línea es una sola fila de dos columnas, para que la raya de encima de un total pase por las dos.

Aplica a: `src/domain/home.ts`, `src/server/treasury` y la página de Inicio en `src/app/(app)`.
