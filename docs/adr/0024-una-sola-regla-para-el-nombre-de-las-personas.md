# Una sola regla para el nombre de las personas

El nombre de un usuario y el de un miembro siguen la misma regla en el perfil, la invitación, el alta y Miembros. El servidor y los formularios que la revisan antes de enviar usan la misma función, que primero normaliza el nombre y después dice la primera regla que se rompe:

- **Espacios.** Se recortan los de las puntas y se juntan los repetidos, pero solo los separadores de espacio. Un tabulador, un salto de línea o un espacio de ancho cero se rechaza. `trim` y `\s` los quitarían sin avisar.
- **Letras.** Se aceptan las de cualquier idioma, con sus marcas: muchas escrituras las necesitan después de una letra.
- **Apóstrofo.** El curvo que pone el celular (’) se guarda recto (').
- **Números.** Se rechazan con su propio mensaje.
- **Emojis.** Se rechazan con su propio mensaje. «©» y otros parecidos son símbolos, no emojis, salvo que pidan verse como emoji.

**Los nombres de antes de esta regla se conservan.** A un miembro que no la cumple se le puede cambiar el tipo sin tocar el nombre. La comparación de nombres y las iniciales también funcionan con ellos.

**Las iniciales** son la primera letra de las dos primeras palabras que tengan una: «Ana (tesorera de prueba)» es «AT». En un miembro, la palabra «Familia» del principio no cuenta, porque todas las familias podrían empezar así, salvo que sea todo el nombre. Si no hay ninguna letra, sale «U», de usuario.

**La búsqueda de miembros** encuentra los nombres que tienen todas las palabras escritas, sin mirar mayúsculas ni tildes, y muestra primero los que empiezan por lo que se escribió.

Aplica a: `src/domain/user-name.ts`, `src/domain/members.ts` y las pantallas que piden o muestran un nombre.
