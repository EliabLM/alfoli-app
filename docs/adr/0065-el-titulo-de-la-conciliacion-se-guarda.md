# El título de la conciliación se guarda

Cada conciliación guarda su título, y toda pantalla que la nombra lee ese. Antes el nombre se armaba con la quincena cada vez, sin el año, y dos conciliaciones podían llamarse igual. El título es solo lo que se muestra: la quincena se sigue guardando, con las reglas del [0002](0002-el-corte-es-la-reunion.md), y de ella salen el aviso de quincenas saltadas, la fecha propuesta de los ingresos, los filtros por fecha y el rótulo corto de la Tendencia.

- **Ninguna pantalla arma el nombre con la quincena.** La excepción es «Para la próxima reunión» sin una conciliación abierta, que muestra el título que se propondría hoy.
- **La propuesta sale de `proposedTitle`:** «Quincena del 15-dic-2026». La de los saldos iniciales es «Saldos iniciales», y no cambia cuando al cerrar toma la quincena de sus saldos ([0015](0015-los-saldos-iniciales-son-la-primera-conciliacion.md)).
- **Se muestra tal cual, con su mayúscula.** Dentro de una frase va entre comillas, como en `Anulado en «Quincena del 15-dic-2026»`. Un artículo delante, como en «la quincena del…», supone que el título empieza por esa palabra.
- **El aviso de quincenas saltadas no usa títulos:** habla de quincenas que no tienen conciliación.
- **El tesorero puede escribir el suyo,** al abrir y mientras la conciliación está abierta. La regla es del dominio (`planOpen` y `planTitleChange`): se le quitan los espacios de los lados, en blanco queda la propuesta de su quincena y uno de más de 80 caracteres se rechaza ([0059](0059-un-texto-largo-se-rechaza-no-se-corta.md)). La de los saldos iniciales no cambia de nombre.
- **Puede no tener espacios,** así que donde se muestra lleva `overflow-wrap: anywhere`: con `break-words` el texto sigue ensanchando una celda, una rejilla o un flex.

## En la base de datos

La columna es obligatoria. La función `reconciliation_title` repite en SQL la propuesta del dominio, porque una migración no puede llamarlo. La usan dos cosas:

- **La migración que llenó las conciliaciones que ya había,** también las cerradas: el título es nuevo y ninguna cifra cambia ([0013](0013-las-cifras-de-un-acta-cerrada-no-cambian.md)).
- **El disparador `reconciliations_title`,** que pone la propuesta si una conciliación llega sin título. Durante un despliegue, la versión anterior de la app puede abrir una y no sabe mandarlo.

Si cambia la propuesta, cambian las dos funciones: una prueba de integración las compara. Los títulos ya guardados no se reescriben.

## Considered Options

- **Seguir armando el nombre y agregarle el año:** más simple, pero no deja que el tesorero escriba el suyo ([#332](https://github.com/EliabLM/alfoli-app/issues/332)).
- **Columna opcional y, si falta, armar el nombre al leer:** toda consulta tendría que acordarse de hacerlo.
- **Guardarlo siempre (elegida).**

Aplica a: `src/domain/reconciliation.ts`, `src/domain/home.ts`, `src/domain/fund-ledger.ts`, `src/server/treasury`, `prisma/migrations` y lo que nombra una conciliación en `src/app/(app)`.
