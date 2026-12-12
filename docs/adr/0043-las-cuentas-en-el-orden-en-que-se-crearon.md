# Efectivo va primero y las demás cuentas, en el orden en que se crearon

Las cuentas se listan con Efectivo al comienzo y luego por su fecha de creación. Ese orden importa porque el acta busca la primera cuenta digital, que es «Nequi del tesorero», la que nace con la iglesia ([0013](0013-las-cifras-de-un-acta-cerrada-no-cambian.md)).

Por eso una cuenta nueva se crea con una fecha posterior a la de todas las que ya hay, aunque el reloj que fechó las anteriores estuviera adelantado. Está así a propósito: esa fecha puede no ser la hora exacta de creación.

Las cuentas que se crean en las pruebas siguen la misma regla, porque el reloj de Prisma y el de la base pueden diferir.

Aplica a: `src/server/treasury/accounts.ts`, `src/server/treasury/account-catalog.ts` y `src/test/church.ts`.
