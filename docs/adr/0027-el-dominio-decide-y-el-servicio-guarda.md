# El dominio decide y el servicio guarda

El dominio es un módulo puro, sin base de datos ni framework, y se prueba sin ellos. El lint lo sostiene: en `src/domain` rechaza importar Next, React, Prisma, el código generado, `@/server`, `pg` y Better Auth. El servicio carga los datos, le pregunta al dominio y guarda lo que responde, junto con su entrada en la bitácora.

- **Lo que revisa un formulario antes de enviar también es del dominio,** y solo ahorra un viaje al servidor. El servicio revisa todo otra vez. A veces es la misma función, como en el nombre y la clave. En un ingreso o un gasto el formulario usa una más corta, `formProblems`, que solo mira lo que falta a simple vista.
- **Estos formularios dicen todos sus problemas a la vez,** no uno por intento: ingreso, gasto, traslado entre cuentas, salida, transferencia del conteo, los montos de los saldos iniciales, aceptar una invitación y cambiar la clave. Los demás dicen el primero que encuentran, como el nombre de una persona ([0024](0024-una-sola-regla-para-el-nombre-de-las-personas.md)), crear un fondo, el reparto o la anulación.
- **Los catálogos que recibe el dominio son solo los de la iglesia del usuario.** Un id de otra iglesia no está en ellos, y se trata como uno que no existe.

Lo que llega a una server action viene del navegador: del reparto solo se toman los campos de cada línea, como texto.

La pantalla de corregir un movimiento vuelve solo a sitios conocidos, y no a la dirección que venga en la URL.

Aplica a: `src/domain`, `src/server/treasury`, los formularios de `src/app` y `eslint.config.mjs`.
