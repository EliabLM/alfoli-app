# Índice de decisiones por zona

Busca la zona que vas a tocar y lee sus ADR antes de cambiar código. Un ADR puede estar en varias zonas, y cada uno termina diciendo a qué rutas aplica.

## Dominio

`src/domain`

- [0001](0001-sin-partida-doble-en-v1.md): Sin partida doble en v1
- [0002](0002-el-corte-es-la-reunion.md): El corte de la conciliación es la reunión, no una fecha
- [0003](0003-un-solo-fondo-general.md): Un solo fondo General para diezmos y ofrendas
- [0004](0004-salidas-fuera-del-libro.md): Las salidas de los fondos van fuera del libro principal
- [0010](0010-los-montos-van-en-centavos.md): Los montos van en centavos enteros
- [0011](0011-los-saldos-se-suman-del-libro.md): Los saldos se suman del libro
- [0012](0012-un-movimiento-conciliado-solo-se-anula.md): Un movimiento conciliado solo se anula
- [0013](0013-las-cifras-de-un-acta-cerrada-no-cambian.md): Las cifras de un acta cerrada no cambian
- [0014](0014-el-acta-se-lee-como-la-hoja.md): El acta se lee como la hoja de la reunión
- [0015](0015-los-saldos-iniciales-son-la-primera-conciliacion.md): Los saldos iniciales son la primera conciliación
- [0016](0016-la-plata-real-se-compara-antes-del-reparto.md): La plata real se compara antes del reparto
- [0017](0017-el-reparto-sale-del-anterior.md): El reparto sale del anterior y pasa al libro al cerrar
- [0018](0018-el-diezmo-de-diezmos-se-propone-en-miles.md): El diezmo de diezmos se propone en miles y no se acumula
- [0019](0019-el-efectivo-contado-se-compara-con-efectivo.md): El efectivo contado se compara con lo registrado en Efectivo
- [0020](0020-los-avisos-no-bloquean.md): Los avisos no bloquean
- [0021](0021-desactivar-no-cambia-lo-registrado.md): Desactivar no cambia lo ya registrado
- [0022](0022-las-reglas-miran-el-tipo-no-el-nombre.md): Las reglas miran el tipo, no el nombre
- [0023](0023-cada-rubro-es-un-pago-o-un-traslado.md): Cada rubro es un pago o un traslado
- [0024](0024-una-sola-regla-para-el-nombre-de-las-personas.md): Una sola regla para el nombre de las personas
- [0025](0025-un-nombre-no-se-repite-por-mayusculas-o-tildes.md): Un nombre no se repite por mayúsculas o tildes
- [0026](0026-la-bitacora-guarda-codigos-y-se-lee-en-espanol.md): La bitácora guarda códigos y se lee en español
- [0027](0027-el-dominio-decide-y-el-servicio-guarda.md): El dominio decide y el servicio guarda
- [0028](0028-la-fecha-es-la-de-bogota.md): La fecha es la de Bogotá
- [0029](0029-el-aviso-de-privacidad-lleva-version.md): El aviso de privacidad lleva versión
- [0030](0030-invitaciones-y-claves.md): Invitaciones y claves
- [0031](0031-los-filtros-del-libro-van-en-la-direccion.md): Los filtros del Libro van en la dirección
- [0032](0032-el-inicio-muestra-cifras-ya-calculadas.md): El Inicio muestra cifras que ya calcula otra pantalla
- [0062](0062-las-listas-largas-van-por-paginas.md): Las listas largas se filtran en el servidor y van por páginas
- [0065](0065-el-titulo-de-la-conciliacion-se-guarda.md): El título de la conciliación se guarda
- [0066](0066-lo-que-trae-el-libro-suma-lo-que-toma-el-cierre.md): Lo que trae el libro suma lo que toma el cierre
- [0069](0069-la-conciliacion-no-registra-movimientos.md): La conciliación no registra movimientos
- [0070](0070-ningun-guardado-espera-sin-limite.md): Ningún guardado espera sin límite
- [0074](0074-la-ofrenda-puede-llevar-miembro.md): La ofrenda puede llevar miembro
- [0075](0075-lo-nuevo-llega-apagado-por-iglesia.md): Lo nuevo llega apagado por iglesia
- [0076](0076-una-iglesia-que-no-esta-activa-no-escribe.md): Una iglesia que no está activa no escribe
- [0077](0077-iglesia-responsable-alfoli-encargado-aceptacion-en-pantalla.md): Iglesia responsable, Alfolí encargado, aceptación en pantalla
- [0078](0078-la-copia-en-excel-es-una-lectura-que-queda-en-la-bitacora.md): La copia en Excel es una lectura que queda en la bitácora
- [0079](0079-las-paginas-publicas-buscan-la-iglesia-por-su-identificador-corto.md): Las páginas públicas buscan la iglesia por su identificador corto
- [0080](0080-el-registro-de-una-iglesia-es-un-alta-propia-con-limite.md): El registro de una iglesia es un alta propia, con límite por IP
- [0081](0081-los-primeros-pasos-se-marcan-con-los-datos-y-la-guia-se-cierra-a-mano.md): Los primeros pasos se marcan con los datos y la guía se cierra a mano
- [0082](0082-el-borrado-de-una-iglesia-es-una-transaccion-del-dueno.md): El borrado de una iglesia es una transacción del dueño
- [0085](0085-la-descarga-de-una-tabla-sale-de-una-sola-funcion.md): La descarga de una tabla sale de una sola función del dominio
- [0089](0089-alfoli-envia-correos-con-resend-y-el-restablecimiento-no-revela-cuentas.md): Alfolí envía correos con Resend, y el restablecimiento no revela cuentas
- [0090](0090-el-restablecimiento-es-un-servicio-propio-y-el-correo-sale-despues-de-responder.md): El restablecimiento de la clave es un servicio propio, y el correo sale después de responder
- [0093](0093-la-copia-guardada-vive-en-indexeddb-y-el-service-worker-solo-guarda-la-app.md): La Copia guardada vive en IndexedDB por usuario, y el service worker solo guarda la app
- [0094](0094-lo-sin-enviar-vive-junto-a-la-copia-y-se-envia-uno-por-uno.md): Lo Sin enviar vive junto a la Copia guardada y se envía uno por uno con su identificador de envío
- [0096](0096-la-conciliacion-sin-red-viaja-por-partes.md): La conciliación sin red viaja por partes: gana la última que llega y se avisa lo que pisó
- [0097](0097-lo-sin-enviar-se-corrige-y-se-borra-en-el-dispositivo-salvo-mientras-se-envia.md): Lo Sin enviar se corrige y se borra en el dispositivo, salvo lo que va en el envío en curso

## Servidor y base de datos

`src/server`, `prisma`, `scripts/create-church.ts`, `scripts/church-pending.ts`, `scripts/church-activate.ts`, `scripts/church-command.ts`, `scripts/church-withdraw.ts`, `scripts/church-reactivate.ts`, `scripts/church-purge.ts`, `scripts/user-reset-password.ts`, `scripts/flags.ts` y `src/instrumentation.ts`

- [0001](0001-sin-partida-doble-en-v1.md): Sin partida doble en v1
- [0002](0002-el-corte-es-la-reunion.md): El corte de la conciliación es la reunión, no una fecha
- [0003](0003-un-solo-fondo-general.md): Un solo fondo General para diezmos y ofrendas
- [0004](0004-salidas-fuera-del-libro.md): Las salidas de los fondos van fuera del libro principal
- [0010](0010-los-montos-van-en-centavos.md): Los montos van en centavos enteros
- [0011](0011-los-saldos-se-suman-del-libro.md): Los saldos se suman del libro
- [0012](0012-un-movimiento-conciliado-solo-se-anula.md): Un movimiento conciliado solo se anula
- [0013](0013-las-cifras-de-un-acta-cerrada-no-cambian.md): Las cifras de un acta cerrada no cambian
- [0014](0014-el-acta-se-lee-como-la-hoja.md): El acta se lee como la hoja de la reunión
- [0015](0015-los-saldos-iniciales-son-la-primera-conciliacion.md): Los saldos iniciales son la primera conciliación
- [0016](0016-la-plata-real-se-compara-antes-del-reparto.md): La plata real se compara antes del reparto
- [0017](0017-el-reparto-sale-del-anterior.md): El reparto sale del anterior y pasa al libro al cerrar
- [0018](0018-el-diezmo-de-diezmos-se-propone-en-miles.md): El diezmo de diezmos se propone en miles y no se acumula
- [0019](0019-el-efectivo-contado-se-compara-con-efectivo.md): El efectivo contado se compara con lo registrado en Efectivo
- [0020](0020-los-avisos-no-bloquean.md): Los avisos no bloquean
- [0021](0021-desactivar-no-cambia-lo-registrado.md): Desactivar no cambia lo ya registrado
- [0022](0022-las-reglas-miran-el-tipo-no-el-nombre.md): Las reglas miran el tipo, no el nombre
- [0023](0023-cada-rubro-es-un-pago-o-un-traslado.md): Cada rubro es un pago o un traslado
- [0024](0024-una-sola-regla-para-el-nombre-de-las-personas.md): Una sola regla para el nombre de las personas
- [0025](0025-un-nombre-no-se-repite-por-mayusculas-o-tildes.md): Un nombre no se repite por mayúsculas o tildes
- [0026](0026-la-bitacora-guarda-codigos-y-se-lee-en-espanol.md): La bitácora guarda códigos y se lee en español
- [0027](0027-el-dominio-decide-y-el-servicio-guarda.md): El dominio decide y el servicio guarda
- [0028](0028-la-fecha-es-la-de-bogota.md): La fecha es la de Bogotá
- [0029](0029-el-aviso-de-privacidad-lleva-version.md): El aviso de privacidad lleva versión
- [0030](0030-invitaciones-y-claves.md): Invitaciones y claves
- [0032](0032-el-inicio-muestra-cifras-ya-calculadas.md): El Inicio muestra cifras que ya calcula otra pantalla
- [0033](0033-cada-iglesia-ve-solo-lo-suyo.md): Cada iglesia ve solo lo suyo, aunque falte un filtro
- [0034](0034-cada-cambio-se-guarda-con-su-bitacora.md): Cada cambio se guarda en una transacción, con su registro en la bitácora
- [0035](0035-la-bitacora-guarda-ids-y-no-nombres.md): La bitácora guarda ids, no los nombres de las personas
- [0036](0036-los-cambios-a-la-vez-se-ordenan-en-la-base.md): Los cambios a la vez se ordenan en la base de datos
- [0037](0037-la-base-de-datos-respalda-las-reglas.md): La base de datos respalda las reglas del servicio
- [0038](0038-el-nombre-y-la-clave-solo-desde-perfil.md): El nombre y la clave solo se cambian desde Perfil
- [0039](0039-nadie-se-registra-solo.md): Nadie se registra solo
- [0040](0040-los-intentos-de-entrada-se-cuentan-por-ip.md): Los intentos de entrada se cuentan por la IP del cliente
- [0041](0041-la-app-se-construye-sin-base-de-datos.md): La app se construye sin base de datos, pero no atiende sin su configuración
- [0042](0042-la-ruta-de-salud-no-da-detalles.md): La ruta de salud no da detalles
- [0043](0043-las-cuentas-en-el-orden-en-que-se-crearon.md): Efectivo va primero y las demás cuentas, en el orden en que se crearon
- [0044](0044-las-migraciones-de-datos-se-prueban-con-datos-de-antes.md): Una migración que cambia datos se prueba con los datos de antes
- [0060](0060-como-se-prueba-la-app.md): Cómo se prueba la app
- [0061](0061-repetir-un-envio-no-registra-dos-veces.md): Repetir un envío no registra la plata dos veces
- [0062](0062-las-listas-largas-van-por-paginas.md): Las listas largas se filtran en el servidor y van por páginas
- [0065](0065-el-titulo-de-la-conciliacion-se-guarda.md): El título de la conciliación se guarda
- [0066](0066-lo-que-trae-el-libro-suma-lo-que-toma-el-cierre.md): Lo que trae el libro suma lo que toma el cierre
- [0069](0069-la-conciliacion-no-registra-movimientos.md): La conciliación no registra movimientos
- [0070](0070-ningun-guardado-espera-sin-limite.md): Ningún guardado espera sin límite
- [0072](0072-la-sesion-se-renueva-en-su-propia-ruta.md): La sesión se renueva en su propia ruta
- [0074](0074-la-ofrenda-puede-llevar-miembro.md): La ofrenda puede llevar miembro
- [0075](0075-lo-nuevo-llega-apagado-por-iglesia.md): Lo nuevo llega apagado por iglesia
- [0076](0076-una-iglesia-que-no-esta-activa-no-escribe.md): Una iglesia que no está activa no escribe
- [0077](0077-iglesia-responsable-alfoli-encargado-aceptacion-en-pantalla.md): Iglesia responsable, Alfolí encargado, aceptación en pantalla
- [0078](0078-la-copia-en-excel-es-una-lectura-que-queda-en-la-bitacora.md): La copia en Excel es una lectura que queda en la bitácora
- [0079](0079-las-paginas-publicas-buscan-la-iglesia-por-su-identificador-corto.md): Las páginas públicas buscan la iglesia por su identificador corto
- [0080](0080-el-registro-de-una-iglesia-es-un-alta-propia-con-limite.md): El registro de una iglesia es un alta propia, con límite por IP
- [0081](0081-los-primeros-pasos-se-marcan-con-los-datos-y-la-guia-se-cierra-a-mano.md): Los primeros pasos se marcan con los datos y la guía se cierra a mano
- [0082](0082-el-borrado-de-una-iglesia-es-una-transaccion-del-dueno.md): El borrado de una iglesia es una transacción del dueño
- [0085](0085-la-descarga-de-una-tabla-sale-de-una-sola-funcion.md): La descarga de una tabla sale de una sola función del dominio
- [0089](0089-alfoli-envia-correos-con-resend-y-el-restablecimiento-no-revela-cuentas.md): Alfolí envía correos con Resend, y el restablecimiento no revela cuentas
- [0090](0090-el-restablecimiento-es-un-servicio-propio-y-el-correo-sale-despues-de-responder.md): El restablecimiento de la clave es un servicio propio, y el correo sale después de responder
- [0098](0098-los-correos-salen-de-una-plantilla-comun-con-html-y-texto.md): Los correos salen de una plantilla común, con HTML y texto plano en el mismo envío
- [0092](0092-sin-conexion-se-registra-y-se-concilia-en-el-dispositivo.md): Sin conexión se registra y se concilia en el dispositivo; cerrar pide red
- [0093](0093-la-copia-guardada-vive-en-indexeddb-y-el-service-worker-solo-guarda-la-app.md): La Copia guardada vive en IndexedDB por usuario, y el service worker solo guarda la app
- [0094](0094-lo-sin-enviar-vive-junto-a-la-copia-y-se-envia-uno-por-uno.md): Lo Sin enviar vive junto a la Copia guardada y se envía uno por uno con su identificador de envío
- [0096](0096-la-conciliacion-sin-red-viaja-por-partes.md): La conciliación sin red viaja por partes: gana la última que llega y se avisa lo que pisó
- [0097](0097-lo-sin-enviar-se-corrige-y-se-borra-en-el-dispositivo-salvo-mientras-se-envia.md): Lo Sin enviar se corrige y se borra en el dispositivo, salvo lo que va en el envío en curso

## Pantallas de Conciliación y Libro

`src/app/(app)/conciliacion` y `src/app/(app)/libro`

- [0002](0002-el-corte-es-la-reunion.md): El corte de la conciliación es la reunión, no una fecha
- [0003](0003-un-solo-fondo-general.md): Un solo fondo General para diezmos y ofrendas
- [0004](0004-salidas-fuera-del-libro.md): Las salidas de los fondos van fuera del libro principal
- [0007](0007-un-formulario-rechazado-conserva-lo-escrito.md): Un formulario rechazado conserva lo escrito
- [0008](0008-los-avisos-flotantes-no-interrumpen.md): Los avisos flotantes no interrumpen al tesorero
- [0010](0010-los-montos-van-en-centavos.md): Los montos van en centavos enteros
- [0011](0011-los-saldos-se-suman-del-libro.md): Los saldos se suman del libro
- [0012](0012-un-movimiento-conciliado-solo-se-anula.md): Un movimiento conciliado solo se anula
- [0013](0013-las-cifras-de-un-acta-cerrada-no-cambian.md): Las cifras de un acta cerrada no cambian
- [0014](0014-el-acta-se-lee-como-la-hoja.md): El acta se lee como la hoja de la reunión
- [0015](0015-los-saldos-iniciales-son-la-primera-conciliacion.md): Los saldos iniciales son la primera conciliación
- [0016](0016-la-plata-real-se-compara-antes-del-reparto.md): La plata real se compara antes del reparto
- [0017](0017-el-reparto-sale-del-anterior.md): El reparto sale del anterior y pasa al libro al cerrar
- [0018](0018-el-diezmo-de-diezmos-se-propone-en-miles.md): El diezmo de diezmos se propone en miles y no se acumula
- [0019](0019-el-efectivo-contado-se-compara-con-efectivo.md): El efectivo contado se compara con lo registrado en Efectivo
- [0020](0020-los-avisos-no-bloquean.md): Los avisos no bloquean
- [0021](0021-desactivar-no-cambia-lo-registrado.md): Desactivar no cambia lo ya registrado
- [0022](0022-las-reglas-miran-el-tipo-no-el-nombre.md): Las reglas miran el tipo, no el nombre
- [0023](0023-cada-rubro-es-un-pago-o-un-traslado.md): Cada rubro es un pago o un traslado
- [0025](0025-un-nombre-no-se-repite-por-mayusculas-o-tildes.md): Un nombre no se repite por mayúsculas o tildes
- [0027](0027-el-dominio-decide-y-el-servicio-guarda.md): El dominio decide y el servicio guarda
- [0028](0028-la-fecha-es-la-de-bogota.md): La fecha es la de Bogotá
- [0029](0029-el-aviso-de-privacidad-lleva-version.md): El aviso de privacidad lleva versión
- [0031](0031-los-filtros-del-libro-van-en-la-direccion.md): Los filtros del Libro van en la dirección
- [0034](0034-cada-cambio-se-guarda-con-su-bitacora.md): Cada cambio se guarda en una transacción, con su registro en la bitácora
- [0045](0045-la-pantalla-vuelve-a-pedir-los-datos.md): La pantalla vuelve a pedir los datos después de escribir
- [0046](0046-sin-las-cifras-nuevas-no-se-muestran-las-de-antes.md): Sin las cifras nuevas no se muestran las de antes
- [0047](0047-el-cursor-va-a-donde-sigue-la-captura.md): El cursor va a donde sigue la captura
- [0048](0048-lo-que-falta-se-marca-al-guardar.md): Lo que falta se marca solo después de guardar
- [0049](0049-en-el-celular-una-parte-a-la-vez.md): En el celular, una parte a la vez
- [0050](0050-un-enlace-que-abre-un-formulario-tiene-su-direccion.md): Un enlace que abre un formulario tiene su propia dirección
- [0052](0052-que-pantallas-tienen-cargando-y-no-cargo.md): Qué pantallas tienen «Cargando» y «No cargó»
- [0053](0053-los-colores-salen-de-los-tokens.md): Los colores salen de los tokens
- [0057](0057-la-app-trata-de-usted.md): La app trata de usted
- [0059](0059-un-texto-largo-se-rechaza-no-se-corta.md): Un texto largo se rechaza, no se corta
- [0060](0060-como-se-prueba-la-app.md): Cómo se prueba la app
- [0061](0061-repetir-un-envio-no-registra-dos-veces.md): Repetir un envío no registra la plata dos veces
- [0062](0062-las-listas-largas-van-por-paginas.md): Las listas largas se filtran en el servidor y van por páginas
- [0064](0064-reaccionar-a-una-respuesta-del-servidor.md): Reaccionar a una respuesta del servidor, sin apagar la regla
- [0065](0065-el-titulo-de-la-conciliacion-se-guarda.md): El título de la conciliación se guarda
- [0066](0066-lo-que-trae-el-libro-suma-lo-que-toma-el-cierre.md): Lo que trae el libro suma lo que toma el cierre
- [0069](0069-la-conciliacion-no-registra-movimientos.md): La conciliación no registra movimientos
- [0070](0070-ningun-guardado-espera-sin-limite.md): Ningún guardado espera sin límite
- [0074](0074-la-ofrenda-puede-llevar-miembro.md): La ofrenda puede llevar miembro
- [0077](0077-iglesia-responsable-alfoli-encargado-aceptacion-en-pantalla.md): Iglesia responsable, Alfolí encargado, aceptación en pantalla
- [0085](0085-la-descarga-de-una-tabla-sale-de-una-sola-funcion.md): La descarga de una tabla sale de una sola función del dominio
- [0092](0092-sin-conexion-se-registra-y-se-concilia-en-el-dispositivo.md): Sin conexión se registra y se concilia en el dispositivo; cerrar pide red
- [0093](0093-la-copia-guardada-vive-en-indexeddb-y-el-service-worker-solo-guarda-la-app.md): La Copia guardada vive en IndexedDB por usuario, y el service worker solo guarda la app
- [0094](0094-lo-sin-enviar-vive-junto-a-la-copia-y-se-envia-uno-por-uno.md): Lo Sin enviar vive junto a la Copia guardada y se envía uno por uno con su identificador de envío
- [0096](0096-la-conciliacion-sin-red-viaja-por-partes.md): La conciliación sin red viaja por partes: gana la última que llega y se avisa lo que pisó
- [0097](0097-lo-sin-enviar-se-corrige-y-se-borra-en-el-dispositivo-salvo-mientras-se-envia.md): Lo Sin enviar se corrige y se borra en el dispositivo, salvo lo que va en el envío en curso

## Pantalla Fondos

`src/app/(app)/fondos`

- [0003](0003-un-solo-fondo-general.md): Un solo fondo General para diezmos y ofrendas
- [0004](0004-salidas-fuera-del-libro.md): Las salidas de los fondos van fuera del libro principal
- [0007](0007-un-formulario-rechazado-conserva-lo-escrito.md): Un formulario rechazado conserva lo escrito
- [0008](0008-los-avisos-flotantes-no-interrumpen.md): Los avisos flotantes no interrumpen al tesorero
- [0010](0010-los-montos-van-en-centavos.md): Los montos van en centavos enteros
- [0012](0012-un-movimiento-conciliado-solo-se-anula.md): Un movimiento conciliado solo se anula
- [0020](0020-los-avisos-no-bloquean.md): Los avisos no bloquean
- [0021](0021-desactivar-no-cambia-lo-registrado.md): Desactivar no cambia lo ya registrado
- [0022](0022-las-reglas-miran-el-tipo-no-el-nombre.md): Las reglas miran el tipo, no el nombre
- [0023](0023-cada-rubro-es-un-pago-o-un-traslado.md): Cada rubro es un pago o un traslado
- [0025](0025-un-nombre-no-se-repite-por-mayusculas-o-tildes.md): Un nombre no se repite por mayúsculas o tildes
- [0027](0027-el-dominio-decide-y-el-servicio-guarda.md): El dominio decide y el servicio guarda
- [0028](0028-la-fecha-es-la-de-bogota.md): La fecha es la de Bogotá
- [0029](0029-el-aviso-de-privacidad-lleva-version.md): El aviso de privacidad lleva versión
- [0034](0034-cada-cambio-se-guarda-con-su-bitacora.md): Cada cambio se guarda en una transacción, con su registro en la bitácora
- [0045](0045-la-pantalla-vuelve-a-pedir-los-datos.md): La pantalla vuelve a pedir los datos después de escribir
- [0046](0046-sin-las-cifras-nuevas-no-se-muestran-las-de-antes.md): Sin las cifras nuevas no se muestran las de antes
- [0052](0052-que-pantallas-tienen-cargando-y-no-cargo.md): Qué pantallas tienen «Cargando» y «No cargó»
- [0053](0053-los-colores-salen-de-los-tokens.md): Los colores salen de los tokens
- [0057](0057-la-app-trata-de-usted.md): La app trata de usted
- [0059](0059-un-texto-largo-se-rechaza-no-se-corta.md): Un texto largo se rechaza, no se corta
- [0060](0060-como-se-prueba-la-app.md): Cómo se prueba la app
- [0061](0061-repetir-un-envio-no-registra-dos-veces.md): Repetir un envío no registra la plata dos veces
- [0063](0063-el-libro-del-fondo-es-una-sola-lista.md): El Libro del fondo es una sola lista que cambia de forma
- [0064](0064-reaccionar-a-una-respuesta-del-servidor.md): Reaccionar a una respuesta del servidor, sin apagar la regla
- [0065](0065-el-titulo-de-la-conciliacion-se-guarda.md): El título de la conciliación se guarda
- [0070](0070-ningun-guardado-espera-sin-limite.md): Ningún guardado espera sin límite
- [0077](0077-iglesia-responsable-alfoli-encargado-aceptacion-en-pantalla.md): Iglesia responsable, Alfolí encargado, aceptación en pantalla
- [0092](0092-sin-conexion-se-registra-y-se-concilia-en-el-dispositivo.md): Sin conexión se registra y se concilia en el dispositivo; cerrar pide red
- [0093](0093-la-copia-guardada-vive-en-indexeddb-y-el-service-worker-solo-guarda-la-app.md): La Copia guardada vive en IndexedDB por usuario, y el service worker solo guarda la app
- [0095](0095-instalada-se-detecta-en-el-dispositivo-y-no-se-guarda.md): «Instalada» se detecta en el dispositivo y no se guarda en el servidor

## Las demás pantallas y el marco de la app

El resto de `src/app`

- [0004](0004-salidas-fuera-del-libro.md): Las salidas de los fondos van fuera del libro principal
- [0005](0005-el-tema-y-el-menu-se-recuerdan-en-el-equipo.md): El tema y el menú lateral se recuerdan en el equipo
- [0006](0006-controles-nativos-y-comodos-en-el-celular.md): Controles nativos y cómodos en el celular
- [0007](0007-un-formulario-rechazado-conserva-lo-escrito.md): Un formulario rechazado conserva lo escrito
- [0008](0008-los-avisos-flotantes-no-interrumpen.md): Los avisos flotantes no interrumpen al tesorero
- [0009](0009-la-a-de-alfoli-es-un-trazo.md): La A de Alfolí es un trazo, no texto
- [0010](0010-los-montos-van-en-centavos.md): Los montos van en centavos enteros
- [0014](0014-el-acta-se-lee-como-la-hoja.md): El acta se lee como la hoja de la reunión
- [0020](0020-los-avisos-no-bloquean.md): Los avisos no bloquean
- [0021](0021-desactivar-no-cambia-lo-registrado.md): Desactivar no cambia lo ya registrado
- [0022](0022-las-reglas-miran-el-tipo-no-el-nombre.md): Las reglas miran el tipo, no el nombre
- [0023](0023-cada-rubro-es-un-pago-o-un-traslado.md): Cada rubro es un pago o un traslado
- [0024](0024-una-sola-regla-para-el-nombre-de-las-personas.md): Una sola regla para el nombre de las personas
- [0025](0025-un-nombre-no-se-repite-por-mayusculas-o-tildes.md): Un nombre no se repite por mayúsculas o tildes
- [0026](0026-la-bitacora-guarda-codigos-y-se-lee-en-espanol.md): La bitácora guarda códigos y se lee en español
- [0027](0027-el-dominio-decide-y-el-servicio-guarda.md): El dominio decide y el servicio guarda
- [0028](0028-la-fecha-es-la-de-bogota.md): La fecha es la de Bogotá
- [0029](0029-el-aviso-de-privacidad-lleva-version.md): El aviso de privacidad lleva versión
- [0030](0030-invitaciones-y-claves.md): Invitaciones y claves
- [0032](0032-el-inicio-muestra-cifras-ya-calculadas.md): El Inicio muestra cifras que ya calcula otra pantalla
- [0033](0033-cada-iglesia-ve-solo-lo-suyo.md): Cada iglesia ve solo lo suyo, aunque falte un filtro
- [0034](0034-cada-cambio-se-guarda-con-su-bitacora.md): Cada cambio se guarda en una transacción, con su registro en la bitácora
- [0035](0035-la-bitacora-guarda-ids-y-no-nombres.md): La bitácora guarda ids, no los nombres de las personas
- [0038](0038-el-nombre-y-la-clave-solo-desde-perfil.md): El nombre y la clave solo se cambian desde Perfil
- [0039](0039-nadie-se-registra-solo.md): Nadie se registra solo
- [0040](0040-los-intentos-de-entrada-se-cuentan-por-ip.md): Los intentos de entrada se cuentan por la IP del cliente
- [0042](0042-la-ruta-de-salud-no-da-detalles.md): La ruta de salud no da detalles
- [0045](0045-la-pantalla-vuelve-a-pedir-los-datos.md): La pantalla vuelve a pedir los datos después de escribir
- [0046](0046-sin-las-cifras-nuevas-no-se-muestran-las-de-antes.md): Sin las cifras nuevas no se muestran las de antes
- [0049](0049-en-el-celular-una-parte-a-la-vez.md): En el celular, una parte a la vez
- [0050](0050-un-enlace-que-abre-un-formulario-tiene-su-direccion.md): Un enlace que abre un formulario tiene su propia dirección
- [0051](0051-las-secciones-salen-de-una-sola-lista-por-rol.md): Las secciones salen de una sola lista por rol
- [0052](0052-que-pantallas-tienen-cargando-y-no-cargo.md): Qué pantallas tienen «Cargando» y «No cargó»
- [0053](0053-los-colores-salen-de-los-tokens.md): Los colores salen de los tokens
- [0054](0054-las-fuentes-viven-en-el-repo.md): Las fuentes viven en el repo
- [0055](0055-cada-pagina-declara-solo-su-nombre.md): Cada página declara solo su nombre
- [0056](0056-una-sola-pagina-de-no-encontrado.md): Una sola página de «no encontrado»
- [0057](0057-la-app-trata-de-usted.md): La app trata de usted
- [0058](0058-la-clave-nunca-va-en-la-direccion.md): La clave nunca va en la dirección
- [0059](0059-un-texto-largo-se-rechaza-no-se-corta.md): Un texto largo se rechaza, no se corta
- [0060](0060-como-se-prueba-la-app.md): Cómo se prueba la app
- [0062](0062-las-listas-largas-van-por-paginas.md): Las listas largas se filtran en el servidor y van por páginas
- [0064](0064-reaccionar-a-una-respuesta-del-servidor.md): Reaccionar a una respuesta del servidor, sin apagar la regla
- [0065](0065-el-titulo-de-la-conciliacion-se-guarda.md): El título de la conciliación se guarda
- [0070](0070-ningun-guardado-espera-sin-limite.md): Ningún guardado espera sin límite
- [0072](0072-la-sesion-se-renueva-en-su-propia-ruta.md): La sesión se renueva en su propia ruta
- [0073](0073-lo-que-dibuja-el-servidor-no-es-de-cliente.md): Lo que dibuja el servidor no sale de un archivo de cliente
- [0074](0074-la-ofrenda-puede-llevar-miembro.md): La ofrenda puede llevar miembro
- [0075](0075-lo-nuevo-llega-apagado-por-iglesia.md): Lo nuevo llega apagado por iglesia
- [0076](0076-una-iglesia-que-no-esta-activa-no-escribe.md): Una iglesia que no está activa no escribe
- [0077](0077-iglesia-responsable-alfoli-encargado-aceptacion-en-pantalla.md): Iglesia responsable, Alfolí encargado, aceptación en pantalla
- [0078](0078-la-copia-en-excel-es-una-lectura-que-queda-en-la-bitacora.md): La copia en Excel es una lectura que queda en la bitácora
- [0079](0079-las-paginas-publicas-buscan-la-iglesia-por-su-identificador-corto.md): Las páginas públicas buscan la iglesia por su identificador corto
- [0080](0080-el-registro-de-una-iglesia-es-un-alta-propia-con-limite.md): El registro de una iglesia es un alta propia, con límite por IP
- [0081](0081-los-primeros-pasos-se-marcan-con-los-datos-y-la-guia-se-cierra-a-mano.md): Los primeros pasos se marcan con los datos y la guía se cierra a mano
- [0082](0082-el-borrado-de-una-iglesia-es-una-transaccion-del-dueno.md): El borrado de una iglesia es una transacción del dueño
- [0085](0085-la-descarga-de-una-tabla-sale-de-una-sola-funcion.md): La descarga de una tabla sale de una sola función del dominio
- [0089](0089-alfoli-envia-correos-con-resend-y-el-restablecimiento-no-revela-cuentas.md): Alfolí envía correos con Resend, y el restablecimiento no revela cuentas
- [0090](0090-el-restablecimiento-es-un-servicio-propio-y-el-correo-sale-despues-de-responder.md): El restablecimiento de la clave es un servicio propio, y el correo sale después de responder
- [0092](0092-sin-conexion-se-registra-y-se-concilia-en-el-dispositivo.md): Sin conexión se registra y se concilia en el dispositivo; cerrar pide red
- [0093](0093-la-copia-guardada-vive-en-indexeddb-y-el-service-worker-solo-guarda-la-app.md): La Copia guardada vive en IndexedDB por usuario, y el service worker solo guarda la app
- [0094](0094-lo-sin-enviar-vive-junto-a-la-copia-y-se-envia-uno-por-uno.md): Lo Sin enviar vive junto a la Copia guardada y se envía uno por uno con su identificador de envío
- [0096](0096-la-conciliacion-sin-red-viaja-por-partes.md): La conciliación sin red viaja por partes: gana la última que llega y se avisa lo que pisó
- [0097](0097-lo-sin-enviar-se-corrige-y-se-borra-en-el-dispositivo-salvo-mientras-se-envia.md): Lo Sin enviar se corrige y se borra en el dispositivo, salvo lo que va en el envío en curso

## Componentes compartidos

`src/components` y `src/lib`

- [0005](0005-el-tema-y-el-menu-se-recuerdan-en-el-equipo.md): El tema y el menú lateral se recuerdan en el equipo
- [0006](0006-controles-nativos-y-comodos-en-el-celular.md): Controles nativos y cómodos en el celular
- [0007](0007-un-formulario-rechazado-conserva-lo-escrito.md): Un formulario rechazado conserva lo escrito
- [0008](0008-los-avisos-flotantes-no-interrumpen.md): Los avisos flotantes no interrumpen al tesorero
- [0009](0009-la-a-de-alfoli-es-un-trazo.md): La A de Alfolí es un trazo, no texto
- [0024](0024-una-sola-regla-para-el-nombre-de-las-personas.md): Una sola regla para el nombre de las personas
- [0053](0053-los-colores-salen-de-los-tokens.md): Los colores salen de los tokens
- [0057](0057-la-app-trata-de-usted.md): La app trata de usted
- [0059](0059-un-texto-largo-se-rechaza-no-se-corta.md): Un texto largo se rechaza, no se corta
- [0060](0060-como-se-prueba-la-app.md): Cómo se prueba la app

## Configuración, scripts y pruebas

Los archivos de configuración de la raíz, `scripts`, `src/test` y las pruebas

- [0004](0004-salidas-fuera-del-libro.md): Las salidas de los fondos van fuera del libro principal
- [0027](0027-el-dominio-decide-y-el-servicio-guarda.md): El dominio decide y el servicio guarda
- [0028](0028-la-fecha-es-la-de-bogota.md): La fecha es la de Bogotá
- [0033](0033-cada-iglesia-ve-solo-lo-suyo.md): Cada iglesia ve solo lo suyo, aunque falte un filtro
- [0039](0039-nadie-se-registra-solo.md): Nadie se registra solo
- [0040](0040-los-intentos-de-entrada-se-cuentan-por-ip.md): Los intentos de entrada se cuentan por la IP del cliente
- [0041](0041-la-app-se-construye-sin-base-de-datos.md): La app se construye sin base de datos, pero no atiende sin su configuración
- [0043](0043-las-cuentas-en-el-orden-en-que-se-crearon.md): Efectivo va primero y las demás cuentas, en el orden en que se crearon
- [0053](0053-los-colores-salen-de-los-tokens.md): Los colores salen de los tokens
- [0059](0059-un-texto-largo-se-rechaza-no-se-corta.md): Un texto largo se rechaza, no se corta
- [0060](0060-como-se-prueba-la-app.md): Cómo se prueba la app
- [0064](0064-reaccionar-a-una-respuesta-del-servidor.md): Reaccionar a una respuesta del servidor, sin apagar la regla
- [0070](0070-ningun-guardado-espera-sin-limite.md): Ningún guardado espera sin límite
- [0073](0073-lo-que-dibuja-el-servidor-no-es-de-cliente.md): Lo que dibuja el servidor no sale de un archivo de cliente
- [0075](0075-lo-nuevo-llega-apagado-por-iglesia.md): Lo nuevo llega apagado por iglesia
- [0084](0084-el-cliente-compila-sin-concatenar-modulos.md): El cliente compila sin concatenar módulos
- [0086](0086-la-app-se-verifica-en-su-worktree-con-un-solo-comando.md): La app se verifica en su worktree con un solo comando
- [0087](0087-las-capturas-y-la-consulta-salen-del-mismo-comando.md): Las capturas y la consulta de la evidencia salen del mismo comando
- [0088](0088-la-evidencia-del-pr-se-revisa-con-una-funcion-pura.md): La evidencia del PR se revisa con una función pura que corre en Node sin instalar nada
- [0090](0090-el-restablecimiento-es-un-servicio-propio-y-el-correo-sale-despues-de-responder.md): El restablecimiento de la clave es un servicio propio, y el correo sale después de responder
- [0091](0091-la-imagen-se-construye-en-cada-pr.md): La imagen se construye en cada PR, y su build no revisa las pruebas
