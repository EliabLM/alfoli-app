# Sin conexión se registra y se concilia en el dispositivo; cerrar pide red

El domingo, en el templo, el tesorero cuenta sobres y registra diezmos con mala señal o sin ella. Hoy la app avisa y no guarda. El issue [#426](https://github.com/EliabLM/alfoli-app/issues/426) (grill del 21-dic-2026) la deja trabajar unas horas sin red y enviar lo hecho al volver la red, sin perder ni duplicar nada.

Lo que lo hace posible: en cada iglesia escribe una sola persona, el **Tesorero**; los pastores solo leen. El único choque posible es el tesorero consigo mismo, en dos dispositivos.

## Decisión

- **La misma web, instalable.** Un service worker sirve la app sin red y el dispositivo guarda la **Copia guardada**. No hay app nativa. Funciona también sin instalar; en iPhone se sugiere instalarla, porque Safari borra los datos de un sitio no instalado que no se usa en 7 días.
- **Sin red se puede todo lo que usa un Envío** ([0061](0061-repetir-un-envio-no-registra-dos-veces.md)): ingreso, gasto, traslado entre cuentas y salida de un fondo apartado. También crear un miembro y trabajar la conciliación abierta, o abrirla: título, presentes, efectivo contado, plata real y reparto. Lo hecho queda **Sin enviar**, se puede corregir o borrar en el dispositivo y se envía solo al volver la red, en el orden en que se hizo, con el mismo identificador de envío.
- **Cerrar la conciliación pide red** y que el dispositivo no tenga nada sin enviar. Así el cierre se lleva todo lo registrado y el acta sale del servidor, como siempre ([0036](0036-los-cambios-a-la-vez-se-ordenan-en-la-base.md)). También piden red anular, editar o borrar lo ya enviado, la Copia en Excel y las descargas, el equipo, el perfil, los catálogos (menos crear un miembro) y la Bitácora: sin red, sus botones se ven deshabilitados con «Necesita conexión».
- **Las cifras sin red suman la copia y lo sin enviar,** con las mismas funciones del dominio ([0027](0027-el-dominio-decide-y-el-servicio-guarda.md)), y dicen de qué hora es la copia. Sin eso, el efectivo contado y el reparto no cuadrarían en el templo.
- **Entre dos dispositivos gana el último, por partes.** Las partes de la conciliación abierta son el título, los presentes, el efectivo contado, la plata real de cada cuenta y el reparto entero. La que llega de última al servidor queda; si pisó una que cambió después de la copia, se avisa y queda en la Bitácora. Una conciliación abierta sin red, cuando ya había otra abierta, se une a esa. Un miembro creado sin red, cuyo nombre ya existe ([0025](0025-un-nombre-no-se-repite-por-mayusculas-o-tildes.md)), es ese miembro.
- **Nada se pierde sin que el tesorero lo vea.** Lo que el servidor rechaza (una cuenta desactivada, una conciliación ya cerrada, una iglesia que no está activa, una versión de la app que ya no lo acepta) sigue en Sin enviar con su motivo, para corregirlo o descartarlo. El servidor acepta los envíos de la versión anterior de la app, y la app no se actualiza mientras tenga algo sin enviar.
- **Señal débil es sin red.** Con el flag, un envío que vence su espera ([0070](0070-ningun-guardado-espera-sin-limite.md)) pasa a Sin enviar en vez de avisar «pudo quedar guardado».
- **La Bitácora guarda dos horas:** la del dispositivo al registrar sin red y la del envío. El autor es quien tenía la sesión.
- **Datos personales.** La copia y lo sin enviar se borran al cerrar sesión; si hay algo sin enviar, se avisa antes. Si la sesión vence sin red, lo sin enviar espera a que la misma persona vuelva a entrar. No hay cifrado propio: cuida el bloqueo del dispositivo, y el aviso de privacidad lo dice.
- **Un solo flag de iglesia, `offline-mode`** ([0075](0075-lo-nuevo-llega-apagado-por-iglesia.md)). Apagado, la app es la de siempre.

## Considered Options

- **Solo registrar ingresos sin red:** más simple, pero en la reunión del templo también se cuenta y se reparte.
- **Cerrar también sin red:** el cierre bloquea cuentas, fondos y la conciliación en la base ([0036](0036-los-cambios-a-la-vez-se-ordenan-en-la-base.md)) y crea los movimientos del reparto; hacerlo en el dispositivo duplicaría esas reglas.
- **Elegir versión cuando dos dispositivos chocan:** más seguro, pero agrega una pantalla para un caso en que el mismo tesorero se pisa a sí mismo.
- **Días sin red (A): sesión de 30 días en el dispositivo y aviso de cuán vieja es la copia,** con el cierre todavía con red. Es el paso siguiente si alguna iglesia lo necesita.
- **Días sin red (B): una copia local completa que se sincroniza en ambos sentidos y cierra sin red.** Es reescribir la capa de datos; otro proyecto.
- **Elegida:** registrar y conciliar sin red por horas, cerrar con red, gana el último por partes.

Aplica a: el service worker, la copia guardada y lo sin enviar en el navegador, `src/domain`, `src/server/treasury` y las pantallas de `src/app/(app)`.
