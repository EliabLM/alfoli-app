# La bitácora guarda ids, no los nombres de las personas

La bitácora solo agrega: un nombre o un correo guardado ahí no se podría quitar nunca. Por eso un registro dice a quién se refiere con su id, y el nombre se busca al leerla ([0026](0026-la-bitacora-guarda-codigos-y-se-lee-en-espanol.md)):

- **Miembros:** solo el tipo y si está activo. En un movimiento, el miembro y la cuenta van por id.
- **Equipo e invitaciones:** ids y el rol. El token de una invitación tampoco se guarda, porque con él se puede usar el enlace.

Lo que escribe el tesorero en un concepto, en el motivo de una anulación o en la nota de la plata real sí se guarda tal cual. Si ahí pone un nombre, queda.

Como el nombre se busca al leer, la bitácora muestra el nombre que cada persona tiene hoy. La excepción es el cambio del propio nombre: ese registro guarda el anterior y el nuevo, porque trata de eso. El registro del alta de la iglesia también guarda el correo del tesorero. Una invitación pendiente se muestra con su correo, que se lee de la invitación.

## Qué se guarda en cada registro

- La acción se llama `<entidad>.<verbo>`, como `fund.renamed`. Si al editar un rubro solo cambia el nombre, queda como renombrado.
- El monto va como lo escribe la base de datos.
- Las marcas opcionales, como la de diezmo anónimo o la clase del ingreso, solo salen donde están puestas. Quitar la de anónimo sí se anota, porque es un cambio.
- El cierre de los saldos iniciales guarda la quincena que tomó y la fecha que la explica ([0015](0015-los-saldos-iniciales-son-la-primera-conciliacion.md)).
- Una invitación aceptada se anota sobre la membresía que creó.

## El orden

Se muestra de lo más nuevo a lo más viejo por `seq`, el orden real de escritura, y no por la hora: los registros de una misma transacción pueden tener el mismo `created_at`. Las pruebas leen la bitácora en ese mismo orden. `seq` también es el cursor de las páginas, y viaja como texto porque un `bigint` no cruza al navegador.

El fondo no guarda qué día se desactivó. La pantalla Fondos lo lee del último registro `fund.deactivated`.

Aplica a: `src/server/audit.ts`, `src/server/treasury` (los `snapshot` de cada catálogo y `audit.ts`), `src/server/profile.ts` y `src/app/(app)/bitacora`.
