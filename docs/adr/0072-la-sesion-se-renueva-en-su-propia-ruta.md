# La sesión se renueva en su propia ruta

Better Auth renueva la sesión al leerla. En esta app eso no sirve ([issue 341](https://github.com/EliabLM/alfoli-app/issues/341)):

- **Al dibujar una página** renueva la fila de `sessions` pero no puede mandar la cookie. `nextCookies` intenta saltarse ese caso mirando la cabecera `RSC`, y Next 15 la quita de `headers()`. La fila queda con 7 días, la cookie con los del día en que la persona entró, y el navegador la saca a los 7 días aunque entre a diario.
- **En una server action** sí manda la cookie, y escribir una cookie hace que Next devuelva la página entera con la respuesta.

## Decisión

- **Leer la sesión nunca la renueva** (`disableSessionRefresh` en `src/server/auth.ts`). Vale para páginas, server actions, rutas y `GET /api/auth/get-session`.
- **Solo renueva `POST /api/auth/renew-session`** (`src/server/session-renewal.ts`), con la duración y la frecuencia de Better Auth. La llama `SessionRenewal` desde el navegador: al abrir la app o el aviso de privacidad, y después, como mucho una vez por hora, al cambiar de pantalla, volver a la pestaña o recuperar la conexión. Si no obtiene respuesta, lo intenta en el siguiente uso.
- **Manda la cookie en cada respuesta correcta, haya renovado o no,** con el tiempo que le queda a la fila. Así se ponen de acuerdo después de una respuesta perdida.
- **La fila se renueva solo si al escribir sigue viva y le toca.** Una sesión cerrada o vencida después de leerla no revive, y de dos pestañas a la vez renueva una.

## Consecuencias

- No se quita `disableSessionRefresh` ni se renueva desde una página o una server action.
- Una pantalla nueva con sesión fuera de `src/app/(app)/` en la que alguien pueda quedarse días debe montar `SessionRenewal`, como `/privacidad`.
- Al subir de versión Better Auth o Next, `src/server/session-renewal.int.test.ts` y `e2e/session-renewal.spec.ts` dicen si esto se sostiene.

Aplica a: `src/server/auth.ts`, `src/server/session-renewal.ts`, `src/app/(app)/session-renewal.tsx`, `src/app/(app)/layout.tsx` y `src/app/privacidad/page.tsx`.
