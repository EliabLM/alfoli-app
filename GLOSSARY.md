# Contabilidad para iglesias

Vocabulario del dominio de Alfolí, la webapp de contabilidad para iglesias. El código usa los equivalentes en inglés de la tabla de `AGENTS.md`.

## Iglesia y personas

**Iglesia**:
Una congregación que lleva su propia contabilidad y es cliente del producto. Una denominación con varias congregaciones se maneja como varias iglesias.
_Avoid_: cliente, organización, tenant, empresa

**Datos de la iglesia**:
Lo que la iglesia dice de sí misma para sus textos legales: nombre, NIT (opcional), ciudad, dirección, teléfono, correo, representante legal o pastor responsable y contacto para consultas y reclamos (opcional). Los edita el tesorero en una pantalla que ve también el pastor, solo para leer. Cada cambio queda en la **Bitácora**. En el código son `ChurchDetails`, con `nit`, `city`, `address`, `phone`, `email`, `representative` y `contact`.
_Avoid_: perfil de la iglesia, ficha

**Copia en Excel**:
El archivo `.xlsx` con todo lo de la iglesia, una hoja por tema: Libro (todos los movimientos, los anulados marcados, y cada traslado en dos líneas, una por lado), Miembros, Fondos, Ministerios, Rubros, Cuentas, Conciliaciones, Salidas, Totales (cómo las hojas llegan a la suma del Neto del Libro) y Bitácora. Lo descargan el tesorero y el pastor desde una tarjeta en «Datos de la iglesia» y en Más, detrás del flag `excel-export`; cada descarga queda en la **Bitácora**. Se llama con el nombre de la iglesia y la fecha. Una iglesia que no está activa no la descarga desde la app; el comando de retiro la entrega con el mismo servicio. En el código es `ChurchExport` (ADR 0078).
_Avoid_: exportación, respaldo, backup

**Descarga de la tabla**:
El `.xlsx` con todo lo que cumple los filtros de una tabla, no solo la página que se ve: el Libro, el Libro del fondo y Miembros. Lo bajan el tesorero y el pastor con «Descargar Excel», junto a los filtros, detrás del flag `table-download`. Empieza con la iglesia, la tabla, los filtros en palabras, cuándo y quién lo generó; va de lo más viejo a lo más reciente, trae el Saldo solo sin filtros o con solo fechas (en el Libro del fondo, sin el filtro de sentido) y termina con una fila de totales; la del Libro del fondo suma Entra y Sale, y el Neto va en la fila de abajo. La de Miembros va en el orden de la lista (no de fechas), con Nombre, Tipo, Diezmos, Último diezmo, Total y Estado, más «Reclamo en trámite» si el flag `member-claim` está encendido, y suma los diezmos y el Total. Hasta 5.000 filas: si son más, no baja nada y pide acotar. Cada descarga queda en la **Bitácora** con la tabla y los filtros. Se llama `<Iglesia>-<Tabla>-<desde>-a-<hasta>.xlsx`. En el código es `TableDownload` (`tableSheet`, ADR 0085).
_Avoid_: exportación, reporte

**Hoja impresa**:
Lo filtrado de una tabla en una hoja carta, en blanco y negro y sin el menú, para imprimirla o guardarla en PDF desde el navegador. Sale de la misma función que la **Descarga de la tabla**, con las columnas de la pantalla, el mismo encabezado, la línea «Documento interno de la iglesia: contiene datos personales» y sin espacios para firmas. No queda en la **Bitácora**. En el código es `PrintedSheet`, lo que arma `tableSheet` con el destino `PRINT`; la vista, `LedgerPrintSheet`, sirve al Libro y al Libro del fondo (que lleva Fecha, Concepto, Entra, Sale y Saldo); la de Miembros es `PrintedMembersSheet` con `MembersPrintSheet` (Nombre, Tipo, Diezmos, Último diezmo, Total y Estado, y «(Reclamo en trámite)» junto al nombre).
_Avoid_: reporte, PDF, informe

**Estado de la iglesia**:
En qué punto está la iglesia ante Alfolí: **en revisión** (`PENDING`), a la espera de que Alfolí la active; **activa** (`ACTIVE`), la única que escribe; o **retirada** (`WITHDRAWN`), que ya no usa Alfolí y cuyos datos se borran 30 días después. Las dos últimas, sin activar, solo leen: un rechazo dice «Su iglesia está en revisión: todavía no puede registrar nada.» o «Esta iglesia ya no usa Alfolí.». En el código es `ChurchStatus`.
_Avoid_: suspendida, inactiva, bloqueada

**Registro de una iglesia**:
La página pública en que el tesorero registra su iglesia y se registra él, acepta los tres **Textos legales** y declara que actúa en nombre del representante legal o pastor responsable. La iglesia nace **en revisión** y el tesorero entra a la app viendo «Su iglesia está en revisión». Un correo que ya tiene cuenta no puede registrar otra iglesia, y cada IP tiene un **Límite de intentos**. Va detrás del flag `church-signup`. En el código es `ChurchSignup` (ADR 0080).
_Avoid_: alta, inscripción, onboarding

**Activación**:
El paso con que Alfolí pasa una iglesia de **en revisión** a **activa**, con el comando `church:activate`, después de cobrar y verificarla. Llena la fecha de activación (`activatedAt`) y queda en la **Bitácora** de la iglesia, escrita por el usuario Sistema, y en la **Bitácora del sistema**. `church:pending` lista las que esperan.
_Avoid_: aprobación, habilitación

**Límite de intentos**:
Cuántas veces seguidas se puede intentar algo abierto a cualquiera antes de que la app lo frene. En el **Registro de una iglesia**, 5 por hora por IP, que cuentan los intentos que llegan a la base, y al pasarlos se dice «Demasiados intentos desde esta conexión». En el **Restablecimiento de la clave**, 3 pedidos por hora por correo y 10 por IP, y al pasarlos se responde lo mismo de siempre sin enviar nada. Empiezan de cero al reiniciar la app. En el código es `AttemptLimiter`.
_Avoid_: bloqueo, captcha

**Restablecimiento de la clave**:
El camino con que un tesorero o un pastor que olvidó su clave pone una nueva sin pasar por nadie: con «¿Olvidó su clave?» en el ingreso escribe su correo, le llega un **Enlace para restablecer**, pone la clave nueva con las reglas de siempre, se cierran todas sus sesiones y vuelve al ingreso con «Su clave cambió. Ingrese con la nueva.». Le llega además el aviso «Su clave de Alfolí cambió». La pantalla responde siempre «Si ese correo tiene cuenta en Alfolí, le llegará un enlace en unos minutos»: no dice si el correo tiene cuenta, y a un usuario cuya iglesia está retirada no le envía nada. El cambio queda en la **Bitácora** de su iglesia («Ana Gómez cambió su clave con el enlace del correo»); el pedido, no. Va detrás del flag `password-reset` (ADR 0089). En el código es `PasswordReset` (`requestPasswordReset` y `resetPassword`; aviso `passwordChangedMail`; acción `user.passwordReset`; ADR 0090; páginas `/olvide-mi-clave` y `/clave-nueva/[token]`).
_Avoid_: recuperar la contraseña, resetear

**Enlace para restablecer**:
El enlace que lleva a poner una clave nueva. Sirve una sola vez, vence en una hora y deja de servir cuando se pide otro. Llega por correo, desde `no-responder@posagil.com`, o lo genera un **Operador** con el comando `user:reset-password` para entregarlo a mano cuando el correo no llega; el comando queda en la **Bitácora del sistema**. No es el enlace de una invitación. En el código es `ResetLink` (`issueResetLink`, `resetLinkUsable`; a mano, `handOutResetLink`); la base guarda solo el hash de su token, en `verifications` (ADR 0090).
_Avoid_: token, código, clave temporal

**Tesorero**:
La persona que lleva los libros de la iglesia y registra los movimientos. En v1 es el único rol que escribe; normalmente es un voluntario, no un contador.
_Avoid_: administrador, contador, usuario

**Miembro**:
Persona, familia o empresa que aparece en el catálogo de la iglesia para registrar sus diezmos y, cuando se indica, sus ofrendas. Se anota tal como va en el libro: «García Pérez» si es familia, «Ana Gómez» si es persona, «Ferretería El Tornillo S.A.S.» si es empresa. El nombre de una persona o una familia sigue las mismas reglas que el de un usuario; el de una empresa admite además números, punto y «&». Es único en la iglesia, sin contar mayúsculas ni tildes, esté activo o desactivado. Dos familias con el mismo apellido se distinguen en el nombre: «Rincón Ortega Lucía» y «Rincón Ortega Marta».
_Avoid_: donante, feligrés, usuario

**Reclamo en trámite**:
Marca que el tesorero pone a un **Miembro** cuando reclama por sus datos, y quita cuando se resuelve (Ley 1581 de 2012, art. 15). Guarda desde qué día está (`claimSince`); poner y quitar queda en la **Bitácora**. Se ve en la lista de Miembros y en su historial; los pastores la ven y no la cambian. Va detrás del flag `member-claim`.
_Avoid_: queja, denuncia

**Historial del miembro**:
Todo lo que un miembro ha dado: sus diezmos y las ofrendas que llevan su nombre, cada uno con su fecha, monto, cuenta y quincena (o «Pendiente»), con el total de diezmos, el de ofrendas y el total. Lo anulado sigue a la vista, marcado, y no suma. Se puede ver por año y por mes, según la fecha del movimiento.
_Avoid_: estado de cuenta, extracto, certificado

**Periodo del historial**:
El año y el mes que se ven en el historial de un miembro. Sin pedirlo es el año actual; «Todos» muestra todos los años y apaga el mes. Cuenta por la fecha del movimiento, también para un movimiento anulado: sale en el periodo de su fecha y no en el de su anulación. Los totales suman todo el periodo, no solo las líneas que se ven. En el código es `HistoryPeriod`.
_Avoid_: rango de fechas (el historial solo filtra por año y mes), filtro de fechas

## Dinero

**Libro**:
El libro del **Fondo General**: lo de la reunión, con Fecha | Concepto | Ingreso | Gasto | Saldo. Muestra sus ingresos (diezmos y ofrendas), sus gastos y los traslados del reparto, que salen de él hacia un fondo apartado, y su saldo por cuenta. Cada gasto lleva ministerio y cuenta, y siempre sale del General. No tiene filtro de fondo ni registra traslados entre fondos. Los movimientos viejos de un fondo apartado, de antes de que el Libro fuera solo del General, se ven y se anulan en el **Libro del fondo**. La fecha de un movimiento es la que anota el tesorero; para los ingresos de la reunión, normalmente la de la quincena, que es la que la app propone.
_Avoid_: diario, libro mayor

**Tipo de movimiento**:
El filtro del Libro que reparte sus líneas en siete clases: Diezmo, Diezmo anónimo, Ofrenda, Gasto, Traslado entre cuentas, Traslado a un fondo (el traslado entre fondos del reparto) y Anulación. Admite varios a la vez. El **Saldo inicial** no es de ningún tipo. En el código es `EntryKind`.
_Avoid_: categoría, clase (la clase es la del ingreso: diezmo u ofrenda)

**Resumen del rango**:
Lo que el Libro muestra arriba mientras hay un filtro de fechas, en el lugar de los saldos por cuenta: saldo antes del rango, ingresos, gastos y saldo al final, los de la cuenta si además se filtra por cuenta. Con un filtro de tipo, ministerio, rubro, miembro o estado quedan solo ingresos y gastos de lo filtrado, porque el saldo de una parte del libro no es plata que exista. Ingresos y gastos son los de las columnas del Libro. No es el **Resumen de la quincena**.
_Avoid_: resumen del periodo, extracto, balance

**Saldo inicial**:
La plata que tenía cada fondo en cada cuenta cuando el libro empezó, según la última reunión en papel. Es un movimiento de su propio tipo: suma al saldo y no es un ingreso. Se carga, por fondo y cuenta, en la primera conciliación de la iglesia, que se compara con la plata real y, al cerrarse, deja fijo el punto de partida; después un saldo inicial solo se anula. Un fondo que se crea después puede traer también el suyo, lo que ya tenía en papel: es la primera entrada de su **Libro del fondo**, sin cuenta y fuera de la conciliación.
_Avoid_: saldo de apertura, ingreso inicial, migración

**Saldo anterior**:
El saldo del **Fondo General**, en todas las cuentas, tal como quedó al cerrar la última conciliación; antes de la primera, su saldo inicial, o cero. Se muestra junto a los diezmos de la quincena mientras se registran, y es el mismo del **Resumen de la quincena**.
_Avoid_: saldo inicial, saldo acumulado

**Fondo**:
Plata apartada para un destino, con su saldo y su propio libro (**Libro del fondo**): entra solo por el **Reparto** y sale solo por **Salidas**. El **Fondo General** es el del libro principal. El fondo dice para qué es la plata y la **Cuenta**, dónde está. Toda iglesia tiene el General y el diezmo de diezmos; los demás, como protemplo o el gabinete infantil, los crea el tesorero en la pantalla Fondos, solo con su nombre y, si ya tenían plata en papel, con su saldo inicial. Al crear uno nace su **Rubro** de traslado, con el mismo nombre (con «(traslado)» si ya había un rubro así), para que salga en el reparto. Renombrarlo no cambia a dónde apunta su rubro. Se desactiva solo con saldo cero, junto con su rubro, y al reactivarlo vuelven los dos; mientras está desactivado su saldo no cambia: no se edita, anula ni borra un movimiento que lo cambiaría (otro concepto u otra fecha sí se puede); el General y el diezmo de diezmos no se desactivan. El diezmo y la ofrenda no son fondos: son clases de ingreso del **Fondo General**.
_Avoid_: categoría, rubro, cuenta

**Fondo General**:
El fondo de la plata de la iglesia que no está apartada para algo: a él entran los diezmos y las ofrendas, y de él salen el diezmo de diezmos, los pagos del reparto y los traslados a los demás fondos. Hay uno en cada iglesia: se reconoce por su tipo (se puede renombrar) y no se desactiva ni se borra. Reemplaza a los fondos de diezmos y de ofrendas de antes, que quedaron como **Fondo retirado** (ADR 0003).
_Avoid_: fondo de diezmos, fondo de ofrendas, caja general

**Clase del ingreso**:
Lo que es un ingreso del **Fondo General**: **Diezmo** u **Ofrenda**. El tesorero la elige donde elige el fondo, y de ella salen las reglas del miembro, los totales de diezmos, el resumen de la quincena, el efectivo contado y la base del diezmo de diezmos. Su anulación lleva la misma clase. Los ingresos de los demás fondos y los saldos iniciales no tienen clase.
_Avoid_: tipo de ingreso, fondo de diezmos, fondo de ofrendas

**Fondo retirado**:
Cada uno de los fondos de diezmos y de ofrendas de antes, que quedaron sin movimientos al juntarse en el **Fondo General**. Sigue en el catálogo, desactivado, porque la bitácora lo nombra; no se activa de nuevo ni se borra, porque lo que se registrara en él no contaría como diezmo ni ofrenda.
_Avoid_: fondo inactivo, fondo borrado

**Ministerio**:
La etiqueta que dice quién gastó: no tiene plata ni saldo y no cambia de qué fondo sale un gasto. La plata apartada para algo vive en un fondo, no en un ministerio. Por ejemplo: junta ministerial, evangelístico, infantil (gabinete infantil), caballeros, damas, alabanzas, ujieres o diáconos, eventos. Cada gasto pertenece a un ministerio y el presupuesto es anual por ministerio. Administración es el ministerio por defecto, para lo que no es de ninguno en particular: existe en toda iglesia, se reconoce por su tipo (se puede renombrar) y no se desactiva ni se borra. Los demás los crea, desactiva y borra el tesorero; uno con movimientos no se borra.
_Avoid_: departamento, área, proyecto

**Diezmo**:
Ingreso que se identifica con la persona, familia o empresa que lo dio. Regla del sistema: es una clase de ingreso del **Fondo General**, no un fondo, y siempre lleva su miembro, salvo que sea un diezmo anónimo. En la quincena es la suma de los sobres y de las transferencias identificadas.
_Avoid_: ofrenda, donación

**Diezmo anónimo**:
Diezmo de una persona que no se identifica: un sobre o una transferencia sin nombre. No es una ofrenda: es un diezmo sin miembro, marcado como anónimo, y cuenta en el total de diezmos y en el diezmo de diezmos. Mientras esté pendiente se le puede asignar un miembro.
_Avoid_: ofrenda, diezmo sin miembro, diezmo suelto

**Ofrenda**:
Una clase de ingreso del **Fondo General**, no un fondo: el efectivo suelto (sin sobre) más las ofrendas en transferencia. Normalmente no se sabe de quién es y no lleva miembro; si el tesorero lo indica, lleva el del miembro que la dio (ADR 0074). Sin miembro es una ofrenda normal: no se marca como anónima. Se cuenta aparte; ya no es el residuo del total menos los diezmos.
_Avoid_: diezmo, donación

**Transferencia**:
Plata que llega a una cuenta digital, como el Nequi del tesorero. Se entra una a una, con la cuenta a la que llegó y con la persona cuando es diezmo.
_Avoid_: consignación, depósito, pago

**Cuenta**:
El lugar donde está la plata, con su propio saldo: la cuenta Efectivo, que tienen los pastores, o una cuenta digital como un Nequi. Toda iglesia tiene la cuenta Efectivo, una sola y fija (no se renombra ni se desactiva); las demás las crea el tesorero en el catálogo de Cuentas, y la iglesia nace con una, «Nequi del tesorero». El tesorero las renombra, las desactiva solo cuando su saldo está en cero y las reactiva; una desactivada no se ofrece en movimientos nuevos, mientras lo esté su saldo no cambia (no se edita, anula ni borra un movimiento que lo cambiaría) y ninguna cuenta con movimientos se borra. Dos cuentas de una iglesia no se llaman igual, sin contar mayúsculas ni tildes, estén activas o desactivadas. El fondo dice para qué es la plata; la cuenta, dónde está. Cada movimiento sale de una cuenta o llega a ella. El saldo de una cuenta es la plata del **Fondo General** que hay en ella: la de los fondos apartados no está en ninguna cuenta. El libro muestra el saldo de cada una y avisa, sin bloquear, si una queda en negativo. La conciliación compara cada cuenta con su plata real.
_Avoid_: medio, forma de pago, método

**Fondo apartado**:
Todo fondo menos el **Fondo General** y los **Fondos retirados**: plata que los pastores apartan para algo, como el diezmo de diezmos, protemplo o el gabinete infantil. Tiene su **Libro del fondo** y sus **Salidas**.
_Avoid_: fondo restringido, subcuenta

**Salida**:
Plata que sale de un fondo apartado (todos menos el **Fondo General**), con fecha, concepto y monto: a quién se le dio y para qué. Va en el libro propio del fondo, fuera del libro principal: no lleva cuenta, ministerio ni rubro, y ninguna conciliación la toma (ADR 0004). Por eso se corrige y se borra cuando se quiera, y la bitácora guarda el antes y el después. En un fondo desactivado no se registra, corrige ni borra ninguna: primero se reactiva. «Repetir» la copia con la fecha de hoy. Si deja el fondo en negativo, la app avisa sin bloquear. En el libro del fondo no se registran entradas: la plata del fondo entra por el reparto.
_Avoid_: gasto, egreso, retiro

**Libro del fondo**:
El libro propio de un fondo apartado, con Fecha | Concepto | Entra | Sale | Saldo, lo más reciente primero. Entra su saldo inicial (el que se anotó al crear el fondo, o el de la carga en papel) y los traslados que le hizo el reparto, con el título de la conciliación en el concepto; sale cada **Salida** y los gastos y traslados viejos que salieron del fondo desde el libro, con sus anulaciones. Esos movimientos viejos se corrigen (si están pendientes) o se anulan desde aquí, y no salen en el **Libro**. El pastor lo lee sin poder cambiarlo.
_Avoid_: extracto, mayor del fondo

**Traslado entre fondos**:
Movimiento que pasa plata del **Fondo General** a un fondo apartado por decisión de los pastores. Solo lo crea el **Reparto** al cerrar la conciliación; el Libro no registra traslados sueltos. Es un solo registro con fondo de origen y de destino: en el Libro es plata que sale del General, y en el **Libro del fondo**, plata que entra.
_Avoid_: préstamo, transferencia, traslado entre cuentas

**Traslado entre cuentas**:
Movimiento que pasa plata de una cuenta a otra sin cambiar de fondo: un pastor consigna efectivo al Nequi, el tesorero saca del Nequi para pagar en efectivo o pasa plata de su Nequi al del pastor. Ni el fondo ni el total cambian.
_Avoid_: consignación, retiro, traslado entre fondos, traslado entre medios

**Persona vinculada**:
Persona vinculada a la tesorería a la que la iglesia le hace un pago. El gasto se marca como «Pago a una persona vinculada a la tesorería», y el **Libro** muestra esos pagos aparte, con su total, para revisarlos.
_Avoid_: beneficiario

**Rubro**:
La línea del **Reparto**. Es un **pago** (un gasto: arriendo, aseo, servicios públicos, mantenimiento, ayuda a necesitados, santa cena…), con su ministerio por defecto, normalmente Administración, o un **traslado a un fondo** (gabinete infantil, protemplo), con su fondo de destino: uno activo y distinto del **Fondo General**. El tesorero los crea y edita en el catálogo de Rubros; un fondo o un ministerio al que apunte un rubro no se borra, solo se desactiva. En el libro, el rubro es una dimensión opcional del gasto, además de fondo y ministerio, que se elige entre los de pago y sirve para reportes.
_Avoid_: categoría, partida, fondo

**Rubro fijo**:
Cada uno de los tres rubros que toda iglesia tiene: **Diezmo de diezmos** (traslado a ese fondo), **Nómina** (pago, una línea del reparto por persona, con cargo y nombre en el concepto) y **Otros gastos** (pago, para lo puntual, con concepto obligatorio). Se reconocen por su tipo: se renombran, pero no se desactivan ni se borran, y su tipo no cambia.
_Avoid_: rubro por defecto, rubro del sistema

**Diezmo de diezmos**:
La primera línea del **Reparto**: el traslado del **Fondo General** al fondo propio que lleva el mismo nombre. Cada reparto tiene como máximo una: mientras esté, «Agregar línea» no la ofrece, y la app no guarda ni cierra un reparto con dos. La app propone el 10 % de los diezmos de la conciliación (anónimos incluidos y descontadas las anulaciones), truncado a miles; el tesorero puede cambiarlo, dejarlo en cero o quitar la línea, y volver a la propuesta con «Usar». Mientras nadie toque el reparto, la propuesta sigue lo que se vaya registrando en el **Libro**; no se copia de la reunión anterior. No se ve en el conteo ni en el resumen de la quincena. Lo no trasladado no queda pendiente. La conciliación de los saldos iniciales no tiene reparto: si toma diezmos, no traslada su 10 %, que se queda en el **Fondo General** y la reunión siguiente no lo propone. Las actas cerradas antes muestran su traslado como una línea del reparto.
_Avoid_: ofrenda de alabanzas, diezmo del diezmo

**Reparto**:
Lo que deciden los pastores en la reunión con la plata del **Fondo General**: cada línea es un pago o un traslado a un fondo, en una o varias cuentas. La primera es el **Diezmo de diezmos**. En el acta, lo repartido se resta del total y lo que queda es el saldo anterior de la próxima reunión. Las conciliaciones cerradas antes de que la app tuviera el paso del reparto muestran como reparto solo su traslado al diezmo de diezmos.
En la conciliación abierta, el reparto se arma con **Líneas del reparto** sobre lo que hay para repartir: el saldo del **Fondo General** en cada cuenta, con los gastos pendientes ya descontados. Muestra lo que queda en cada cuenta y se guarda solo con la conciliación abierta, sin tocar el libro. La primera vez sale con el diezmo de diezmos propuesto y los demás rubros activos en cero (menos Otros gastos); después, lleno con el último reparto cerrado, salvo el diezmo de diezmos, que siempre es la propuesta de esa reunión.
Al cerrar la conciliación, cada parte con plata pasa al libro, ya conciliada y con la fecha de la reunión: un pago es un gasto del **Fondo General** con el concepto y el ministerio de su línea; un traslado, un traslado del General al fondo de su rubro. Las líneas y partes en cero no crean nada. Lo que queda sigue en el General. Si el tesorero nunca tocó el reparto, se cierra con el que salió lleno.
_Avoid_: ejecución de presupuesto, presupuesto, distribución

**Línea del reparto**:
Cada renglón del **Reparto**: un rubro, un concepto (el nombre y cargo en la Nómina; obligatorio en Otros gastos), el ministerio si es un pago, y de qué cuenta sale y cuánto. «Dividir» la saca de varias cuentas, una parte por cuenta, cada una con su monto; la línea muestra su total. Una línea en cero no mueve plata.
_Avoid_: partida, ítem

**Sobregiro**:
Lo repartido de una cuenta pasa lo que el **Fondo General** tiene en ella. La app avisa cuánto falta en cada cuenta («Faltan $200.000 en Nequi del pastor») y nunca impide cerrar.
_Avoid_: descuadre, saldo en rojo, diferencia

## Control

**Lo que trae el libro**:
El resumen de los movimientos pendientes en una conciliación abierta, que son los que se lleva al cerrarla. Una fila por grupo, con cuántos son y cuánto suman: diezmos en efectivo, en transferencia y en total; ofrendas en efectivo, en transferencia y en total; gastos; y **Otros**, con los traslados entre cuentas, las anulaciones y lo que no cabe en las demás, solo si hay alguno. En transferencia es todo ingreso que no entró a la cuenta Efectivo. Cada pendiente está en una sola fila. No se guarda: se calcula con el libro.
_Avoid_: resumen de la quincena, pendientes del libro

**Conteo**:
El acto de contar la plata dentro de una conciliación: se anota el **Efectivo contado** y la **Plata real** de cada cuenta, y el **Resumen de la quincena** dice cuánto entró. No registra movimientos: los diezmos, las ofrendas y los gastos ya vienen del **Libro**, y lo que falte se registra allá. Junta varios cultos y no se segmenta por culto.
_Avoid_: arqueo, cierre de caja, culto

**Sobre**:
El diezmo en efectivo de una persona, familia o empresa. Se registra en el **Libro**, uno por uno, con su miembro o como diezmo anónimo. Todo diezmo en la cuenta Efectivo cuenta como sobre en el efectivo contado y en los totales de diezmos.
_Avoid_: ofrenda, comprobante

**Efectivo suelto**:
La ofrenda en efectivo que llegó sin sobre. Se registra en el **Libro** como una ofrenda en la cuenta Efectivo, en uno o varios movimientos, cada uno con su miembro si se indica. Los conteos de antes la anotaban en la reunión, con el concepto «Ofrenda suelta» si no llevaba otro; esos movimientos se ven y se corrigen como cualquier ofrenda.
_Avoid_: caja menor, sobrante

**Efectivo contado**:
El total de billetes que se cuenta en la reunión. Se compara con lo registrado en la cuenta Efectivo que toma la conciliación (los ingresos en efectivo de cualquier fondo, menos las anulaciones de ingresos en efectivo); las cuentas digitales no cuentan. Dice si cuadra, cuánto falta por registrar o cuánto sobra. No es un movimiento, no cambia saldos y no es la plata real. Se corrige mientras la conciliación está abierta y nunca impide cerrarla.
_Avoid_: plata real, arqueo, conteo de billetes

**Resumen de la quincena**:
Las cinco líneas de la hoja de la reunión, la última parte del conteo: **Diezmo** (los diezmos de la conciliación, en efectivo y por transferencia, anónimos incluidos), **Ofrenda** (las ofrendas, en todas las cuentas), **Total quincena** (la suma de las dos), **Saldo anterior** (el saldo del **Fondo General**, como quedó al cerrar la última conciliación; antes de la primera, su saldo inicial, o cero) y **Total** (Total quincena más Saldo anterior). Son cifras netas: una anulación de un diezmo o de una ofrenda resta. No se guarda: se calcula con el libro. Su Saldo anterior es el mismo **Saldo anterior** de los totales de diezmos.
_Avoid_: balance, informe, cierre de la quincena

**Plata real**:
La plata del **Fondo General** que de verdad hay en cada cuenta el día de la reunión: el efectivo que tienen los pastores y el saldo de cada cuenta digital. La plata de los fondos apartados se guarda aparte y no se cuenta. Se cuenta antes del **Reparto** de esa reunión: lo repartido sale de las cuentas al cerrar, así que los movimientos que crea el cierre no entran en la comparación, y la reunión siguiente ya no los espera. Se anota en la conciliación, un monto por cuenta, y puede ser cero. Se anota la de cada cuenta activa y la de las desactivadas que todavía tengan saldo del General. Las conciliaciones cerradas antes de que fuera solo del General la compararon con todos los fondos, y su acta conserva esas cifras.
_Avoid_: saldo real, arqueo, conteo

**Diferencia**:
Plata real menos lo que dice el libro del **Fondo General**, por cuenta. Si es negativa, falta; si es positiva, sobra. Las salidas de un fondo apartado no la cambian. Puede llevar una nota que la explique y nunca impide cerrar la conciliación.
_Avoid_: descuadre, ajuste, faltante (como nombre del campo)

**Conciliación**:
La reunión con los pastores que cierra una quincena. Se lleva todos los movimientos pendientes hasta ese momento, sin importar su fecha; no registra ninguno, porque eso se hace en el **Libro**. Contiene el conteo, compara el saldo de cada cuenta del libro con su plata real, deja constancia de las diferencias en su acta y pasa su **Reparto** al libro. Para cerrarla hay que marcar al menos un presente. Una vez cerrada, sus movimientos no se editan; solo se anulan. Mientras está abierta se puede borrar, menos la de los saldos iniciales: se va lo anotado en ella, sus movimientos siguen pendientes en el **Libro** y la Bitácora guarda su título.
_Avoid_: cierre, arqueo, auditoría

**Quincena**:
La fecha de corte de una conciliación: el último 15 o fin de mes ya pasado el día de la reunión. Con ella se propone el **Título de la conciliación**. Es también la fecha que el **Libro** propone para un ingreso mientras la conciliación está abierta. La reunión del 6 de diciembre es la «quincena del 30 de noviembre» aunque incluya plata del 4 de diciembre. No es un rango de fechas. Una reunión el mismo día 15 o el último día del mes toma la quincena anterior, porque ese día aún no ha pasado: la del 15 de diciembre es la «quincena del 30 de noviembre» y la del 31 de diciembre, la «quincena del 15 de diciembre». La conciliación de los saldos iniciales es la excepción: toma la quincena de la fecha de los saldos (la última reunión en papel) y no la del día en que se cargan, y desde ella se cuentan las quincenas saltadas. En los filtros, los atajos «Esta quincena» y «Quincena anterior» sí son rangos de fechas: la mitad del mes en la que cae hoy (del 1 al 15 o del 16 a fin de mes) y la que le precede.
_Avoid_: corte, periodo

**Título de la conciliación**:
El nombre con el que se ve una conciliación en toda la app. Al abrirla, la app propone el de su **Quincena**, con el año, como «Quincena del 15-dic-2026», y el tesorero lo acepta o escribe otro de hasta 80 caracteres; en blanco, queda la propuesta. Se cambia mientras la conciliación está abierta, con registro en la bitácora, y queda fijo al cerrarla. El de la conciliación de los saldos iniciales es «Saldos iniciales» y no se cambia.
_Avoid_: nombre de la quincena, encabezado

**Sobre qué**:
El filtro de la Bitácora que agrupa sus registros por aquello que se cambió: Movimientos, Conciliaciones y reparto, Fondos y salidas, Miembros, Catálogos, y Usuarios y equipo. En el código es `AuditTopic`.
_Avoid_: categoría, módulo

**Quincena saltada**:
Una quincena que quedó sin conciliación: las que hay entre la última conciliada y la que cerraría una reunión hecha hoy (o la conciliación abierta). La app se lo avisa al tesorero y no bloquea nada.
_Avoid_: quincena vencida, atraso

**Acta**:
Lo que queda de una conciliación cerrada y se lee como la hoja de la reunión: arriba, el resumen de la quincena en siete líneas (diezmos, ofrendas, total quincena, saldo anterior, total, repartido y lo que queda, que es el total menos lo repartido) junto a los presentes; debajo, los movimientos por bloques, cada uno con su subtotal y solo si tiene algo (diezmos por miembro en orden alfabético con los anónimos al final y el subtotal por cuenta, ofrendas (con su miembro, si lo llevan), reparto con el diezmo de diezmos como primera línea y una fila por parte con plata; si el cierre pasó líneas al libro, al pie van lo disponible, lo repartido y lo que queda en el **Fondo General**, en total y por cuenta, y si no, el total repartido y lo que queda del resumen, como en las actas cerradas antes; otros gastos, traslados y anulaciones); al final, el **Control**. Los otros gastos y las anulaciones no cambian el resumen: solo salen en su bloque, salvo la anulación de una línea del reparto, que se descuenta de lo repartido. Por eso, cuando el cierre pasó líneas al libro, lo que queda al pie del bloque Reparto (el General al cerrar) puede no ser lo que queda del resumen (el total menos lo repartido). Desde un acta se pasa al **Acta anterior** y al **Acta siguiente**: las conciliaciones cerradas de la iglesia, por la fecha de la reunión. Se imprime o se guarda en PDF desde el navegador, en una hoja en blanco y negro con lugares para firmar a mano y la línea «Documento interno de la iglesia: contiene datos personales». No se guarda aparte: se arma con los movimientos que tomó, así que un acta ya cerrada se lee igual sin migrar datos. De cada presente guarda el nombre que tenía al cerrarse la conciliación, para que el acta no cambie si luego lo cambia.
_Avoid_: informe, reporte

**Anulado después**:
Movimiento de un acta que se anuló más tarde. Sigue en su acta tal cual, sin cambiar ninguna cifra, con la marca «Anulado en» seguida del título de la conciliación y el enlace al acta que tomó la **Anulación**; mientras ninguna la haya tomado, dice «Anulado · pendiente de conciliar».
_Avoid_: borrado, tachado

**Control**:
La última sección del acta, la constancia del cuadre: por cada cuenta, lo que decía el libro al cerrar, la plata real, la diferencia y su nota; y el efectivo contado con su diferencia, si se anotó. Muestra la cuenta Efectivo, la primera cuenta digital y cualquier otra que tuviera plata anotada o saldo: una cuenta creada después no aparece en un acta ya cerrada.
_Avoid_: arqueo, cuadre (como título)

**Acta de apertura**:
El acta de la conciliación de los saldos iniciales. Tiene los presentes y el bloque «Saldos iniciales» con lo que había en cada cuenta; si la plata real de una cuenta no cuadró o tiene nota, lo dice en su línea. No hubo conteo, así que no tiene resumen de la quincena, reparto ni Control. Si tomó otros movimientos, salen en sus bloques como en cualquier acta.
_Avoid_: acta inicial, acta de saldos

**Movimiento de fecha anterior**:
Movimiento con fecha de una quincena anterior a la de la conciliación que lo tomó, es decir, que entró tarde. Para la quincena del 30 son los fechados hasta el 15; para la del 15, hasta el fin del mes anterior. El acta lo marca.
_Avoid_: atrasado, extemporáneo

**Para la próxima reunión**:
Los pendientes, sumados como el resumen de la quincena, bajo el título de la conciliación abierta o, si no hay una, el que se propondría al abrirla hoy. No es un rango de fechas ni una conciliación. Es el primer bloque del Inicio.
_Avoid_: quincena en curso, quincena actual

**Saldos** (del Inicio):
Dónde está la plata hoy: el fondo General con lo que hay en cada cuenta, como lo suma el Libro, y cada fondo apartado activo, también en cero, en el orden de la pantalla Fondos. Es el segundo bloque del Inicio.
_Avoid_: balance, estado de cuenta

**Tendencia** (del Inicio):
Barras apiladas de diezmo y ofrenda de las últimas 6 conciliaciones cerradas, una barra por conciliación rotulada con su quincena, sin la de los saldos iniciales y sin huecos por las quincenas que nadie conciliara. No sale mientras la iglesia no tenga una conciliación cerrada. Es el cuarto bloque del Inicio.
_Avoid_: histórico, evolución

**Última reunión**:
La última conciliación cerrada, sin contar la de los saldos iniciales, resumida en el Inicio con las siete líneas de su **Acta** y las cuentas que no cuadraron, o «Cuadró». Una cuenta sin plata real anotada no cuenta como diferencia. Abre su acta.
_Avoid_: último cierre, última quincena

**Pendiente**:
Movimiento registrado que aún no ha tomado ninguna conciliación. Se puede editar.
_Avoid_: abierto, borrador

**Anulación**:
Movimiento inverso, con motivo, que deja sin efecto otro movimiento ya conciliado. El original no se borra ni se edita.
_Avoid_: borrado, reverso, corrección

**Envío**:
Cada vez que un formulario manda a registrar plata. Repetir un envío que no tuvo respuesta no la registra dos veces; dos registros iguales hechos a propósito son dos envíos.
_Avoid_: petición, solicitud, transacción

**Sin enviar**:
Lo que el tesorero hizo en un dispositivo sin conexión, o con una señal que no respondió, y todavía no llegó al servidor: un **Envío** (un ingreso, un gasto, un traslado entre cuentas o la salida de un fondo apartado), un miembro nuevo (`MEMBER`, que va antes de lo que lo usa y, si ya existía uno con ese nombre sin contar mayúsculas ni tildes, se resuelve a ese) o un cambio de la conciliación abierta. Se corrige o se borra en ese dispositivo y se envía solo al volver la red, en el orden en que se hizo. Las cifras del dispositivo ya lo suman, con una marca que dice «Sin enviar» y el monto (en el Libro y en los Saldos); la salida de un fondo apartado se suma en su libro del fondo. Mientras se envía, la fila dice «Enviando…». Si el servidor lo rechaza, sigue sin enviar con su motivo, hasta que el tesorero lo corrija o lo descarte. Mientras un dispositivo tenga algo sin enviar, desde ahí no se cierra la conciliación. No es un **Pendiente**: un pendiente ya está en el libro. Va detrás del flag `offline-mode`. En el código es `Unsent`, guardado en el almacén `sin-enviar` de la base `alfoli-copia`, y lo recibe `receiveUnsent` (ADR 0094).
_Avoid_: pendiente, en cola, borrador, offline

**Aviso al cerrar sesión**:
Pregunta «¿Cerrar sesión?» que sale cuando el dispositivo tiene algo **Sin enviar** de quien cierra: dice cuántos son y que, si cierra, se borran y no llegan al libro. «Seguir en Alfolí» no borra nada; «Cerrar sesión y borrarlos» borra la **Copia guardada** y lo Sin enviar de esa persona. Si la sesión vence en vez de cerrarse, lo Sin enviar se conserva hasta que la misma persona vuelva a entrar; el servidor rechaza un envío cuyo dueño no es la sesión. En el código es `SignOutNotice` (`useSignOut`, `leaveSavedCopy`; ADR 0094).
_Avoid_: confirmación de salida, advertencia de pérdida

**Rechazado**:
Lo **Sin enviar** que el servidor no aceptó (una cuenta desactivada mientras tanto, por ejemplo). No se pierde ni se reintenta solo: queda en el dispositivo con su motivo en español hasta que el tesorero lo corrige y lo reenvía, o lo descarta. Un rechazado no frena lo que sigue. Cuenta en el contador del menú y en la barra roja «N registros no se pudieron enviar». En el código es un `Unsent` con `errors`; la pantalla es `/sin-enviar` (`UnsentList`) y las operaciones son `correctUnsent` y `discardUnsent` (ADR 0094).
_Avoid_: fallido, con error, en cola

**Por enviar**:
La lista de lo **Sin enviar** que espera, en el orden en que se hizo, numerada, con Corregir y Borrar en cada fila. Corregir conserva el identificador de envío y cambia lo que se enviará y las cifras; Borrar lo quita del dispositivo y de las cifras, y no se envía. Mientras se envía, la lista dice «Enviando en orden» y cada fila, Enviado, Enviando… o En espera, y lo que va en ese envío no se corrige ni se borra hasta que termine. Lo ya enviado no se toca aquí: editar y anular piden conexión. En el código es `UnsentList` (sección «Por enviar»), `Sending.batch` y `SENDING_NOW` (ADR 0097).
_Avoid_: cola, pendientes

**Parte (de la conciliación)**:
Cada cambio de la conciliación abierta hecho sin conexión: abrirla, el título, los presentes, el efectivo contado, la plata real de una cuenta o el **Reparto** entero. Es un **Sin enviar** que se lee en la Conciliación con la marca «Sin enviar». En el dispositivo, la última de cada parte reemplaza a la anterior; en el servidor gana la que llega de última. Abrir sin red cuando el servidor ya tiene una abierta se une a esa. Rechazada, se vuelve a anotar en la Conciliación o se descarta. En el código es `MeetingPart` (`UnsentMeeting`, `kind: 'MEETING'`; `keepLastPart`, `meetingWithUnsent`, `planMeetingPart`; el reparto, `DISTRIBUTION`; la unión, `reconciliation.joined`; ADR 0096).
_Avoid_: campo, sección, fragmento

**Cambio pisado**:
Lo que pasa cuando una **Parte** enviada reemplaza un cambio de esa misma parte hecho desde otro dispositivo después de la hora de la copia. Queda lo que llegó de último; la Conciliación lo avisa («El efectivo contado que envió pisó un cambio hecho desde otro dispositivo a las 10:05 a. m. …»; el reparto, sin valores: «El reparto que envió pisó uno hecho desde otro dispositivo a las 10:05 a. m. …») y la Bitácora guarda el valor anterior. En el código es `Overwritten` (`findOverwritten`, `OverwrittenNotices`; acción `reconciliation.changeOverwritten`; ADR 0096).
_Avoid_: conflicto, choque, sobrescritura

**Hora del dispositivo**:
La hora en que el tesorero registró algo sin conexión, según el dispositivo. La Bitácora la guarda junto a la hora en que llegó al servidor y dice «Registrado sin conexión a las 9:40 a. m., enviado a las 12:15 p. m.». En el código es `deviceAt` (columna `device_at` de `audit_logs`).
_Avoid_: hora local, hora offline

**App instalada**:
La app abierta desde el ícono de la pantalla de inicio, sin la barra del navegador. Se detecta en el dispositivo (`display-mode: standalone`; en iPhone, `navigator.standalone`) y no se guarda en el servidor. Marca el paso de instalar de los Primeros pasos y apaga el aviso de iPhone al registrar sin red. En el código es `useInstalled` (ADR 0095).
_Avoid_: PWA, app nativa

**Copia guardada**:
Lo que el dispositivo guarda para abrir Alfolí sin conexión: los catálogos, los pendientes, los saldos, la conciliación abierta con su reparto, la última acta cerrada y lo que se abrió con red. Cada pantalla dice de qué hora es. Se borra al cerrar sesión, después del **Aviso al cerrar sesión** si hay algo **Sin enviar**.
_Avoid_: caché, copia local, respaldo

**Necesita conexión**:
Lo que dice, debajo de un botón apagado, lo que sin red no se puede hacer. El botón se ve, pero no se usa hasta que vuelve la red. Solo con el flag `offline-mode`.
_Avoid_: no disponible, sin servicio

**Flag**:
Interruptor que deja una función nueva apagada hasta que se enciende. Se declara en un solo registro del código, con su clave en inglés, su descripción en español y su **Alcance**, y se enciende o apaga con un comando, sin panel. Ante la iglesia se llama «función»: «Sistema encendió una función». Está apagado mientras nadie diga lo contrario. En el código es `Flag`.
_Avoid_: feature toggle, interruptor, bandera

**Alcance (del flag)**:
`church` si el flag es de una pantalla o acción de la iglesia, y `public` si es de una página sin sesión, como el registro, que no tiene iglesia y solo tiene valor general.
_Avoid_: tipo, nivel

**Valor general / valor de la iglesia**:
Los dos niveles de un flag. El valor de la iglesia manda sobre el general; sin ninguno, el flag está apagado. Una iglesia creada después de encenderlo en general lo recibe encendido. En el código son `general` y `church`.
_Avoid_: global, por defecto

**Bitácora del sistema**:
La bitácora de lo que no es de ninguna iglesia: un cambio general de un flag, el retiro, la reactivación y el borrado de una iglesia, y el **Enlace para restablecer** entregado a mano. No tiene iglesia, solo la escribe y la lee el dueño de la base, y cada registro dice qué **Operador** lo hizo. Un cambio de un flag en una iglesia queda además en la **Bitácora** de esa iglesia. En el código es `SystemAuditLog`.
_Avoid_: log del sistema, bitácora global

**Operador**:
Quien corre un comando de consola (Eliab, Ops), tal como lo escribe en `--por`. No es un usuario de la app. En el código es `operator`.
_Avoid_: administrador, usuario

**Aviso de privacidad**:
Texto que el tesorero debe aceptar al primer ingreso: la iglesia es la responsable de los datos de sus miembros. Su aceptación queda registrada con fecha y versión del texto. No es un **Aviso** del libro (advertencia de fondos o de diferencias).
_Avoid_: términos y condiciones, política de datos

**Texto legal**:
Cada uno de los tres textos que el tesorero acepta al entrar: los términos de servicio con el contrato de transmisión (`TERMS`), el aviso de privacidad de Alfolí (`ALFOLI_NOTICE`) y el aviso de privacidad de la iglesia (`CHURCH_NOTICE`). Cada uno tiene su versión; si cambia uno solo, solo se pide ese. Los de la iglesia se llenan con sus **Datos de la iglesia**. El pastor los lee con «Entendido» y no acepta nada. Reemplaza al **Aviso de privacidad** provisional cuando el flag `legal-texts` está encendido. En el código es `LegalText` (ADR 0077).
_Avoid_: términos y condiciones (solo para uno de los tres), contrato

**Textos aceptados**:
Lo que el tesorero de una iglesia en revisión abre con «Ver los textos que aceptó»: los tres **Textos legales** con la versión y el día en que los aceptó al registrarse. Solo los ve el tesorero de esa iglesia, detrás del flag `legal-texts`. Si la versión que aceptó ya no está en el repo, se muestra cuál aceptó y no se inventa el texto. En el código es `acceptedTextLines`.

**Declaración de representación**:
Lo que el tesorero declara al marcar la casilla de los términos: que actúa en nombre y con permiso del representante legal o pastor responsable. Queda en la aceptación de `TERMS`, con su fecha. En el código es `representsChurch`.
_Avoid_: poder, firma

**Identificador corto**:
Diez caracteres al azar que la base le da a cada iglesia y van en la dirección pública de su política (`/p/<identificador>`). No salen del id ni del nombre, así que no se adivinan ni cambian si la iglesia se renombra. En el código es `publicId` (ADR 0079).
_Avoid_: slug, código de la iglesia

**Página pública**:
Página que se lee sin sesión, sin menú y sin aviso de privacidad: los términos (`/terminos`), el aviso de Alfolí con su política (`/aviso-de-privacidad`) y la política de cada iglesia (`/p/<identificador>`). Van detrás del flag público `public-legal-pages`; un identificador que no existe y una iglesia que no está activa dan el mismo 404. En el código es `PublicDocument` (ADR 0079).
_Avoid_: sitio web, landing

**Leyenda del sobre**:
El texto que va impreso en el sobre del diezmo para que el miembro autorice, con una casilla, que se use su nombre. Tiene dos versiones: el sobre (6 líneas) y el sello (4 líneas), con los datos de la iglesia y la dirección de su política. La descarga o imprime el tesorero, detrás del flag `envelope-legend`, y queda en la **Bitácora**. En el código es `EnvelopeLegend` (ADR 0079).
_Avoid_: plantilla de autorización, formulario del sobre

**Retiro**:
El paso con que Alfolí saca a una iglesia de la app cuando ella lo pide, con el comando `church:withdraw`. La iglesia pasa a **retirada**, con su fecha, y su libro completo queda en un Excel en una carpeta del servidor que solo lee el dueño del proceso (`ALFOLI_WITHDRAWAL_DIR`), para que Alfolí se lo entregue. Sus usuarios ya no entran ni escriben. Queda en la **Bitácora** de la iglesia y en la **Bitácora del sistema**. En el código es `Withdrawal` (ADR 0082).
_Avoid_: baja, cierre de la iglesia

**Reactivación**:
Devolver a **activa** una iglesia retirada, con `church:reactivate`, mientras no pasen los 30 días. Pasados, la iglesia no se reactiva. En el código es `reactivateChurch`.
_Avoid_: reapertura

**Borrado**:
El paso con que Alfolí borra todos los datos de una iglesia retirada, bitácora incluida, y sus usuarios que no tengan otra iglesia, con `church:purge`. Se niega si la iglesia no está retirada o si no llegó la **Fecha del borrado**. Queda en la **Bitácora del sistema**. En el código es `purgeChurch` (ADR 0082).
_Avoid_: eliminación, depuración

**Fecha del borrado**:
El día del retiro más 30 días, en hora de Bogotá. Desde ese día el **Borrado** puede correr y la **Reactivación** ya no. La ve la iglesia retirada en su pantalla y en el **Aviso al entrar**. En el código es `purgeDate`.

**Aviso al entrar**:
La frase «<iglesia> ya no usa Alfolí. Sus datos se borran el <fecha>.» que ve en el ingreso quien acierta su correo y su clave siendo de una iglesia retirada; se cierra la sesión que abrió. Va detrás del flag `church-withdrawal`; sin él, entra y ve la pantalla de la iglesia retirada. En el código es `WithdrawalNotice`.
_Avoid_: mensaje de bloqueo

**Primeros pasos**:
La guía corta de Inicio para una iglesia recién activada: registrar el saldo inicial, invitar a los pastores, completar el contacto de la iglesia y descargar la leyenda del sobre. Cada paso se marca solo, a partir de los datos. La ve solo el tesorero, detrás del flag `first-steps`, y no vuelve cuando la cierra. En el código es `FirstSteps` (ADR 0081). Con el flag `offline-mode` suma un quinto paso, «Instale Alfolí en el celular», que se marca solo cuando la app corre instalada en ese dispositivo (ADR 0095).
_Avoid_: tutorial, lista de tareas

**Contacto de Alfolí**:
Dirección, ciudad, teléfono y correo de Alfolí como responsable y encargado de los datos. Salen de las variables de entorno `ALFOLI_LEGAL_`, nunca del repo. En el código es `AlfoliContact`.
_Avoid_: datos de Eliab

**Servidor de verificación**:
La app levantada desde un worktree para verla funcionar antes de abrir el PR: en el puerto 3201, con la iglesia de prueba y los flags que el dev pida, contra una base de esta máquina. Se levanta con `pnpm verify up` y se apaga por PID con `pnpm verify down` (ADR 0086). En el código es `verify` (`scripts/verify`).
_Avoid_: entorno de pruebas, staging

**Capturas de antes y después**:
Las capturas de página completa, en laptop (1366 px) y celular (390 px), de una pantalla que el PR cambia: las de antes salen del commit base en un worktree temporal y las de después, de la rama, nunca con dos servidores a la vez. Las saca `pnpm verify compare` y quedan en `antes/` y `despues/`, en una carpeta ignorada por git (ADR 0087). En el código es `compare`.
_Avoid_: screenshots, diff visual

**Consulta de solo lectura**:
Una consulta a la base de esta máquina, con el rol de la app y dentro de una transacción de solo lectura, cuyo resultado se guarda como texto para la evidencia del PR. Se corre con `pnpm verify query`. En el código es `runReadOnlyQuery`.
_Avoid_: dump, volcado

**Evidencia del PR**:
Lo que el cuerpo de un PR debe traer según el tipo de su título: «Cómo se probó» siempre; en `feat`, `fix`, `hotfix`, `refactor` y `perf`, además «Evidencia» (una imagen o `Sin cambio visible: <motivo>`) y «RED → GREEN». Lo revisa el check `evidencia-pr`, que llama a `checkPrEvidence`; Dependabot queda exento (ADR 0088). El mismo check rechaza las líneas de commit de más de 72 caracteres, con `checkCommitLines`. En el código es `PrEvidence` (`scripts/ci`).
_Avoid_: checklist del PR, plantilla de PR
