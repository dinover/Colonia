# Pedido a Claude Design: tanda 5, interfaz

Quinta tanda del rediseño, fuera del plan original: el kit de interfaz. El HUD
ya se rehízo en código (`src/ui/kit.ts` y `scenes/UiScene.ts`), con paneles,
botones con estados, barra de acciones y ayuda al pasar el mouse, pero los
paneles y botones se dibujan con `Graphics` y no hay íconos. Esta tanda trae el
arte para que se vean del mismo juego que el mapa.

**Adjuntar:** `public/assets/manifest.json`, `public/assets/_palette-reference.png`,
como referencia de estilo `building-cabin.png`, `building-turret-lit.png` y
`unit-guard.png`, y **capturas del juego** de día y de noche con el HUD nuevo, y
del título. Las capturas son lo más importante: el diseño tiene que encajar en
ese layout.

**Al recibirlo:**
- `ui-panel` y `ui-boton` se cargan en `BootScene` (el botón como spritesheet de
  16x16). `Panel` en `ui/kit.ts` ya usa la textura como nine-slice si existe,
  con borde de 4 px y a escala x2; no hay que tocar el HUD.
- `ui-iconos` se carga como spritesheet de 16x16 y hay que sumar el ícono a las
  celdas de recursos, a los botones de acción y al panel de amenaza (todavía no
  está en el código).

Copiar desde acá abajo:

---

Pixelart para **Colonia**, quinta tanda del rediseño: **el kit de interfaz**.
Las tandas anteriores (unidades, construcciones, terreno, efectos) ya están en
el juego; adjunto algunas como referencia de estilo, la paleta, el manifest.json
y capturas del HUD actual. La interfaz tiene que verse del mismo mundo: una
aldea de madera, piedra y fuego en un lugar algo místico, no una app.

## Para qué es

El HUD tiene cuatro paneles (recursos arriba a la izquierda, la vida de la
cabaña y el reloj del día arriba al centro, la oleada que viene arriba a la
derecha, y una barra de acciones abajo al centro), un cartel de ayuda que
aparece al pasar el mouse, y botones en todas partes: los de la barra, el de
sonido, los de dificultad del título y los del cartel final. Hoy son
rectángulos de madera oscura dibujados por código; se ven en las capturas.

El juego dibuja la interfaz **a escala x2**: cada píxel de estas texturas ocupa
2x2 píxeles de pantalla, para que coincida con el tamaño de píxel del mapa.

## Qué entregar (3 PNG, nombres exactos)

1. **ui-panel.png** (16x16): el marco de todos los paneles, como **nine-slice
   con borde de 4 px**: las cuatro esquinas de 4x4 quedan tal cual, los bordes
   se estiran a lo largo y el centro de 8x8 se estira en las dos direcciones.
   Por eso **el centro tiene que ser liso** o con una textura tan suave que
   estirada no se note, y los bordes no pueden llevar dibujos que se deformen
   al estirarse (vetas a lo largo sí, nudos no). Madera muy oscura, casi negra
   en el centro (va encima del mapa y debajo de texto claro: el centro tiene
   que dejar leer texto color pergamino), con un herraje de bronce en cada
   esquina y un bisel apenas más claro arriba. Opaco o con el centro levemente
   translúcido, pero el marco opaco.
2. **ui-boton.png** (64x16, 4 cuadros de 16x16): el botón, mismo esquema de
   nine-slice con borde de 4 px y centro liso, porque se estira a anchos de 50
   a 120 píxeles de textura y encima va el texto. En orden:
   - **normal**: madera algo más clara que el panel, con relieve (bisel claro
     arriba, oscuro abajo);
   - **encima**: el mismo, más claro y cálido, como si le diera la luz;
   - **activo**: un modo prendido (por ejemplo "poniendo torreta"), con el
     borde en oro y el centro algo más cálido; tiene que distinguirse de
     "encima" de un vistazo;
   - **apagado**: sin plata para comprarlo, desaturado y hundido, que se lea
     que no se puede.
3. **ui-iconos.png** (192x16, 12 cuadros de 16x16): íconos que van al lado de
   los números y en los botones, a x2. Un solo objeto por cuadro, centrado,
   con contorno oscuro para leerse sobre el panel. En este orden:
   1. **oro** (una moneda o una pila de monedas)
   2. **aldeanos** (una cabeza con capucha como la de los aldeanos)
   3. **comida** (una gavilla de trigo)
   4. **día** (sol)
   5. **noche** (luna)
   6. **cabaña** (la cabaña de frente, simplificada)
   7. **oleada** (dos espadas cruzadas, o el ojo rojo de los enemigos)
   8. **guardia** (un escudo)
   9. **torreta** (la torreta de ballesta)
   10. **borrar área** (una pala o un hacha)
   11. **sonido** (un cuerno o una campana)
   12. **sin sonido** (el mismo, tachado o apagado)

## Formato (no se puede romper)

- Fondo transparente, sin antialiasing, tamaños y cantidad de cuadros exactos,
  sin padding entre cuadros.
- El nine-slice tiene que funcionar de verdad: probá estirar el panel a 160x40
  y a 40x160, y cada estado del botón a 80x20, y que no aparezcan costuras,
  píxeles sueltos ni dibujos deformados.

## Estilo

- El de las tandas anteriores: contornos en un tono oscuro del mismo color,
  nunca negro puro; la paleta adjunta, con pocos colores más si respetan su
  saturación y temperatura.
- Sobrio: la interfaz no puede competir con el mapa. El oro y el bronce son el
  único acento, y se usan poco.

## Cómo entregarlo

Una página con cada PNG a tamaño real y ampliado x6; una prueba de los
nine-slice estirados a los tamaños de arriba; y una maqueta del HUD a escala
real (texturas a x2) sobre una captura del juego, con un panel de recursos con
íconos, la barra de acciones con un botón en cada estado, y un cartel de ayuda.
Un botón para descargar cada PNG con su nombre exacto, y el fragmento de
manifest.json para las tres entradas.
