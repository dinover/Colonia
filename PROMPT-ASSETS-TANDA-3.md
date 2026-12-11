# Pedido a Claude Design: tanda 3, terreno y props

Tercera tanda de la fase 4 de `PLAN-EPICO.md`. Se adelanta al punto 3 del plan
(antorcha, halo y virote), porque después de las tandas 1 y 2 lo que más
desentona es el suelo: es lo que ocupa toda la pantalla.

**Adjuntar:** `public/assets/manifest.json`, `public/assets/_palette-reference.png`,
los PNG actuales de la lista de abajo y, como referencia de estilo, los nuevos
`building-cabin.png`, `unit-villager.png` y `unit-guard.png`. Si se puede,
también una captura del juego de día con caminos y un área sembrada.

**Al recibirlo:** todos van a `public/assets/` con los mismos nombres y el mismo
layout, sin tocar código. Si el cruce de camino llega cubriendo el tile entero,
en `render/roads.ts` el `default` de `roadPiece` vuelve a usar `FRAME.cross`
(está explicado en el comentario de ese `default`).

**Qué usa hoy el juego de cada hoja** (para revisar lo que llegue): pradera,
monte y cerro usan los cuadros 0 a 2 mezclados al azar; el río usa el 0 y el 1
alternando cada medio segundo; el camino usa los 4 rotados; el trigo usa 0 a 2;
la maleza el 0; el árbol y la piedra el 0 y el 1. Los otros cuadros no se usan
todavía, pero hay que mantenerlos para no romper el layout.

Copiar desde acá abajo:

---

Pixelart para **Colonia**, tercera tanda del rediseño: **el terreno y los objetos
del suelo**. Las tandas anteriores (unidades, cabaña y torreta) ya están en el
juego; adjunto algunas como referencia y el suelo tiene que verse del mismo
juego que ellas. Adjunto también el manifest.json, la paleta y los PNG actuales.

## El problema de los actuales

- El pasto tiene manchitas repetidas con un patrón obvio que se ve clarísimo al
  repetirse el tile.
- El río tiene rayas que van todas en el mismo sentido, así que en un tramo
  vertical parece que corre de costado.
- Las cuatro piezas de camino no son del mismo estilo: la recta cubre el tile
  entero y el codo, el cruce y la punta son de tierra fina con pasto en las
  esquinas.
- La niebla no empalma: se ve la grilla al superponerla.
- Los árboles y piedras están dibujados de perfil.

## Qué entregar (11 PNG, nombres y layout exactos)

Todos son tiras horizontales de cuadros de 16x16, en este orden:

| Archivo | Tamaño | Cuadros |
|---|---|---|
| terrain-pradera.png | 64x16 | pasto var0, var1, var2, pasto con borde de arena |
| terrain-monte.png | 48x16 | suelo de bosque var0, var1, var2 |
| terrain-cerro.png | 48x16 | suelo rocoso var0, var1, var2 |
| terrain-rio.png | 64x16 | agua cuadro 0, agua cuadro 1, orilla de arena cuadro 0, orilla cuadro 1 |
| terrain-camino.png | 64x16 | recta este-oeste, codo este-sur, cruce, punta hacia el norte |
| terrain-arado.png | 16x16 | tierra arada |
| crop-wheat.png | 64x16 | sembrado, creciendo, maduro, rastrojo |
| prop-weed.png | 32x16 | maleza, maleza arrancada |
| prop-tree.png | 48x16 | árbol var0, árbol var1, tocón |
| prop-rock.png | 48x16 | piedra var0, piedra var1, escombro |
| overlay-fog.png | 16x16 | niebla de lo no explorado |

## Reglas de cada hoja (no se pueden romper)

- **Todo empalma con todo.** Las tres variantes de pradera se mezclan al azar
  tile por tile, y lo mismo monte y cerro: cualquier variante tiene que empalmar
  con cualquier otra en los cuatro bordes, sin costura visible. Las variantes
  cambian el detalle (matas, florcitas, piedritas), no el tono de fondo. El
  ruido es irregular, nada de patrones repetidos.
- **Pradera, monte, cerro, río, camino, arado y trigo son opacos** y cubren el
  tile entero. El trigo se dibuja en lugar de la tierra arada, así que cada
  etapa incluye su propia tierra arada debajo, igual a `terrain-arado`.
- **El agua no tiene dirección**: ondas y reflejos que se lean bien en un tramo
  horizontal y en uno vertical. Los cuadros 0 y 1 se alternan cada medio
  segundo y tienen que empalmar entre sí y consigo mismos.
- **El camino se rota en el juego** de a 90° para sacar las cuatro
  orientaciones de cada pieza, así que **no lleva sombreado direccional**: tierra
  apisonada plana, con piedritas y huellas, sin sombra hacia ningún lado. Las
  cuatro piezas comparten el mismo estilo y **todas cubren el tile entero de
  tierra** de borde a borde por el lado que conecta: la recta conecta este y
  oeste, el codo este y sur, el cruce los cuatro lados y la punta solo el norte.
  Donde no conecta, el borde se redondea hacia pasto. Dos rectas pegadas, o una
  recta al lado de un cruce, tienen que formar una banda de tierra continua.
- **Props (maleza, árbol, piedra)**: fondo transparente, entran enteros en su
  tile de 16x16 y se apoyan sobre cualquier suelo de los de arriba, con su
  sombra de contacto hacia abajo a la derecha dentro del cuadro. El árbol se ve
  desde arriba: sobre todo la copa, con un poco de tronco abajo, sin volverse un
  árbol de perfil. Maleza y piedra, vistas desde arriba, con el volumen
  sugerido por la sombra.
- **Niebla**: semitransparente (más o menos 80% de opacidad), oscura y fría,
  con algo de textura de bruma. Se repite en grilla sobre todo lo no explorado,
  así que tiene que empalmar consigo misma sin que se note el tile.

## Estilo

- Vista cenital con leve inclinación, unos 60°, la misma que las tandas
  anteriores. Una sola luz arriba a la izquierda (salvo el camino, ver arriba).
- El suelo va **más apagado y con menos contraste que las unidades y las
  construcciones**, para que lo que importa se despegue del fondo. Es el error
  más común: un pasto muy saturado tapa todo lo demás.
- Mínimo 3 valores por material, dithering en las transiciones, contorno solo en
  los props y en un tono oscuro del mismo color, nunca negro puro.
- Usá la paleta adjunta; podés sumar pocos colores si respetan su saturación y
  temperatura.
- De noche casi todo queda bajo un velo azul muy oscuro al 80% con charcos de
  luz cálida: el pasto y el camino se tienen que distinguir bajo esa luz.

## Cómo entregarlo

Una página con cada PNG a tamaño real; una vista ampliada x6; y una **escena de
prueba de unos 20x14 tiles** con las tres variantes de pradera mezcladas al azar,
un tramo de monte con árboles, un cerro con piedras, un río que haga un codo (un
tramo horizontal y uno vertical, animado), un camino con recta, codo, cruce,
punta y una banda de dos tiles de ancho, un área arada con trigo en las cuatro
etapas, maleza, y un borde de niebla. Sumá la cabaña y un par de unidades
nuevas encima para ver el contraste. La misma escena de noche, con el velo
oscuro y charcos de luz. Un botón para descargar cada PNG con su nombre exacto,
y el fragmento de manifest.json si cambió algo.
