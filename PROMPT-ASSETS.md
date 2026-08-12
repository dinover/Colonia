# Prompt para pedir la mejora de los assets

Copiar y pegar lo que sigue. Conviene adjuntar además el `public/assets/manifest.json`
actual y una captura del juego corriendo, para que se vea el problema de perspectiva.

---

Necesito que rehagas el set de pixelart de **Colonia**, un gestor de colonia
top-down. Los assets actuales son placeholders y tienen dos problemas de fondo:
la perspectiva está mal y el acabado es tosco. Abajo está el detalle, primero lo
importante y después el contrato técnico, que no se puede romper.

## 1. La perspectiva: el problema principal

Hoy casi todo está dibujado **de frente, como un alzado**. La cabaña es una
fachada: se le ve la puerta, las ventanas y apenas una tirita de techo arriba.
La torreta es una torre vista de costado. Los personajes son muñecos parados de
frente. Eso choca con el juego, que es una vista cenital: el jugador está
mirando el terreno desde arriba.

Quiero una **vista cenital con una leve inclinación**, tipo cámara a unos 60°
sobre el horizonte (lo que se suele llamar vista de tres cuartos superior, como
en Stardew Valley o Factorio). En concreto:

- De las construcciones se ve **principalmente el techo**, y apenas una franja
  de la pared del frente, achatada por la perspectiva. No se ven las paredes
  laterales ni la de atrás.
- Las puertas y ventanas van en esa franja angosta del frente, no ocupando toda
  la cara del edificio como ahora.
- Los objetos del suelo (piedras, troncos, arbustos) se ven desde arriba, con su
  volumen sugerido por la sombra y el sombreado, no dibujados de perfil.
- Los árboles son la excepción razonable: pueden inclinarse un poco más hacia el
  frente para que se lea la copa, pero sin volverse un árbol de vista lateral.
- Los personajes van con la cabeza y los hombros dominando la silueta, con algo
  de escorzo: se ve bastante del pelo y de los hombros y poco de las piernas.
- **La inclinación tiene que ser la misma en todo el set.** El error más caro
  sería que las construcciones vayan cenitales y los personajes de frente.

Regla práctica: si un objeto se pudiera girar 90° y quedar igual de creíble como
vista lateral, está mal.

## 2. El acabado

Los placeholders parecen hechos en Paint: colores planos, contornos duros, ruido
puesto a mano y sin volumen. Lo que quiero:

- **Una sola fuente de luz para todo el set**, arriba a la izquierda. Todo
  proyecta su sombra hacia abajo a la derecha y se ilumina del lado opuesto.
- **Sombra de contacto** debajo de cada objeto y cada unidad: una elipse oscura
  y semitransparente. Es lo que más va a hacer que las cosas se apoyen en el
  piso en vez de flotar.
- **Al menos tres valores por material** (luz, medio, sombra), y un cuarto de
  realce en los bordes que da la luz. Nada de rellenos planos de un solo color.
- Contornos en un tono oscuro del **mismo color** del objeto, nunca negro puro,
  y de preferencia contorno selectivo: marcado contra el fondo y suave o
  inexistente en los bordes iluminados.
- **Dithering** para las transiciones, no bandas duras.
- **Sin antialiasing**: píxeles duros, un solo tamaño de píxel en todo el set. Si
  algo se dibuja a mayor resolución y se reduce, se nota y queda sucio.
- El ruido del terreno tiene que ser **irregular**: hoy las texturas de pasto
  tienen manchitas repetidas con un patrón obvio que se ve clarísimo al
  repetirse el tile.
- Siluetas legibles a 16 píxeles. Si hay que elegir entre detalle y que se
  entienda qué es, gana que se entienda.

## 3. Problemas concretos, asset por asset

Estos salieron de programar el juego con el set actual:

- **`terrain-camino.png` (el peor).** Las 4 piezas no comparten estilo: la recta
  cubre el tile entero y el codo, el cruce y la punta son de tierra fina con
  pasto en las esquinas. No empalman entre sí. Tuve que usar la recta también
  para los cruces porque mezclarlas se veía roto. Las piezas de un mismo set
  tienen que tener **el mismo ancho de banda y el mismo estilo de borde**.
- **Falta el set de autotiling.** Hoy hay 3 tiles de transición sueltos y el
  camino en una sola rotación. Quiero un set de **47 tiles (blob)** o, como
  mínimo, uno de 16 (máscara de 4 bits) para el camino y para cada par de
  biomas que se toque. Sin eso, los bordes entre pasto, monte y cerro se ven
  como un recorte con tijera.
- **Las unidades no tienen animación de caminata.** Los 2 frames por dirección
  son casi idénticos. Quiero **4 frames por dirección** con un ciclo real
  (contacto, paso, contacto, paso), y que las 4 direcciones se distingan de
  verdad: de espaldas se ve la nuca y nada de cara, de perfil se ve un solo
  brazo y un solo ojo.
- **`overlay-fog.png` no es seamless.** Al repetirlo se ve la grilla. Tiene que
  poder tilear sin costura, y viene bien un set de bordes para que la niebla
  tenga un borde irregular en vez de un escalón cuadrado.
- **`terrain-rio.png` es direccional.** Las rayas del agua van todas para el
  mismo lado, así que un río que dobla se ve mal. Necesito el agua neutra o con
  variantes por dirección, más el set de orillas.
- **`building-cabin.png` y `building-turret.png`** son los que más sufren el
  problema de perspectiva. Rehacerlos con techo dominante.
- **La torreta necesita leerse como "en uso"**: quiero una variante encendida
  (con luz en la tronera) además de la apagada.
- **`ui-healthbar.png`** son 3 frames de severidad (llena, media, baja) y no una
  barra que se acorte. Preferiría un marco más un relleno que se pueda recortar
  por ancho, así la vida se lee por longitud y no solo por color.

## 4. Assets nuevos que hacen falta

Hoy los estoy dibujando por código y se nota:

- **Antorcha** que lleva el guardia de noche (16x16, transparente), y su
  **halo de luz** como degradado radial cálido en su propio archivo.
- **Guardia con espada y escudo** bien legibles: hoy la variante de guardia casi
  no se distingue del aldeano común.
- Variantes de **aldeano herido** en las 4 direcciones (hoy hay un solo frame).
- **Puente** sobre el río, en las dos orientaciones, que empalme con las orillas.

## 5. Contrato técnico (esto no se puede romper)

El juego arma un tileset único en runtime pegando los PNG sueltos, así que:

- **Mantener los nombres de archivo exactamente como están.**
- Tiles de **16x16**, sin padding, sin márgenes, origen arriba a la izquierda,
  todo alineado a la grilla.
- Los spritesheets van en tira horizontal (o con filas, como las unidades:
  2 columnas x 4 filas, una fila por dirección: abajo, arriba, izquierda,
  derecha).
- Respetar qué archivos tienen transparencia y cuáles no. Ojo con
  `crop-wheat.png`, que hoy es **opaco a propósito**: cada frame trae dibujado
  el suelo arado de fondo y el juego cuenta con eso.
- Los footprints de las construcciones no cambian: cabaña 3x3 tiles (48x48 px),
  cuartel 3x2 (48x32), choza 2x2 (32x32), torreta 2x2 (32x32), puente 1x1.
- **Actualizar `manifest.json`** con los frames nuevos, sus nombres y las
  animaciones. Si cambia la cantidad de frames de un sheet está perfecto, pero
  avisalo ahí: hay una tabla en `src/render/tileset.ts` que hay que acompañar.
- La paleta actual son 40 colores agrupados por tema. Se puede ampliar, pero que
  siga siendo una paleta acotada y coherente: mismo criterio de saturación y de
  temperatura entre grupos, para que todo parezca del mismo juego.

## 6. Cómo lo voy a mirar

Los assets se ven a **zoom x3** (cada tile ocupa 48 px en pantalla) sobre un
mapa de 320x320 tiles, con un oscurecido azulado encima durante la noche. Vale
la pena revisar que todo se lea también de noche, con ese filtro aplicado.
