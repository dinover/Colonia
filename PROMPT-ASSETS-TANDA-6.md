# Pedido a Claude Design: tanda 6, el logo

Sexta tanda, fuera del plan original: el título de la pantalla de inicio. Hoy
"COLONIA" es texto con Press Start 2P, la letra pixelart que usa toda la
interfaz, en dorado con borde marrón: es la misma letra de cualquier juego
retro y no tiene nada propio. Ahora que el juego está
publicado, el título es lo primero que ve cualquiera que entra.

**Adjuntar:** `public/assets/manifest.json`, `public/assets/_palette-reference.png`,
como referencia de estilo `building-cabin.png`, `building-turret-lit.png`,
`ui-panel.png` y `ui-iconos.png`, y **una captura de la pantalla de título
actual** (se entra sin `?seed=` en la URL). La captura es lo más importante: el
logo va en ese lugar, sobre ese fondo.

**Al recibirlo:**
- Copiar `titulo.png` (y `icono.png` si vino) a `public/assets/`.
- Sumar `this.load.image('titulo', 'titulo.png');` en `BootScene.preload()`.
  `TitleScene` ya usa el logo si la textura existe (`logo()`): lo pone a la
  escala entera más grande que entre en el 70% del ancho, entre x2 y x5, y
  baja el subtítulo según su alto. Si falta, sigue el título de texto.
- Si vino el ícono: `<link rel="icon" href="assets/icono.png">` en `index.html`.

Copiar desde acá abajo:

---

Pixelart para **Colonia**, sexta tanda del rediseño: **el logo del título**.
Las tandas anteriores (unidades, construcciones, terreno, efectos, interfaz) ya
están en el juego; adjunto algunas como referencia de estilo, la paleta, el
manifest.json y una captura de la pantalla de título actual.

## El juego, para entender qué tiene que transmitir

Colonia es un gestor de aldea en pixelart, visto desde arriba. De día los
aldeanos limpian el monte, aran, siembran y cosechan trigo; de noche algunos
hacen guardia con antorchas y operan torretas de ballesta, porque desde la
oscuridad del borde del mapa vienen enemigos de ojos rojos a voltear la cabaña.
La aldea es de madera, piedra y fuego, en un lugar un poco místico: no es
fantasía épica ni un castillo, es un puñado de gente aguantando la noche.

## Para qué es

El logo reemplaza el título de texto en la pantalla de inicio. Va centrado
arriba, sobre un fondo casi negro (`#120c0e`) con el resplandor cálido de una
fogata detrás y brasas que suben desde abajo; debajo lleva un subtítulo en
texto ("cultivá de día · resistí de noche · aguantá 28 noches") y más abajo el
panel con la dificultad y el botón EMPEZAR. Se ve en la captura.

El juego lo dibuja **a escala entera, entre x3 y x5** según el ancho de la
ventana (cada píxel del PNG ocupa 3x3 a 5x5 píxeles de pantalla), y le da un
vaivén lento de arriba a abajo.

## Qué entregar (nombres exactos)

1. **titulo.png** (obligatorio): la palabra **COLONIA**, y nada más escrito.
   Entre **140 y 200 px de ancho y entre 40 y 64 de alto**. Puede llevar un
   emblema chico integrado a las letras (por ejemplo, el techo de la cabaña
   sobre la O, una espiga de trigo, la llama de una antorcha), siempre que la
   palabra se lea primero y de lejos.
2. **icono.png** (opcional, 32x32): un ícono para la pestaña del navegador,
   sacado del mismo logo (la inicial, o el emblema solo). Tiene que leerse a
   16x16.

## Direcciones a explorar

Antes de cerrar, mostrá **tres direcciones** lado a lado sobre la captura, para
elegir una:

- **A, madera tallada**: letras de tablones con vetas y herrajes de bronce,
  como los paneles de la interfaz, con la luz de la fogata desde abajo.
- **B, piedra y trigo**: letras de piedra labrada, pesadas, con una gavilla de
  trigo o espigas entrelazadas.
- **C, cartel de la aldea**: un cartel de madera colgado de dos cadenas o
  clavado a un poste, con el nombre pintado o grabado, y una antorcha a un lado.

## Formato (no se puede romper)

- Fondo transparente, **sin antialiasing y sin píxeles semitransparentes**: el
  resplandor lo pone el juego, no el PNG.
- Contorno oscuro en un tono del mismo color, nunca negro puro, para que se
  lea sobre el fondo casi negro y sobre las brasas.
- Tiene que verse bien a x3 y a x5: nada de detalles de un píxel que a x3 se
  vuelvan ruido.

## Estilo

- El de las tandas anteriores y su paleta adjunta. Oro (`#f4c860`) y bronce
  como acento, madera oscura (`#2a1408`) y la luz cálida de las antorchas.
- Sobrio y con peso: tiene que sentirse de este juego y de noche, no de un
  juego de granja alegre ni de uno de terror.

## Cómo entregarlo

Una página con las tres direcciones sobre la captura del título; la elegida a
tamaño real, a x3 y a x5, sobre el fondo `#120c0e`; el ícono a 32x32 y a 16x16.
Un botón para descargar cada PNG con su nombre exacto, y el fragmento de
manifest.json para las entradas nuevas.
