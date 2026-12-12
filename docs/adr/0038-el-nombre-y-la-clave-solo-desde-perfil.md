# El nombre y la clave solo se cambian desde Perfil

Better Auth trae rutas HTTP para cambiar la clave y el nombre. Están cerradas (`disabledPaths`), porque por ahí el cambio no pasaría por la bitácora ni por la regla del nombre. El único camino es `src/server/profile.ts`. `auth.api` sigue ofreciendo las dos operaciones dentro del servidor.

**El nombre** lo escribe la app directamente en el usuario, sin Better Auth, para que el cambio y su registro en la bitácora vayan en la misma transacción. Guardar el mismo nombre se acepta antes de mirar la regla: un nombre anterior a ella puede no cumplirla, y dejarlo igual no cambia nada.

**La clave** la cambia Better Auth, que escribe con su propia conexión y no puede compartir la transacción. Por eso el registro se escribe primero y la clave se cambia antes de confirmar: si el cambio se rechaza, el registro se deshace. Si Better Auth responde que la clave no sirve o es muy larga, la que falló es la actual, porque la nueva ya se revisó antes.

Al cambiarla se cierran las sesiones de los otros equipos y la de este sigue abierta. No se hace con la opción `revokeOtherSessions` del cambio de clave, porque esa también reemplaza la sesión de este equipo: la página que Next vuelve a dibujar leería la cookie vieja y mandaría al usuario al login. Se hace aparte, después del cambio.

Después de cambiar el nombre se revalida todo el diseño de la app, porque el nombre sale en el menú lateral, en Más y en cada lista que dice quién.

Aplica a: `src/server/profile.ts`, `src/server/auth.ts` y `src/app/(app)/perfil`.
