# Cómo se prueba la app

Vitest tiene tres proyectos:

- **`unit`:** las pruebas `*.test.ts` de `src`, `scripts` y las skills, como las del dominio, sin base de datos. Las `*.int.test.ts` de `scripts` no entran aquí.
- **`component`:** componentes de React en un navegador simulado, sin base de datos ni servidor. `tsconfig` deja el JSX como está para Next, así que las pruebas lo compilan en `vitest.config.ts`.
- **`integration`:** las `*.int.test.ts` de `src` y de `scripts`, contra un PostgreSQL 17 real (`DATABASE_URL` y `DATABASE_URL_APP`). Los archivos corren uno a la vez, porque comparten la base. Los valores de Better Auth son inventados y no sirven en ningún despliegue.

Playwright corre contra el build de producción (`pnpm build` antes). Su preparación vacía la base y registra una iglesia de prueba con el comando de alta.

**Solo se vacía una base de pruebas,** la que termina en `_test`: se comprueba antes de borrar. Se vacía como el dueño de las tablas, porque el RLS no filtra un `TRUNCATE`.

**Los datos de prueba son inventados,** nunca de la iglesia piloto.

## Las pruebas E2E

**Toda la corrida comparte una base,** que se vacía solo al empezar, y las pruebas corren una a una en los dos proyectos (`laptop` y `celular`):

- Lo que una prueba crea en la iglesia compartida debe llevar en su nombre o concepto el proyecto y el intento (`testInfo.retry`), porque el reintento del CI encuentra lo que dejó el primero. Lo mismo vale para el correo de una iglesia propia. `attemptTag` (`e2e/own-church.ts`) une el proyecto y el intento solo con letras, porque el nombre de una persona no admite números ([0024](0024-una-sola-regla-para-el-nombre-de-las-personas.md)).
- Una prueba que cierra una conciliación, o que cambia saldos o catálogos que otras cuentan, registra su propia iglesia con el comando de alta (`registerChurch`). El cierre se lleva todos los pendientes de la iglesia.
- La aceptación del aviso de privacidad no se puede deshacer, así que la prueba de ese aviso registra sus iglesias. La iglesia compartida ya lo tiene aceptado, para que las demás entren a la app.
- Una prueba no cuenta con lo que dejaron otras: en el CI, repartido en partes, puede correr sobre una base sin movimientos.

**Lo que la app no permite hacer desde sus pantallas,** como una reunión de hace semanas, se prepara con el servicio o, dentro de su iglesia, con el rol de la app.

**Un recorrido largo va en una sola prueba,** con más tiempo para toda ella (`test.slow` o `test.setTimeout`): en una máquina cargada no cabe en los 30 s. Cada `expect` conserva sus 5 s. Una invitación se usa una sola vez, así que los pasos que dependen de ella van juntos y cada corrida crea la suya.

**Cuidados con el navegador,** que explican vueltas que parecen sobrar:

- `count` e `isVisible` no esperan: antes de decidir por dónde ir se espera a que el menú esté en pantalla, y solo el celular pasa por Más.
- El clic de «Cerrar sesión» vuelve antes de que la sesión se cierre. Se espera el login antes de navegar, o la petición se corta y el usuario sigue dentro.
- Después de guardar en el Libro se espera la línea antes de registrar la siguiente, porque el libro vuelve a cargar.
- Un libro vacío no tiene el botón Registrar, sino el de su tarjeta, que sigue un momento después del primer guardado ([#195](https://github.com/EliabLM/alfoli-app/issues/195)). Se busca con un solo localizador para los dos.
- Los radios de fondo y cuenta están ocultos a la vista: se hace clic en su etiqueta o se fuerza el clic. En el celular se desplazan antes al centro, para que no queden bajo las pestañas o la barra fija.
- Entre dos íconos del menú oculto, el puntero sale del menú, para que el nombre anterior se cierre.
- Pasar el puntero por un enlace del menú hace que Next lo precargue ([0045](0045-la-pantalla-vuelve-a-pedir-los-datos.md)).
- Al recorrer las secciones se espera el título de la pantalla nueva, para no revisar la que se está dejando. El encabezado de la pantalla de Actas dice «Conciliación».
- El encabezado de la invitación lleva también el nombre de la iglesia: para esperar el de la iglesia se busca exacto.
- Para ver un esqueleto de carga se retiene la respuesta a la navegación y se dejan pasar las precargas: así se ve con cualquier velocidad de la máquina.
- Para probar sin conexión, la acción que guarda llega al servidor y lo que pide la pantalla después no.
- En las pruebas, una pestaña que queda detrás sigue contando como visible: para probar que se vuelve a ella, se lanza `visibilitychange`.
- Para ver una página antes de que React la hidrate, como en un celular lento, se apaga JavaScript ([0058](0058-la-clave-nunca-va-en-la-direccion.md)).
- El límite de un texto se prueba pegando uno de un carácter de más, sin espacios que el servidor pueda juntar: pegar es lo que `maxlength` corta sin avisar ([0059](0059-un-texto-largo-se-rechaza-no-se-corta.md)).

**Lo que se revisa de la maqueta:** ninguna página se desplaza de lado, y el ícono y el texto de un botón o enlace caben dentro de él. Varias pruebas guardan además capturas en claro y en oscuro, para el PR.

## Las pruebas de componentes

Dos cuidados al escribirlas:

- Un `beforeEach` que prepara un mock va con llaves: un hook que devuelve una función la corre como limpieza.
- Una respuesta retenida hay que darla antes de terminar la prueba, porque React deja pendiente toda transición posterior mientras una anterior no acabe.

Aplica a: `vitest.config.ts`, `playwright.config.ts`, `src/test`, `e2e` y las pruebas de `src`.
