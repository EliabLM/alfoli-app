# Invitaciones y claves

- **El enlace de una invitación vale 7 días.** Enviarla otra vez crea un enlace nuevo, con otros 7, y el viejo deja de servir.
- **El tesorero copia el enlace y lo envía:** en v1 no hay servidor de correo.
- **En v1 cada usuario es de una sola iglesia.** Si el correo invitado ya tiene cuenta en otra, la invitación se rechaza.
- **La clave lleva entre 8 y 128 caracteres.** Son los mismos límites en Better Auth, la invitación, el alta y el cambio de clave.
- **Al cambiar la clave, la nueva puede ser igual a la actual.** Si la actual está bien escrita, solo lo sabe el servidor.

Aplica a: `src/domain/team.ts`, `src/domain/password.ts`, `src/server` y las pantallas de acceso, usuarios y perfil.
