# Pedido a Claude Design: tanda 1, unidades

Primera tanda de la fase 4 de `PLAN-EPICO.md`. El pedido completo del rediseño
está en `PROMPT-ASSETS.md`; este es el recorte para ir de a partes y gastar
menos límite.

**Adjuntar:** `public/assets/manifest.json`, `public/assets/_palette-reference.png`
y los cuatro PNG actuales (`unit-villager.png`, `unit-guard.png`,
`unit-enemy.png`, `unit-villager-hurt.png`). Si se puede, también una captura
del juego de noche.

**Al recibirlo:** los cuatro PNG van a `public/assets/` con los mismos nombres.
El juego ya lee hojas de 2 o de 4 cuadros por dirección (ver `unitFrame` en
`src/sim/combat.ts`), así que no hay que tocar código.

Copiar desde acá abajo:

---

Pixelart para **Colonia**, un juego de gestión de colonia top-down (Phaser 3).
Es la primera tanda de un rediseño: **solo las unidades**. Adjunto el
manifest.json actual, la paleta y los sprites actuales para que veas de dónde
partimos. No hace falta tocar nada más del kit.

## Qué entregar (4 PNG, nombres exactos)

1. **unit-villager.png**: aldeano común, campesino con ropa de trabajo y
   sombrero o pañuelo.
2. **unit-guard.png**: el mismo aldeano de guardia, con casco, espada y escudo
   bien legibles. Tiene que distinguirse del aldeano a primera vista, incluso
   de noche. La antorcha **no** va en el sprite: el juego la dibuja aparte, a la
   derecha, a la altura de la mano.
3. **unit-enemy.png**: el invasor que viene de noche a voltear la cabaña.
   Encapuchado, encorvado, amenazante, en tonos fríos y oscuros.
   **Importante:** la cara va en sombra y sin ojos dibujados, porque el juego le
   pone encima dos píxeles rojos brillantes 3 px arriba del centro del cuadro.
   El mismo sprite se usa escalado x1.7 y teñido de rojo para el jefe, así que
   la silueta tiene que aguantar eso.
4. **unit-villager-hurt.png**: aldeano herido (vendado, rengo), en las 4
   direcciones.

## Formato (no se puede romper)

- Cuadros de 16x16 px, sin padding ni márgenes, alineados a la grilla, fondo
  transparente, sin antialiasing, un solo tamaño de píxel.
- `unit-villager`, `unit-guard` y `unit-enemy`: hoja de **64x64**, 4 columnas
  por 4 filas. Cada fila es una dirección, en este orden: abajo, arriba,
  izquierda, derecha. Cada columna es un cuadro de un ciclo de caminata real de
  4 (contacto, paso, contacto, paso). El cuadro 0 de cada fila es también la
  pose quieta.
- `unit-villager-hurt`: tira de **64x16** con 4 cuadros: abajo, arriba,
  izquierda, derecha.
- Las 4 direcciones tienen que distinguirse de verdad: de espaldas se ve la
  nuca y nada de cara; de perfil, un solo ojo y un solo brazo.

## Estilo (lo que fallaba en la versión anterior)

- Vista cenital con leve inclinación, unos 60° (tipo Stardew Valley): cabeza y
  hombros dominan la silueta y se ve poco de las piernas. Nada de muñecos
  parados de frente.
- Una sola luz, arriba a la izquierda.
- Sombra de contacto: elipse oscura semitransparente bajo los pies, dentro del
  cuadro.
- Mínimo 3 valores por material más un realce. Nada de rellenos planos.
- Contorno en un tono oscuro del mismo color, nunca negro puro, y selectivo
  (suave del lado iluminado).
- Usá la paleta adjunta. Podés sumar pocos colores si respetan su saturación y
  temperatura.
- En el juego se ven a zoom x3 sobre pasto verde, y de noche casi todo queda a
  oscuras (un velo azul muy oscuro al 80%) salvo charcos de luz cálida de
  antorchas. Revisá que se lean en las dos situaciones.

## Cómo entregarlo

Una página con cada hoja a tamaño real, una vista previa ampliada x6 con la
caminata animada por dirección, la misma vista sobre fondo de noche con un
charco de luz, y la versión anterior al lado para comparar. Un botón para
descargar cada PNG con su nombre exacto, y el fragmento de manifest.json
actualizado para estas 4 hojas (cambia la cantidad de cuadros: 4 por dirección).
