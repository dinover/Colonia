# Pedido a Claude Design: tanda 10, la aldea crece

Detalles sueltos que van apareciendo alrededor de lo construido cuando sube la
población. No hacen nada: son para que una aldea de treinta no se vea igual que
una de dos. Va **después de la tanda 9**, porque dos de estas piezas se apilan con
las capas de aquella.

**Pegarlo en el mismo proyecto de Design**: el arte ya está ahí, en `assets/v2/`,
con lo de la tanda 9 incluido. Lo único para adjuntar es `captura-aldea.jpg`, al
lado de este archivo; si no llega, igual se entiende.

**Al recibirlo** (esto es para el código, no va en el pedido):
- Módulo aparte, `render/decor.ts`. Los escalones de población van en `config.ts`
  (`DECOR`), y **manda el máximo que tuvo la aldea**: si muere gente, los adornos
  quedan.
- El lugar de cada uno sale de la semilla, en tiles libres pegados a la zona:
  nunca sobre un campo, un camino, el puesto de una torreta ni la puerta de la
  cabaña. No bloquean, y si se construye encima desaparecen. Con eso no hay que
  guardar nada más que el máximo de población.
- Topes por zona, para no llenar el mapa: uno cada varios tiles de camino, pocos
  por campo y por torreta.
- Los tres faroles son luces nuevas en `GameScene.updateNight()`.
- La gallina camina sola por ahí, sin pathfinding: pasos cortos en tiles libres.

Copiar desde acá abajo:

---

Pixelart para **Colonia**, décima tanda: **la aldea crece**. Colonia es un gestor
de aldea visto de arriba. Se empieza con una cabaña y dos aldeanos en el medio del
pasto, y se puede llegar a más de cuarenta. Hoy la aldea grande se ve igual de
pelada que la chica: el mismo pasto alrededor de los mismos campos.

## De dónde partir

El arte actual está **en este mismo proyecto, en `assets/v2/`**. Abrí estos
archivos antes de dibujar: `building-cabin.png`, `building-turret.png`,
`building-turret-lit.png`, `terrain-camino.png`, `terrain-pradera.png`,
`crop-wheat.png` y `unit-villager.png`; y de la tanda anterior,
`cabana-capas.png`, `torreta-capas.png`, `saberes-objetos.png` y
`saberes-grandes.png`.

**Ojo:** en `assets/` a secas hay archivos con los mismos nombres. Son la primera
versión y ya no se usan: siempre los de `v2`. Lo nuevo también va en
`assets/v2/`. Adjunto además una captura de una aldea armada.

## La idea

A medida que llega gente, van apareciendo **detalles sueltos** alrededor de lo que
está construido: la cabaña, los campos, los caminos y las torretas. No son
construcciones ni sirven para nada; cuentan que ahí vive alguien. Los primeros son
humildes (un balde, un canasto) y los últimos, de aldea establecida (un farol, una
colmena).

El juego los pone solo, de a uno, en tiles libres pegados a cada zona. Por eso:

- Cada detalle **entra en un tile de 16x16** y se entiende solo, sin los demás.
- Va apoyado sobre **pasto, piso de bosque, piedra o arena**, así que el fondo es
  transparente y no trae suelo propio.
- Los aldeanos les caminan por encima y por delante: que sean **bajos**, de no más
  de 14 px, y que no parezcan algo que se junta o se aprieta.
- **No pueden confundirse** con lo que sí importa: las piedras y los yuyos que se
  limpian, el trigo maduro, los enemigos, ni los objetos de la tanda 9 (gavillas,
  piedra de afilar, tocón con hacha, cartel de flechas, pila de piedras, blanco de
  práctica, era, puesto, carro, tendedero y olla).

## Qué entregar (nombres exactos)

En las cuatro hojas de detalles **el orden importa**: el primer cuadro aparece con
la aldea chica y el último con la aldea grande.

1. **deco-casa.png** (128x16, 8 cuadros), alrededor de la cabaña:
   1. balde de madera con agua
   2. barril
   3. banco de tablas
   4. dos macetas con flores
   5. mesita con pan y una jarra
   6. gallinero bajito, una caja con paja
   7. farol de pie, **encendido**
   8. gato durmiendo hecho un ovillo
2. **deco-campo.png** (128x16, 8 cuadros), al borde de los cultivos:
   1. canasto vacío
   2. regadera
   3. montón de paja con una horquilla
   4. tramo de cerco bajo, de lado a lado: varios seguidos tienen que empalmar
   5. carretilla con tierra
   6. espantapájaros
   7. mata de girasoles
   8. colmena de paja
3. **deco-camino.png** (128x16, 8 cuadros), al costado de los caminos:
   1. hilera corta de piedritas claras
   2. flores silvestres
   3. mojón de piedra, sin letras
   4. tronco acostado para sentarse
   5. rueda de carro apoyada
   6. poste con una cinta roja
   7. farol de camino, **encendido**
   8. altarcito de piedra con flores
4. **deco-torre.png** (128x16, 8 cuadros), al pie de las torretas:
   1. cajón de madera
   2. barrilito con tapa
   3. bolsas de arena apiladas
   4. dos lanzas apoyadas en un caballete
   5. estacas afiladas
   6. escudo viejo, abollado, tirado en el suelo
   7. tambor de alarma
   8. farolito colgado de un gancho, **encendido**
5. **cabana-adornos.png** (96x48, 2 cuadros de 48x48): capas transparentes que se
   apoyan sobre la cabaña y se apilan con las de `cabana-capas.png`:
   - **flores**: cajones con flores debajo de las dos ventanas (columnas 9 a 15 y
     30 a 36, filas 32 a 34) y una enredadera corta en una punta de la pared
   - **banderines**: una guirnalda de tela de colores colgada del alero, de punta a
     punta (filas 26 a 28)
   No tapar la chimenea (columnas 32 a 38, filas 3 a 13), la bandera (columnas 12 a
   17, filas 1 a 5), las ventanas (columnas 10 a 14 y 31 a 35, filas 29 a 31) ni la
   puerta (columnas 20 a 27).
6. **torreta-adornos.png** (64x32, 2 cuadros de 32x32): lo mismo sobre la torreta:
   - **paño**: un paño azul con emblema dorado colgado de la baranda, a la
     izquierda (columnas 2 a 10, filas 15 a 21)
   - **banderín**: un banderín rojo chico en la baranda, a la derecha (columnas 20
     a 27, filas 14 a 20)
   No tapar el brasero (columnas 3 a 11, filas 0 a 13) ni la tronera (columnas 13 a
   18, filas 21 a 25).
7. **gallina.png** (64x16, 4 cuadros): una gallina **mirando a la derecha**: quieta,
   picoteando, paso 1 y paso 2. El juego la espeja para el otro lado. Chica, de 8 a
   9 px de alto, blanca o colorada con cresta roja. Los pies en la misma línea en
   los cuatro cuadros.

Los tres faroles prenden luz de noche: **decime el píxel del centro de cada
llama**.

## Estilo

- **Vista cenital con leve inclinación**, unos 60°, igual que la cabaña y las
  unidades. Nada de costado.
- Una sola luz, arriba a la izquierda, y sombra de contacto oscura abajo a la
  derecha, adentro del cuadro. Las capas de la cabaña y la torreta, sin sombra
  sobre el pasto.
- Contornos en un tono oscuro del mismo color, nunca negro puro; tres valores por
  material como mínimo; un solo tamaño de píxel.
- **Son fondo**: un poco menos de contraste y saturación que los aldeanos y los
  edificios. Lo que más tiene que resaltar en la pantalla sigue siendo la gente.
- Gastado y hecho a mano: nada nuevo ni brillante, salvo la luz de los faroles.
- Colores del juego: maderas `#5e3a1e` `#8a5a34` `#a9773f` `#c99a63`, paja
  `#e8d3a0` `#cbb178`, piedra `#675c52` `#8f8378` `#b8ada0` `#cbbfa8`, tela azul
  `#33507a` `#4a6fa5`, rojo `#8a3129` `#b5453a`, luz `#f4e07a`, verdes `#2f6b35`
  `#4a8f4a`. Se pueden sumar pocos más si respetan la saturación.
- Fondo transparente, sin antialiasing ni píxeles semitransparentes, sin espacio
  entre cuadros, tamaños exactos.

## Maqueta y comprobación

Armar la aldea de la captura a escala x3, con estas piezas, en cuatro momentos:

1. Recién fundada: sin ningún detalle.
2. Chica: los dos primeros de cada zona.
3. Mediana: los cinco primeros, con las flores de la cabaña y el paño de la
   torreta.
4. Grande: todos, con los banderines y tres gallinas. La misma, también de noche,
   con el velo azul oscuro y la luz de los faroles.

Antes de mandar:
- Pasar de la 1 a la 4: tiene que sentirse que la aldea creció, y en la 4 se
  siguen encontrando rápido los aldeanos, los campos y las torretas.
- Poner cada detalle sobre pradera, bosque, piedra y arena: se lee en los cuatro.
- Poner tres cercos seguidos: empalman.
- Apilar todas las capas de la cabaña y de la torreta, las de esta tanda y las de
  la 9: nada se pisa.

Si algún detalle no se entiende a tamaño real, cambialo por otro de la misma zona y
avisame cuál.

Entregar en un .zip con los 7 PNG y un `manifest-fragment.json` con una entrada por
archivo: frameW, frameH, cols, rows, los nombres de los cuadros en orden y el
centro de la llama de cada farol.
