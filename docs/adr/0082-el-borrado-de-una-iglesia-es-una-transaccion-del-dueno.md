# El borrado de una iglesia es una transacción del dueño

Cuando una iglesia deja Alfolí se le entrega su libro y 30 días después se borran sus datos (spec [#371](https://github.com/EliabLM/alfoli-app/issues/371), historias 52 a 57). Son tres comandos de consola, `church:withdraw`, `church:reactivate` y `church:purge`, envoltorios delgados de `src/server/church-withdrawal.ts`. Corren con `DATABASE_URL`, el rol dueño, como `church:activate` ([0080](0080-el-registro-de-una-iglesia-es-un-alta-propia-con-limite.md)); todos exigen `--iglesia <id>` y `--por <quién>`. Los comandos no van detrás de un flag: son de Ops. Lo único que ve el usuario, el aviso al entrar, sí ([0075](0075-lo-nuevo-llega-apagado-por-iglesia.md)).

## Retirar

- Una sola transacción: pasa la iglesia `ACTIVE` a `WITHDRAWN` con `withdrawn_at`, escribe `church.withdrawn` en la bitácora de la iglesia (por el usuario Sistema, con el operador en `after.operator`) y en la bitácora del sistema, cierra las sesiones y escribe el Excel. Si el Excel falla, la iglesia sigue activa y el archivo a medias se borra. Una iglesia en revisión o ya retirada se rechaza.
- **El Excel** sale de `writeChurchWorkbook` ([0078](0078-la-copia-en-excel-es-una-lectura-que-queda-en-la-bitacora.md)), sin pasar por el flag `excel-export`. Va a la carpeta de la variable `ALFOLI_WITHDRAWAL_DIR`, que debe ser una ruta absoluta y no puede estar dentro del directorio desde donde corre el comando (el repositorio). La carpeta queda en `700` y el archivo, `<id de la iglesia>-<AAAA-MM-DD>.xlsx`, en `600`. Se crea con `wx`: nunca pisa un archivo.
- **Las sesiones** de los usuarios que no tienen otra iglesia se cierran. Quien ya estaba dentro no sigue viendo la app: vuelve a entrar y la pantalla de la iglesia retirada ([0076](0076-una-iglesia-que-no-esta-activa-no-escribe.md)) le dice que ya no la usa. Quien tiene otra iglesia conserva su sesión.

## Reactivar

Solo una iglesia `WITHDRAWN` y mientras el día de hoy en Bogotá sea anterior a la fecha de borrado que ya muestra la pantalla (`purgeDate`: el día del retiro más 30). Vuelve a `ACTIVE`, quita `withdrawn_at`, deja `church.reactivated` en las dos bitácoras. No borra el Excel entregado ni abre las sesiones cerradas.

## Borrar

- **Se niega** si la iglesia no está `WITHDRAWN`, si no tiene fecha de retiro o si el día de hoy en Bogotá no llegó a la fecha de borrado. `purgeIsDue` y `reactivationIsOpen` (`src/domain/church-withdrawal.ts`) son complementarias: un día es de uno o del otro.
- **Una transacción** que no deja a medias nada: las filas de la iglesia, la iglesia y sus usuarios. El registro `church.purged` de la bitácora del sistema (sin `churchId`: entidad `Church`, id de la iglesia, operador, fecha) es lo último que se escribe y, si falla, no se borra nada. `system_audit_logs` alcanzó: no hizo falta una tabla nueva ni una migración. El registro lleva el id y los conteos, no el nombre de la iglesia ni de nadie.
- **Las tablas** están en `PURGED_TABLES`, en el orden que piden las llaves foráneas. Una prueba compara la lista con `information_schema`: una tabla nueva con `church_id` que se olvide rompe `church-purge.int.test.ts`. Quien agrega la tabla la suma a la lista en el lugar que le toca (después de las que la referencian).
- **La bitácora** se borra con el resto. Es de solo agregar para el rol de la app porque a ese rol se le quitan `UPDATE`, `DELETE` y `TRUNCATE` ([0034](0034-cada-cambio-se-guarda-con-su-bitacora.md)); al dueño no, y borra con el RLS de la iglesia que entró. La puerta del rol de la app sigue cerrada: una prueba lo comprueba después del borrado.
- **Los triggers de guardia** (movimientos conciliados, conciliaciones cerradas y sus partes) impiden borrar lo cerrado, que es lo que se quiere borrar aquí. El comando los apaga con `ALTER TABLE … DISABLE TRIGGER` dentro de la transacción y los enciende antes de confirmar; si la transacción falla, vuelven solos. Se piden con `lock_timeout` de 15 segundos para no esperar sin fin si la app tiene esas tablas ocupadas. No se usa `session_replication_role` porque exige superusuario. Los movimientos que anulan a otros se borran primero: la llave de la anulación es `RESTRICT`.
- **Los usuarios** que no tienen membresía en otra iglesia se borran con sus sesiones y cuentas (el correo y la clave están ahí) y con sus filas de `verifications`. El RLS impide ver las membresías de otra iglesia, así que el servicio entra una por una a las demás iglesias para saberlo. Nunca se borra el usuario `system`. Una iglesia con un usuario en común queda intacta, con ese usuario y su sesión.

## El aviso al entrar

Con el flag `church-withdrawal` encendido para la iglesia, quien entra con su correo y su clave y es de una iglesia retirada no pasa: el ingreso cierra la sesión que acaba de abrir y muestra «<iglesia> ya no usa Alfolí. Sus datos se borran el <fecha>.» sobre el formulario, con el correo escrito (`withdrawalNoticeOf`, `src/server/church-withdrawal-notice.ts`). Sin el flag, entra y ve la pantalla de la iglesia retirada, que ya trae la misma fecha. El aviso solo se da a quien acertó la clave: no dice a nadie si una iglesia está retirada.

## Considered Options

- **Una tabla nueva solo del dueño para el borrado:** `system_audit_logs` ya no tiene iglesia, solo la escribe y lee el dueño, y lleva operador, fecha y entidad.
- **`ON DELETE CASCADE` en las llaves de la iglesia:** habría que cambiar todas las llaves con una migración y el rol de la app podría borrar en cascada.
- **Descubrir las tablas al correr el borrado:** nunca olvidaría una, pero el orden de las llaves y las circulares (movimientos con conciliaciones y repartos) se decidiría a ciegas. Una lista a la vista, con una prueba que la compara con el esquema, falla antes de llegar a producción.
- **Dejar las sesiones abiertas al retirar:** el layout ya muestra la pantalla de retiro, pero quien sigue con la sesión nunca pasaría por el ingreso ni vería el aviso; cerrarlas cuesta una consulta.
- **Un botón «Retirar iglesia» en la app:** lo descartó el Design; el retiro es de Alfolí, por consola.
- **Elegida:** tres comandos, una transacción del dueño por comando y una lista de tablas comprobada contra el esquema.

Aplica a: `src/domain/church-withdrawal.ts`, `src/server/church-withdrawal.ts`, `src/server/church-withdrawal-notice.ts`, `src/app/login`, `scripts/church-command.ts`, `scripts/church-withdraw.ts`, `scripts/church-reactivate.ts`, `scripts/church-purge.ts` y `docs/deployment`.
