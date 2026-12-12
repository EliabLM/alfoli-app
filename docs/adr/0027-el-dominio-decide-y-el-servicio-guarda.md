# El dominio decide y el servicio guarda

El dominio es un módulo puro, sin base de datos ni framework, y se prueba sin ellos. El servicio carga los datos, le pregunta al dominio y guarda lo que responde. El plan del dominio ya trae el antes y el después que van a la bitácora.

- **El formulario y el servicio usan las mismas funciones.** El formulario ahorra un viaje al servidor; el servicio revisa todo otra vez.
- **Un formulario dice todos sus problemas a la vez,** no uno por intento.
- **Los catálogos que recibe el dominio son solo los de la iglesia del usuario.** Un id de otra iglesia no está en ellos, y la respuesta es que no existe.

Aplica a: `src/domain`, `src/server/treasury` y los formularios de `src/app`.
