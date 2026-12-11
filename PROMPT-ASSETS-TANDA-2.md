# Pedido a Claude Design: tanda 2, cabaña y torreta

Segunda tanda de la fase 4 de `PLAN-EPICO.md`. La primera (unidades) ya está en
el juego; estas dos construcciones son lo que ahora desentona al lado.

**Adjuntar:** `public/assets/manifest.json`, `public/assets/_palette-reference.png`,
los dos PNG actuales (`building-cabin.png`, `building-turret.png`) y las
unidades nuevas como referencia de estilo (`unit-villager.png`, `unit-guard.png`).
Si se puede, también una captura del juego de noche.

**Al recibirlo:** `building-cabin.png` y `building-turret.png` van a
`public/assets/` con los mismos nombres y no hay que tocar código.
`building-turret-lit.png` es nuevo: hay que cargarlo en `BootScene` y cambiar la
textura en `Turret.update` cuando `lit` cambia. Si Design da otras coordenadas
para la chimenea o las ventanas, se ajustan en `GameScene.placeCabin()`.

Copiar desde acá abajo:

---

Pixelart para **Colonia**, segunda tanda del rediseño: **la cabaña y la
torreta**. La primera tanda fueron las unidades: adjunto el aldeano y el guardia
nuevos, y **estas construcciones tienen que verse del mismo juego que ellos**:
misma vista, misma luz, mismo acabado. Adjunto también el manifest.json, la
paleta y las dos construcciones actuales, que son justamente lo que está mal.

## El problema de las actuales

Están dibujadas **de frente, como una fachada**: a la cabaña se le ve la pared
entera con puerta y ventanas y apenas una tira de techo. La torreta es una torre
vista de costado. El juego es cenital, y al lado de las unidades nuevas se nota
muchísimo.

## Qué entregar (3 PNG, nombres exactos)

1. **building-cabin.png** (48x48, ocupa 3x3 tiles): la cabaña central de la
   colonia, lo que los enemigos vienen a voltear de noche. Rústica, de madera,
   techo de paja o tablas, con chimenea. Es el corazón de la aldea: que se note
   que es la construcción importante.
2. **building-turret.png** (32x32, ocupa 2x2 tiles): torre de defensa de madera
   con tronera, apagada. Adentro se mete un guardia de noche y dispara virotes;
   al guardia no se lo ve, entra a la torre.
3. **building-turret-lit.png** (32x32): la misma torreta **con alguien adentro**:
   un brasero o antorcha encendida arriba y la tronera iluminada desde adentro.
   Tiene que leerse de un vistazo cuál torre está operada y cuál no.

## Formato (no se puede romper)

- Fondo transparente, sin antialiasing, un solo tamaño de píxel, mismo tamaño
  de píxel que las unidades (cada tile son 16x16).
- El dibujo **entra entero en el cuadro**: el juego lo apoya con la esquina
  superior izquierda en el primer tile del footprint, y todo el cuadro es zona
  bloqueada. Nada sobresale del cuadro.
- La sombra de contacto va adentro del cuadro, hacia abajo a la derecha.

## Estilo

- **Vista cenital con leve inclinación**, unos 60°, igual que las unidades: de
  la cabaña se ve **sobre todo el techo** y apenas una franja angosta de la
  pared del frente, achatada, con la puerta y alguna ventana ahí. No se ven las
  paredes laterales ni la de atrás. De la torreta se ve la plataforma de arriba
  (con almenas o baranda) y una franja corta del frente con la tronera.
- Regla práctica: si se pudiera girar 90° y quedar igual de creíble como vista
  lateral, está mal.
- Una sola luz, arriba a la izquierda. Mínimo 3 valores por material más un
  realce, contorno en un tono oscuro del mismo color (nunca negro puro) y
  selectivo, dithering en las transiciones, textura de madera y paja irregular
  (nada de patrones repetidos).
- Usá la paleta adjunta; podés sumar pocos colores si respetan su saturación y
  temperatura.

## Cómo se usan de noche (importante)

De noche casi todo queda bajo un velo azul muy oscuro al 80%, y el juego le abre
charcos de luz cálida encima. Tené en cuenta estos puntos, que son coordenadas
en píxeles dentro del cuadro:

- **Cabaña**: el juego echa humo desde la chimenea en (35, 5) y pone un resplandor
  cálido de ventanas centrado en (24, 29). Si tu diseño pone la chimenea o las
  ventanas en otro lado, **decime las coordenadas exactas** y lo muevo; no
  fuerces el dibujo para que coincida.
- **Torreta**: los virotes salen de (16, 6), así que la tronera o el borde de
  disparo va por ahí arriba. El halo de luz de la torreta operada se centra en
  (16, 16).
- Cuando la cabaña recibe golpes el juego la tiñe y la sacude; no hace falta una
  versión dañada.

## Cómo entregarlo

Una página con cada PNG a tamaño real; una vista ampliada x6; una escena de
prueba con la cabaña, dos torretas (una apagada y una encendida) y un par de
unidades nuevas al lado sobre pasto verde; y la misma escena de noche, con el
velo oscuro y charcos de luz. Un botón para descargar cada PNG con su nombre
exacto, y el fragmento de manifest.json para las tres entradas (incluidas las
coordenadas de chimenea, ventanas y tronera si cambiaron).
