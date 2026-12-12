# La clave nunca va en la dirección

Antes de que la página se hidrate, el navegador enviaría el formulario por su cuenta, por `GET` y con la clave en la URL. Por eso los formularios del login y del cambio de clave dicen `method="post"`. El del login además deja apagado el botón, y con él la tecla Enter, hasta que la página está lista. El de la invitación envía con una server action, que ya va por `POST`.

En el login, cuando el correo o la clave no coinciden, los dos campos quedan en rojo, porque puede ser cualquiera de los dos.

Aplica a: `src/app/login`, `src/app/invitacion` y `src/app/(app)/perfil/password-form.tsx`.
