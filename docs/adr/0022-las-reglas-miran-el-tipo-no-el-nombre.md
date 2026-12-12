# Las reglas miran el tipo, no el nombre

El fondo General, el fondo Diezmo de diezmos, el ministerio Administración, los rubros fijos y la cuenta Efectivo se reconocen por su tipo. Así el tesorero los renombra sin romper ninguna regla. La cuenta Efectivo es la única que no se renombra.

Los que el sistema necesita no se desactivan ni se borran. Por ejemplo, todo diezmo y toda ofrenda entran al fondo General, y el diezmo de diezmos se traslada a su fondo.

El tipo de ministerio `PRAISE` (Alabanzas) ya no tiene reglas propias: se comporta como cualquier otro ministerio. Sigue en el código porque las iglesias que se registraron antes tienen un ministerio de ese tipo.

Los fondos retirados (`RETIRED`) están en [0003](0003-un-solo-fondo-general.md).

Aplica a: `src/domain/funds.ts`, `src/domain/catalog.ts`, `src/domain/line-items.ts`, `src/domain/accounts.ts` y `src/server/treasury`.
