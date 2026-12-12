# El aviso de privacidad lleva versión

De cada aceptación se guarda la versión del aviso. Si el texto cambia, hay que cambiar `PRIVACY_NOTICE_VERSION`, para que cada tesorero acepte el texto nuevo.

Solo acepta el tesorero, que es quien registra los datos. Los pastores solo leen. La aceptación se anota en la bitácora en la misma transacción, y aceptar dos veces la misma versión deja un solo registro.

La plantilla de autorización que firman los miembros se descarga desde Miembros, porque la firma quien se agrega ahí. El tesorero la tiene también en Más ([0051](0051-las-secciones-salen-de-una-sola-lista-por-rol.md)).

**Se exige al entrar a la app.** `requireAppAccess` es la entrada de las páginas del grupo `(app)`, que lo heredan de su layout: manda al login a quien no tiene sesión y a `/privacidad` al tesorero que no ha aceptado el aviso vigente. Las páginas que quedan fuera (login, el propio aviso y el enlace de una invitación) están en la lista de `src/app/app-structure.test.ts`. El login y el aviso quedan fuera para que las redirecciones no den vueltas. Una página nueva dentro del grupo hereda el aviso sin que nadie tenga que acordarse. El layout no protege las server actions, así que cada una lo comprueba también, las que escriben y las que solo leen. Hay dos que no: la que acepta el propio aviso y la que acepta una invitación, porque el invitado todavía no tiene usuario.

Aplica a: `src/domain/privacy.ts`, `src/server/current.ts`, `src/server/privacy.ts`, `src/app/(app)/layout.tsx` y toda server action de `src/app`.
