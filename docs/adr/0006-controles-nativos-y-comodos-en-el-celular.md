# Controles nativos y cómodos en el celular

Las listas y las casillas son las del navegador (`<select>` e `<input type="checkbox">`) con el estilo de la app, no copias hechas con otros elementos. En el celular, la lista nativa es la más cómoda. La casilla nativa funciona con los formularios y las etiquetas sin código propio.

Las medidas también salen del celular:

- **44 px de alto** para los botones y los campos, para poder tocarlos con el dedo. En el botón y los filtros compartidos, solo bajan de ahí los que se usan en computador: el tamaño `sm` del botón mide 44 px en el celular y 36 px desde `sm`, y los filtros en forma de píldora (36 px) salen solo en el computador. Algunos controles hechos a mano son más pequeños también en el celular, como el «Cerrar» de un aviso flotante.
- **16 px de texto** en los campos. Con menos, iOS acerca la página al tocar el campo.

Aplica a: `src/components/ui` y `src/app/globals.css`.
