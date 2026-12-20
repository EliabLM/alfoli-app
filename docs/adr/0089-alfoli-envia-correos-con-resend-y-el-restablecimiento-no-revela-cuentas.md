# Alfolí envía correos con Resend, y el restablecimiento no revela cuentas

Hasta ahora la app no mandaba correos ([0030](0030-invitaciones-y-claves.md)): quien olvidaba su clave no tenía salida. Ni siquiera había un comando para restablecerla. El **Restablecimiento de la clave** (issue [#80](https://github.com/EliabLM/alfoli-app/issues/80), grill del 20-dic-2026) trae el primer servicio externo de la app.

## Decisión

- **Resend, plan gratis.** Los correos salen de `Alfolí <no-responder@posagil.com>`, con el dominio verificado en Resend (SPF y DKIM en el DNS de `posagil.com`). La llave vive en Coolify, nunca en el repo. Con unas pocas iglesias, el plan gratis (3.000 correos al mes, 100 al día) sobra.
- **Solo dos correos por ahora:** el **Enlace para restablecer** y el aviso «Su clave de Alfolí cambió». Las invitaciones siguen con el enlace que copia el tesorero. La verificación del correo al registrarse y el cambio de correo quedan para otros issues.
- **El enlace sirve una vez, vence en una hora** y deja de servir cuando se pide otro. Al poner la clave nueva (las mismas reglas de 0030) se cierran todas las sesiones de esa persona.
- **La respuesta no revela cuentas.** La pantalla dice lo mismo exista o no el correo, esté o no la iglesia retirada (a esta no se le envía nada) y aunque se haya pasado el **Límite de intentos** (3 por correo y 10 por IP, cada hora). Esto no cierra del todo el hueco, porque el registro y la invitación sí dicen que un correo ya tiene cuenta ([0080](0080-el-registro-de-una-iglesia-es-un-alta-propia-con-limite.md)). Lo hace para no abrir uno más, para que cualquiera no pueda llenarle el buzón a otra persona y para no gastar la cuota gratis.
- **Flag `password-reset` con alcance `public`.** En el ingreso todavía no hay iglesia, así que no puede encenderse por iglesia ([0075](0075-lo-nuevo-llega-apagado-por-iglesia.md)). Se prueba en producción con un usuario de la iglesia de prueba y luego se deja encendido.
- **Respaldo sin correo:** `user:reset-password --correo <c> --por <quién>` genera el mismo enlace para que el **Operador** lo entregue a mano. No pide ni escribe la clave en la consola y queda en la **Bitácora del sistema**.
- **Bitácora:** el cambio de clave queda en la bitácora de la iglesia del usuario (tema Usuarios y equipo). El pedido del enlace no queda, porque lo puede hacer cualquiera.

## Considered Options

- **Sin correo: el tesorero genera el enlace para sus pastores, como la invitación, y un comando lo genera para el tesorero.** No necesita ningún servicio, pero deja al tesorero dependiendo de Alfolí y no sirve después para verificar correos.
- **Brevo u otro servicio con plan gratis:** sirve igual. Se escogió Resend por su API más simple.
- **Un subdominio solo para correos (`correo.posagil.com`)** cuidaría la reputación de `posagil.com`. Con este volumen no hace falta, y se puede mover después.
- **Decir «ese correo no tiene cuenta»:** ayuda a quien se equivoca al escribirlo, pero abre otra forma de averiguar quién usa Alfolí.
- **Elegida:** correo con Resend, una respuesta siempre igual, el flag `public` y el comando de respaldo.
