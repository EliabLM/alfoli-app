# Cada página declara solo su nombre

La plantilla del título está en el layout raíz (`%s | Alfolí App`), y cada página declara solo su nombre. El login y el Inicio dejan el título por defecto de la app.

`src/app/titles.test.ts` lo comprueba en todas las páginas y `e2e/titles.spec.ts` mira lo que muestra el navegador.

Aplica a: `src/app/layout.tsx` y toda `page.tsx` de `src/app`.
