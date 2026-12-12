# Cómo se prueba la app

Vitest tiene tres proyectos:

- **`unit`:** las pruebas `*.test.ts` de `src`, `scripts` y las skills, como las del dominio, sin base de datos.
- **`component`:** componentes de React en un navegador simulado, sin base de datos ni servidor. `tsconfig` deja el JSX como está para Next, así que las pruebas lo compilan en `vitest.config.ts`.
- **`integration`:** contra un PostgreSQL 17 real (`DATABASE_URL` y `DATABASE_URL_APP`). Los archivos corren uno a la vez, porque comparten la base. Los valores de Better Auth son inventados y no sirven en ningún despliegue.

Playwright corre contra el build de producción (`pnpm build` antes). Su preparación vacía la base y registra una iglesia de prueba con el comando de alta.

**Solo se vacía una base de pruebas,** la que termina en `_test`: se comprueba antes de borrar. Se vacía como el dueño de las tablas, porque el RLS no filtra un `TRUNCATE`.

**Los datos de prueba son inventados,** nunca de la iglesia piloto.

Dos cuidados al escribir pruebas de componentes:

- Un `beforeEach` que prepara un mock va con llaves: un hook que devuelve una función la corre como limpieza.
- Una respuesta retenida hay que darla antes de terminar la prueba, porque React deja pendiente toda transición posterior mientras una anterior no acabe.

Aplica a: `vitest.config.ts`, `playwright.config.ts`, `src/test`, `e2e/global-setup.ts` y las pruebas de `src`.
