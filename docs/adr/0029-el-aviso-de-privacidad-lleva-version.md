# El aviso de privacidad lleva versión

De cada aceptación se guarda la versión del aviso. Si el texto cambia, hay que cambiar `PRIVACY_NOTICE_VERSION`, para que cada tesorero acepte el texto nuevo.

Solo acepta el tesorero, que es quien registra los datos. Los pastores solo leen. La aceptación se anota en la bitácora en la misma transacción, y aceptar dos veces la misma versión deja un solo registro.

**Se exige al entrar a la app.** `requireAppAccess` es la entrada de las páginas del grupo `(app)`, que lo heredan de su layout: manda al login a quien no tiene sesión y a `/privacidad` al tesorero que no ha aceptado el aviso vigente. Las páginas que quedan fuera (login, el propio aviso y el enlace de una invitación) están en la lista de `src/app/app-structure.test.ts`. El layout no protege las server actions, así que cada una lo comprueba también, las que escriben y las que solo leen. Hay dos que no: la que acepta el propio aviso y la que acepta una invitación, porque el invitado todavía no tiene usuario.

Aplica a: `src/domain/privacy.ts`, `src/server/current.ts`, `src/server/privacy.ts`, `src/app/(app)/layout.tsx` y toda server action de `src/app`.
