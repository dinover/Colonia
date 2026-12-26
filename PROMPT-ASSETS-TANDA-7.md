# Pedido a Claude Design: tanda 7, bordes entre biomas

> **Hecha.** Está integrada en `render/borders.ts`. La arena del lado de la
> tierra, que no estaba en el pedido, sale por código de la fila de la orilla.

Lo único que faltaba del arte: que los biomas no se corten en escalones rectos.
Hoy cada tile es de un bioma entero, así que el monte, el cerro y el río
terminan en líneas de grilla (ver `captura-bordes-actuales.jpg`).

La idea es pedir pocas piezas y que el juego las combine. Cada pieza es un
**borde transparente** que se dibuja *encima* del tile del bioma de menor
precedencia, del lado donde está el de mayor. El juego las gira (como las de
camino) y las apila en un solo tile, así que con 4 piezas por borde alcanza para
todos los casos: recto, esquina de afuera, rincón, tiles sueltos y franjas de
un tile de ancho.

Precedencia, de abajo hacia arriba: **río < pradera < monte < cerro**.
- El monte se derrama sobre la pradera.
- El cerro se derrama sobre la pradera y sobre el monte.
- Sobre el río, venga de donde venga la tierra, va siempre la **orilla** (arena
  y espuma), no el borde del bioma de al lado.

Son **12 cuadros** en total: 3 bordes x 4 piezas.

**Adjuntar:** `public/assets/manifest.json`, `public/assets/_palette-reference.png`,
`terrain-pradera.png`, `terrain-monte.png`, `terrain-cerro.png`,
`terrain-rio.png` y la captura `captura-bordes-actuales.jpg` (está al lado de
este archivo).

**Al recibirlo** (esto es para el código, no va en el pedido):
- Sumar `terrain-bordes` al manifest y a `BootScene`. `Tileset` hoy lee solo la
  primera fila de cada hoja: esta tiene tres filas.
- Componer en el canvas del tileset un cuadro por combinación de
  base + bordes (girados con `ctx.rotate`), cacheado por clave, y usarlo en
  `groundTileFor`. Son unos cientos de combinaciones en un mapa, no 47 por par.
- Para cada tile: por cada lado con un vecino de mayor precedencia, `borde`
  girado hacia ese lado; dos lados seguidos del mismo bioma, `rincón` en vez de
  dos bordes; un vecino solo en diagonal, `esquina`. Primero los de menor
  precedencia. Alternar `borde-a` y `borde-b` con `variant`.
- Los tiles de río compuestos se animan: `animateWater` repinta slots, así que
  tiene que recomponer también los que tienen agua de base.
- `terrain-transiciones.png` y los cuadros de orilla de `terrain-pradera` y
  `terrain-rio` no se usan nunca: borrarlos del cargado cuando entre esto, sin
  mover los cuadros de agua.

Copiar desde acá abajo:

---

Pixelart para **Colonia**, séptima tanda del rediseño: **los bordes entre
biomas**. Las tandas anteriores ya están en el juego; adjunto los tiles de
terreno actuales, la paleta, el manifest.json y una captura de cómo se ve hoy.

## Qué pasa ahora

El mapa es una grilla de tiles de 16x16 y cada tile es de un bioma entero:
pradera, monte, cerro o río. Donde se tocan, el corte es una línea recta de
grilla, y el río y los bordes del cerro se ven como escalones (está en la
captura). Quiero que los biomas se metan un poco uno en el otro, con borde
irregular, sin cambiar los tiles que ya hay.

## Cómo lo usa el juego

Cada pieza es un **borde con fondo transparente** que se pinta **encima** de un
tile de otro bioma, pegado al lado donde está el bioma que se derrama. Todas
están dibujadas como si ese bioma estuviera **al norte** (o al noroeste), y el
juego las **gira 90, 180 y 270 grados** para los otros lados, y apila varias en
el mismo tile cuando hace falta. Por eso:

- **Nada de luz ni sombra con dirección**: una sombra abajo del borde quedaría
  arriba al girarlo. Un contorno de 1 px más oscuro alrededor del borde sí
  sirve, porque es igual en todas las direcciones.
- **Fondo 100 % transparente** fuera del borde: debajo va otro tile (pasto,
  piso del monte o agua animada) que tiene que verse.
- **Los extremos tienen medida fija** para que piezas vecinas empalmen sin
  salto: donde el borde toca el lado izquierdo o derecho del tile, ocupa
  **exactamente las filas 0 a 3** (4 px). En el medio puede ir de 2 a 6 px
  de profundidad, irregular, pero **nunca pasar de la fila 6**: el juego pone
  bordes en lados opuestos de un mismo tile y el centro tiene que quedar libre.

## Qué entregar

**terrain-bordes.png**, de 64x48: cuatro columnas y tres filas de cuadros de
16x16, sin espacio entre cuadros, origen arriba a la izquierda.

Filas (qué se derrama):

1. **Orilla**: la tierra entrando al río. Va siempre encima del agua, venga del
   bioma que venga, así que no lleva pasto ni roca: arena (`sandLight`,
   `sandDark`) contra el borde y, del lado del agua, una línea irregular de
   espuma de 1 px (`foam`), quizás con algún píxel de `waterLight`. El agua de
   abajo está animada a 2 cuadros por segundo; la orilla es fija.
2. **Monte**: el piso del bosque derramándose sobre la pradera. Los colores de
   `terrain-monte` (`forestFloor`, `forestFloorDk`, `leaf`, `leafDk`), con
   alguna hoja o ramita suelta que se escape del borde. Sin árboles: los árboles
   son otra capa.
3. **Cerro**: el suelo de piedra derramándose sobre la pradera y sobre el
   monte, así que tiene que quedar bien encima de los dos. Los colores de
   `terrain-cerro` (`rockLight`, `rockMid`, `rockDark`), con alguna piedrita
   suelta fuera del borde. Sin rocas grandes, que también son otra capa.

Columnas (qué pieza es), las mismas para las tres filas:

1. **borde-a**: el bioma de arriba está al norte. Una franja a lo largo del lado
   de arriba, de punta a punta, irregular en el medio y de 4 px en las dos
   puntas.
2. **borde-b**: lo mismo con otro dibujo, para que un borde largo no se vea
   repetido. Mismas puntas de 4 px.
3. **esquina**: el bioma de arriba toca **solo en diagonal**, al noroeste. Es
   lo que redondea la punta de afuera de una esquina: un cuarto de círculo
   pegado a la esquina de arriba a la izquierda, que cubre la columna 0 de la
   fila 0 a la 3 y la fila 0 de la columna 0 a la 3, y no mucho más (unos 5x5).
4. **rincón**: el bioma de arriba está al norte y al oeste a la vez. La franja
   de arriba y la de la izquierda juntas, con el ángulo de adentro **relleno y
   curvo**, no en escuadra (puede llegar hasta la fila y la columna 7 en la
   diagonal). Las puntas lejanas también miden 4 px: la columna 15 de la fila 0
   a la 3, y la fila 15 de la columna 0 a la 3.

Esquema de las cuatro piezas (`#` borde, `.` transparente; el dibujo real lleva
el borde irregular en el medio, esto es solo la forma y las medidas fijas):

```
borde-a / borde-b      esquina                rincón
################       ####............       ################
################       ####............       ################
################       ###.............       ################
################       ##..............       ################
.##.###..#.####.       ................       #######.##.###..
..#..#....#..#..       ................       ######...#...#..
.....#..........       ................       #####...........
................       ................       ####............
................       ................       #####...........
................       ................       ######..........
................       ................       ####............
................       ................       #####...........
................       ................       ####............
................       ................       ####............
................       ................       ####............
................       ................       ####............
```

## Cómo comprobarlo antes de mandar

- Poner tres `borde-a` y `borde-b` seguidos encima de pasto: tiene que leerse
  como un solo borde continuo, sin escalón en las uniones.
- Armar un tile de pradera rodeado de monte por los cuatro lados (cuatro bordes
  girados) y uno con el monte solo en diagonal (las cuatro esquinas): el centro
  tiene que seguir siendo pasto y nada tiene que verse cortado.
- Una orilla con el río en diagonal, en escalones de dos tiles como en la
  captura: con rincones y esquinas, la escalera tiene que pasar a verse como una
  curva.

Mismo estilo de siempre: paleta del manifest, sin antialiasing contra el fondo
transparente (bordes duros de píxel), pensado para verse a escala x3.

Entregar en un .zip con el PNG y un `manifest-fragment.json` con la entrada de
`terrain-bordes.png` (frameW, frameH, cols 4, rows 3, los nombres de los 12
cuadros en orden por filas, como `orilla-borde-a`, … `cerro-rincon`, y la nota
de que se gira y de las puntas de 4 px).
