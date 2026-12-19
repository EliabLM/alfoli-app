# La copia en Excel es una lectura que queda en la bitácora

El tesorero y los pastores descargan todo lo de su iglesia en un `.xlsx` (spec [#371](https://github.com/EliabLM/alfoli-app/issues/371), historias 44 a 51). Descargar no cambia nada del libro, así que el pastor puede hacerlo; pero cada descarga entrega a una persona todos los datos de la iglesia, y por eso queda escrita.

## Cómo funciona

- **No pasa por `asTreasurer`.** `exportChurch` (`src/server/church-export.ts`) abre el contexto con `inActiveChurchOf`, que comprueba que la iglesia esté `ACTIVE` ([0076](0076-una-iglesia-que-no-esta-activa-no-escribe.md)) pero no el rol. Es la única escritura de tesorería que hace un pastor, y escribe una sola cosa: su registro `church.exported` (entidad `Church`, sin antes ni después), en la misma transacción que lee ([0034](0034-cada-cambio-se-guarda-con-su-bitacora.md)). Se lee «Descargó la copia en Excel» ([0026](0026-la-bitacora-guarda-codigos-y-se-lee-en-espanol.md)). No está en `treasury`, así que `pastor-read-only.int.test.ts` no la clasifica.
- **La bitácora se escribe al final, y el archivo no termina antes.** El registro va después de armar el libro, dentro de la transacción, y el flujo de salida solo se cierra cuando la transacción confirmó. Si algo falla en medio, la descarga se corta, no queda el registro y el navegador no recibe un archivo que parezca completo.
- **Dos puertas, para que el comando de retiro (#380) reutilice el servicio.** `writeChurchWorkbook(tx, churchId, sink)` solo escribe el libro de la iglesia en la que la transacción ya entró: no mira el flag, ni el estado, ni un usuario, ni escribe bitácora. `exportChurch` es la puerta de la app, con el usuario, el estado y la bitácora. El comando de retiro entra a la iglesia retirada con el rol dueño y llama a la primera.
- **El flag va en la ruta, no en el servicio.** `POST /exportar` (`src/app/(app)/exportar/route.ts`) responde 404 con `excel-export` apagado, 401 sin sesión, 403 sin aviso aceptado o sin iglesia, y el mensaje del servicio si la iglesia no está activa. La tarjeta está detrás del mismo flag (`getEnabledFlags`). La ruta es `POST` y no `GET` porque deja un registro: un enlace cruzado desde otro sitio no la dispara.
- **El archivo se arma en flujo.** `exceljs` escribe hoja por hoja en un `PassThrough`, sin cargar un segundo archivo en memoria; el Libro sale de los movimientos que ya se cargaron una vez, y la Bitácora se lee en tandas de 500 por `seq`. La transacción admite hasta 5 minutos porque la de Prisma corta a los 5 segundos. Con unos 5.000 movimientos y 5.000 registros tarda alrededor de un segundo y medio.
- **Los montos son números.** El dominio (`src/domain/church-export.ts`) pasa los centavos `bigint` a un número de pesos con `decimalFromCents`, sin aritmética de punto flotante, y la hoja los muestra con formato de pesos enteros; el valor guarda los centavos. Los días van como fecha sin hora y las horas, con la hora de Bogotá ([0028](0028-la-fecha-es-la-de-bogota.md)).
- **Qué trae cada hoja.** Libro (todos los movimientos de todos los fondos, no solo los del fondo General, con la marca «Anulado después» o «Anulación» y su motivo), Miembros, Fondos (con su saldo, que cuenta las salidas), Ministerios, Rubros, Cuentas, Conciliaciones, **Salidas** y Bitácora (con las mismas palabras de la pantalla, de lo más nuevo a lo más viejo). Salidas no está en la lista del spec: las salidas de los fondos viven fuera del libro ([0004](0004-salidas-fuera-del-libro.md)) y sin esa hoja la copia de una iglesia retirada no las traería. La suma de la columna Neto del Libro es el saldo del fondo General más el de los fondos apartados más lo que salió de ellos.

## Considered Options

- **Solo el tesorero descarga:** el pastor lee todo con detalle en la app ([0033](0033-cada-iglesia-ve-solo-lo-suyo.md)); negarle la copia no protege nada y el diseño lo pide.
- **No escribir nada cuando descarga el pastor:** deja a una persona con todos los datos sin rastro. Abrirle escrituras con `asTreasurer` rompería la regla de que solo el tesorero cambia el libro.
- **La bitácora al empezar:** quedaría escrita una descarga que nunca llegó.
- **Un servicio con el flag adentro:** el comando de retiro tendría que encender un flag para entregar la copia de una iglesia que se va.
- **Armar el archivo en memoria y entregarlo entero:** la Bitácora de una iglesia grande crece sin tope.
- **Elegida:** una lectura con registro, dos puertas y la ruta como guardián.

Aplica a: `src/domain/church-export.ts`, `src/server/church-export.ts`, `src/server/treasury/audit.ts` (`auditRowsNewestFirst`), `src/app/(app)/exportar`, `src/app/(app)/excel-export-card.tsx` y `next.config.ts`.
