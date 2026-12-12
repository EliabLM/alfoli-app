# Controles nativos y cómodos en el celular

Las listas y las casillas son las del navegador (`<select>` e `<input type="checkbox">`) con el estilo de la app, no copias hechas con otros elementos. En el celular, la lista nativa abre el selector del teléfono, que es el más cómodo. Los formularios, las etiquetas y el teclado funcionan sin código propio.

Las medidas también salen del celular:

- **44 px de alto** para los botones y los campos, para poder tocarlos con el dedo. Solo bajan de ahí los que se usan en computador: el tamaño `sm` del botón mide 44 px en el celular y 36 px desde `sm`, y los filtros en forma de píldora (36 px) salen solo en el computador.
- **16 px de texto** en los campos. Con menos, iOS acerca la página al tocar el campo.

Aplica a: `src/components/ui` y `src/app/globals.css`.
