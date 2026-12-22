# Diseño

Las superficies, la letra, los botones, los campos y las tablas son los de la familia: `client/src/hoard-theme.css`, que se copia y no se edita aquí. `client/src/comun.css` lleva las piezas de composición (barra, lateral, página, avisos, menús) y `client/src/links.css` lo propio.

## Composición

- **Biblioteca**: un tablero. Cada página es una hoja tan larga como su texto, apoyada en una balda, con su nombre debajo; la otra vista es una lista por días.
- **Lector**: el artículo en una hoja con Literata y, en el margen, sus notas y cada subrayado a la altura de las palabras que marca. Los paneles (buscar, preguntar, pasajes, relacionado, copia guardada) se abren a la derecha, de uno en uno.
- **Vigía**: primero lo que ha cambiado, con las palabras que se van y las que llegan; después las novedades; al lado, lo que se sigue.
- **Colecciones**: lista y ficha. El resto son páginas de una columna.

## Reglas

- Un solo botón ámbar por pantalla: lo principal. El ámbar también señala lo elegido.
- Lo que se usa de vez en cuando va en el menú «…»; lo que se usa siempre, a la vista. En pantallas táctiles nada depende de pasar por encima.
- Los textos nombran las cosas. No explican la pantalla ni la adornan.
- Cada persona, página o cosa lleva `data-hoard-thing`: la barra espaciadora, Ctrl K y arrastrar funcionan sobre ella.
- Lo que se puede deshacer se hace y ofrece **Deshacer**; solo pregunta antes lo que no tiene vuelta.
- Todo texto pasa por `L("español", "inglés")`.
- Se comprueba en oscuro y claro, a 1440 × 900 y a 390 × 844.
