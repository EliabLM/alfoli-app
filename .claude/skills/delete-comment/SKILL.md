---
name: delete-comment
description: Limpieza de los comentarios del código de una carpeta o de todo el repo. Úsala cuando pidan borrar o limpiar comentarios, o bajar la base de eslint-suppressions.json.
---

# Limpiar los comentarios de una zona

Cada comentario se **clasifica**, lo que vale se pasa a un ADR o a un issue, y al final se borra. El código queda **idéntico**: si un comentario no se puede borrar sin cambiar código, se queda en la base con su issue.

La zona son las carpetas o archivos que reciba la skill. Sin argumento, es todo el repo. Pon entre comillas las rutas con paréntesis o corchetes: `'src/app/(app)/libro'`.

Los scripts están en `scripts/`, junto a este archivo, y se corren desde la raíz del repo con `pnpm exec tsx`. Ya dejan fuera el código generado, lo que no es TypeScript ni JavaScript (las migraciones, entre otros) y las directivas de herramientas.

## Pasos

### 1. Inventario

```sh
pnpm exec tsx .claude/skills/delete-comment/scripts/inventory.ts <zona>
```

Da una línea por comentario, con su lugar (`archivo:línea:columna`), y al final cuántos son y cuántas líneas se irían. Guarda esa última línea.

### 2. Clasificar

Lee completo `docs/adr/README.md` y `GLOSSARY.md`, y cada archivo de la zona con sus comentarios. Clasifica mirando el código que el comentario describe, con las reglas de [Categorías](#categorías).

Escribe la clasificación en un archivo temporal, fuera del repo. Una línea por comentario, con las columnas separadas por tabulador:

```
<archivo:línea:columna>	<categoría>	<destinos>	<se queda hasta>
```

- **Destinos:** un Decision Record lleva su ADR o `GLOSSARY.md`; una Excuse, su issue (`#12`). Si son varios, van separados por comas. Tautology y Stale no llevan.
- **Se queda hasta:** solo para el comentario que no se puede borrar sin cambiar código. Lleva el issue que lo resuelve.

Está listo cuando cada comentario del inventario tiene su línea, con los destinos por llenar si aún no existen.

### 3. Escribir los destinos

- **Decisiones:** agrupa por decisión todos los Decision Record de la zona y sigue [ADR](#adr).
- **Excusas:** agrupa por causa y sigue [Issues](#issues).

Está listo cuando todo Decision Record y toda Excuse tienen un destino que ya existe, al leer el destino no hace falta el comentario, y cada razón escrita en un ADR consta en su fuente.

### 4. Borrar

```sh
pnpm exec tsx .claude/skills/delete-comment/scripts/delete.ts <clasificación> <zona>
pnpm lint:prune
```

Usa la misma zona del inventario. El script borra todo o nada. Si dice que borrar un comentario cambia el código, ese comentario se queda: abre su issue, escríbelo en la cuarta columna y vuelve a correrlo.

Corre `pnpm lint`. Si otra regla falla porque faltó un comentario, por ejemplo en un bloque que quedó vacío, devuelve ese comentario a mano, anota su issue en la cuarta columna y corre otra vez `pnpm lint:prune`.

Está listo cuando `pnpm lint` pasa y el inventario de la zona solo muestra los comentarios que se quedan.

### 5. Comprobar

```sh
pnpm exec tsx .claude/skills/delete-comment/scripts/check.ts
```

Compara con `origin/main` todo lo que cambió: el código sin comentarios y las directivas deben ser idénticos, y fuera del código solo pueden cambiar los `.md` y la base. Con `--base <commit>` compara con otro commit, y con una zona solo mira esa zona.

Si falla, el código vuelve a como estaba. Después corre las pruebas que cubren los archivos tocados y lee el diff buscando un renglón que haya quedado raro.

### 6. Resumen para el PR

```sh
pnpm exec tsx .claude/skills/delete-comment/scripts/summary.ts <clasificación>
```

Da la tabla por categoría, las líneas borradas, los issues y los ADR creados o ampliados. Pégalo completo en el PR, junto con la última línea del inventario y el resultado de la comprobación.

## Categorías

Pregunta en este orden y quédate con la primera que responda que sí. Los ejemplos son comentarios reales de este repo.

1. **Stale:** ¿habla de algo que ya no es así? Compruébalo en el código: busca lo que nombra y quién lo usa.
   - `The Design's two-option switch (Ingreso | Gasto, Efectivo | Transferencia)`, en `segmented.tsx`: el medio fijo Efectivo o Transferencia ya no existe, ahora son cuentas.
   - `"Registrar movimiento" of the Design`, en `sheet.tsx`: ese panel lo usan también Equipo, Miembros y los filtros del Libro.
2. **Excuse:** ¿justifica algo a medias, repetido o pendiente?
   - `` `onDone` is a fresh function each render; only a new `done` counts. ``, encima de un `eslint-disable-next-line react-hooks/exhaustive-deps`: el mismo efecto con la regla apagada se repite en muchos formularios. Se borra el comentario, se abre el issue y la directiva se queda.
3. **Decision Record:** ¿explica un porqué que no se ve en el código, o evita que alguien "arregle" algo que está así a propósito?
   - `A cookie and not localStorage: the server reads it and draws the menu as it was left, with no jump on load`, en `sidebar-state.ts`.
   - `A new function on each draw, so it runs after each one`, en `select.tsx`: parece un descuido, pero sin eso la lista pierde lo elegido.
4. **Tautology:** todo lo demás. Repite el nombre, los tipos, las clases o lo que hace la prueba.
   - `The message of a rejected form (what happened and what to do), or nothing`, encima de `FormError`.
   - `jsdom has no matchMedia: the device's mode is the one each test sets`, encima de `deviceIn` en una prueba.

Casos dudosos:

- **Entre Tautology y Decision Record:** es Decision Record. Perder una decisión cuesta más que una línea de más en un ADR.
- **Mezcla:** pon la categoría de más peso (Excuse, Decision Record, Stale, Tautology) y todos sus destinos. Lo que sobra se va con el comentario.
- **La definición de un término:** va en `GLOSSARY.md`, y cuenta como Decision Record.
- **Un número de issue o de spec:** júzgalo por lo que dice el resto. La referencia sola ya está en el historial de git.
- **Una decisión que ya está en un ADR o en el glosario:** es Decision Record, con ese documento como destino, sin escribirla otra vez.
- **Una directiva con su motivo:** no sale en el inventario y se queda. Si esconde una mala implementación, abre el issue.

## ADR

- Busca primero en el índice `docs/adr/README.md` y con `grep` en `docs/adr/`. Si un ADR ya trata esa decisión, amplíalo.
- Uno por decisión, aunque salga de varios comentarios. Sigue la numeración y el formato de los que hay: título, la decisión con su porqué, y `Considered Options` si hubo alternativas.
- El porqué sale del comentario, o del spec, el issue o el commit que lo trajo (`git log -S "<texto>"`). Si en ninguno está la razón, escribe solo qué se decidió. Las alternativas, igual: solo las que consten.
- Termina con una línea `Aplica a:` con las rutas del código.
- Anótalo en el índice, en cada zona donde aplica.
- En el código no queda ninguna referencia al ADR.

## Issues

- Uno por causa. Busca antes, también entre los cerrados: `gh issue list --state all --search "<palabras de la causa>"`. Si ya hay uno abierto, usa ese; si la causa volvió tras cerrarse, abre otro que lo nombre.
- Sigue "Convenciones del equipo" de `docs/agents/issue-tracker.md`, sin **Parent**: la sección **What to build** dice que salió de la limpieza del spec #246. No es hijo suyo.
- Lleva `backlog` y `prioridad:baja`. Si el usuario ya sufre el fallo, `prioridad:media` sin `backlog`.
- El repo es público: describe la causa sin secretos ni datos de la iglesia piloto.
