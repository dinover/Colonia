# Pedido a Claude Design: tanda 4, antorcha, virote y efectos

Cuarta tanda de la fase 4 de `PLAN-EPICO.md` (el punto 3 del plan, que quedó
para después del terreno). Son las piezas chicas que hoy dibuja el código o que
siguen siendo de la v1, y que se ven en cada noche de combate.

**Adjuntar:** `public/assets/manifest.json`, `public/assets/_palette-reference.png`,
`fx-impact.png`, `ui-healthbar.png`, `overlay-highlight-valid.png`,
`overlay-highlight-invalid.png` y, como referencia de estilo, los nuevos
`unit-guard.png`, `unit-enemy.png` y `building-turret-lit.png`. Si se puede,
también una captura del juego de noche con una torreta disparando.

**Lo que queda en código a propósito:** los halos de luz (`luz-antorcha`,
`luz-mascara`) son degradados suaves y no pixel art; los ojos del enemigo, las
chispas y el humo son de 1 a 6 píxeles y se tiñen por código. No se piden.

**Al recibirlo** (`render/fx.ts` y `BootScene`):
- `fx-impact`, `ui-healthbar` y los dos `overlay-highlight` van a `public/assets/`
  con el mismo nombre y no hay que tocar código.
- `antorcha.png` y `virote.png` son nuevos: hay que cargarlos en `BootScene`
  (la antorcha como spritesheet de 16x16). `Effects.buildTextures` no dibuja una
  textura si ya existe una con esa clave, así que con cargarlos alcanza para que
  reemplacen a las de código.
- La antorcha además necesita una animación en bucle y que `Villager.torch`
  pase de `Image` a `Sprite` para poder reproducirla.

Copiar desde acá abajo:

---

Pixelart para **Colonia**, cuarta tanda del rediseño: **la antorcha, el virote y
los efectos de combate**. Las tandas anteriores (unidades, construcciones y
terreno) ya están en el juego; adjunto el guardia, el enemigo y la torreta
encendida como referencia, y estas piezas tienen que verse del mismo juego.
Adjunto también el manifest.json, la paleta y las versiones actuales de las que
se reemplazan.

## Para qué es cada cosa

De noche casi todo queda bajo un velo azul muy oscuro al 80%. Los guardias
salen con antorcha y abren un charco de luz cálida a su alrededor; las torretas
operadas disparan virotes de ballesta a los enemigos que vienen a voltear la
cabaña. Estas piezas son lo que más se mira en esos momentos.

## Qué entregar (6 PNG, nombres exactos)

1. **antorcha.png** (64x16, 4 cuadros de 16x16): la antorcha que lleva el
   guardia, **con la llama animada** (un parpadeo en bucle de 4 cuadros). El
   juego la superpone **centrada exactamente sobre el sprite del guardia**, en
   el mismo cuadro de 16x16, sea cual sea la dirección en que mira. Por eso va
   en la mano derecha del lado derecho del cuadro: el palo entre las columnas 11
   y 12, de la fila 7 a la 13, y la llama arriba, entre las columnas 10 y 14 y
   las filas 2 y 7. El resto del cuadro, transparente. La llama es la fuente de
   luz más brillante de la noche: núcleo casi blanco, amarillo y naranja hacia
   afuera, algún píxel rojo en la punta.
2. **virote.png** (hasta 12x5): virote de ballesta **apuntando a la derecha**,
   con la punta en el borde derecho y centrado en vertical. El juego lo rota
   hacia el blanco, así que no lleva sombra ni luz direccional: punta de metal
   clara, asta de madera y plumas. Tiene que leerse en vuelo de noche, a zoom
   x3, contra el velo oscuro.
3. **fx-impact.png** (48x16, 3 cuadros de 16x16): el golpe cuando un virote o
   una espada le pega a alguien. Se reproduce una vez, unos 120 ms por cuadro:
   destello, astillas o chispas que se abren, y se disipa. Centrado en el
   cuadro, fondo transparente.
4. **ui-healthbar.png** (48x6, 3 cuadros de 16x6): barra de vida chica que
   aparece sobre una unidad herida. No se acorta: el juego cambia de cuadro
   según la vida (llena por encima de 2/3, media, baja por debajo de 1/3), así
   que **cada cuadro es una barra entera** con el largo de vida que le toca y
   el color que le corresponde (verde, amarillo, rojo), con marco oscuro. Tiene
   que leerse sobre pasto de día y sobre el velo oscuro de noche.
5. **overlay-highlight-valid.png** (16x16) y
6. **overlay-highlight-invalid.png** (16x16): el relleno que pinta un área
   mientras el jugador la dibuja (válida en verde, inválida en rojo) y, la
   válida, el relleno permanente del interior de las áreas de cultivo, con el
   juego bajándole la opacidad al 35%. **Hoy cada tile tiene un marco y el área
   se ve como una grilla de cuadraditos**: tiene que empalmar consigo mismo sin
   marco ni costura, para que un área de 6x6 se vea como una mancha pareja,
   con algo de textura suave. Semitransparentes.

## Formato (no se puede romper)

- Fondo transparente, sin antialiasing, un solo tamaño de píxel igual al de las
  unidades.
- Tamaños y cantidad de cuadros exactos como arriba, sin padding entre cuadros.

## Estilo

- El de las tandas anteriores: contornos en un tono oscuro del mismo color,
  nunca negro puro; mínimo 3 valores por material; la paleta adjunta, con pocos
  colores más si respetan su saturación y temperatura.
- La antorcha y el impacto son lo único del juego que **emite** luz: pueden ir
  más saturados y brillantes que todo lo demás.

## Cómo entregarlo

Una página con cada PNG a tamaño real; una vista ampliada x6 con la antorcha y
el impacto animados; y una escena de prueba de noche, con el velo oscuro, en la
que un guardia nuevo camina con la antorcha superpuesta en las cuatro
direcciones, una torreta dispara virotes en varios ángulos a un enemigo, se ve
el impacto y el enemigo tiene la barra de vida encima; y al lado un área de 6x6
con el relleno válido al 35% sobre pasto, de día. Un botón para descargar cada
PNG con su nombre exacto, y el fragmento de manifest.json para las seis
entradas.
