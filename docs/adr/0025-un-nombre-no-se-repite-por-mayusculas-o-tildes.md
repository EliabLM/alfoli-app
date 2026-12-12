# Un nombre no se repite por mayúsculas o tildes

Dos fondos, dos cuentas o dos miembros no pueden tener nombres que solo cambien en mayúsculas o tildes, porque a simple vista cuesta distinguirlos. Sí se puede renombrar uno para corregir su propia tilde. Los ministerios y los rubros solo ignoran las mayúsculas.

En miembros y cuentas la base también lo exige, con un índice único que dobla los nombres igual que el dominio. Esa expresión solo está en la migración. Si cambia una de las dos partes, tiene que cambiar la otra. En los fondos, los ministerios y los rubros, el índice de la base solo ignora las mayúsculas.

Si el servidor rechaza un nombre válido al crear un miembro desde la captura, la pantalla vuelve a cargar los miembros: puede que otro equipo lo haya creado, y entonces lo ofrece.

Aplica a: `src/domain/members.ts`, `src/domain/accounts.ts`, `src/domain/funds.ts`, `src/domain/catalog.ts`, `src/server/treasury`, `prisma/migrations` y `src/app/(app)/libro`.
