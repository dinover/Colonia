# Pedido a Claude Design: tanda 9, lo que la aldea aprende

El arte de `PLAN-SABERES.md`: que cada una de las 18 mejoras se vea en el pueblo,
y las piezas del libro donde se eligen. La decoración que aparece al crecer la
aldea va en la tanda 10, **después** de esta, porque se apoya en estas capas.

**Pegarlo en el mismo proyecto de Design de las tandas anteriores**: el arte ya
está ahí, en `assets/v2/`, y el pedido lo nombra. Lo único para adjuntar es
`captura-aldea.jpg`, al lado de este archivo; si no llega, igual se entiende.

**Al recibirlo** (esto es para el código, no va en el pedido):
- Las capas no son sprites nuevos por unidad: se pegan una sola vez sobre la
  hoja de base en un canvas cuando se descubre la mejora, y se cambia la textura.
- El trigo se arma igual: a `crop-wheat` se le saca todo píxel igual a
  `terrain-arado` y queda la planta sola. Suelo (común o con surcos) + planta
  (común o elegida) da las cuatro combinaciones.
- Los objetos no bloquean ni entran en `world.blocked`: van entre los cultivos y
  las unidades, en un tile libre que salga de la semilla. Si se construye encima,
  se corren.
- La olla es luz nueva: sumarla en `GameScene.updateNight()`.
- El globito de idea se dibuja por código (`render/bubbles.ts`), y el destello
  del descubrimiento también. No se piden.

Copiar desde acá abajo:

---

Pixelart para **Colonia**, novena tanda: **lo que la aldea aprende**. Colonia es
un gestor de aldea visto de arriba: se marcan campos, los aldeanos los trabajan y
de noche hay que aguantar invasiones. Todo lo nuevo tiene que parecer del
mismo juego.

## De dónde partir

El arte que usa el juego hoy está **en este mismo proyecto, en `assets/v2/`**.
Abrí estos archivos antes de dibujar, porque varias piezas se apilan encima al
píxel: `building-cabin.png`, `building-turret.png`, `building-turret-lit.png`,
`unit-guard.png`, `unit-villager.png`, `antorcha.png`, `crop-wheat.png`,
`terrain-arado.png`, `virote.png`, `ui-orden.png`, `ui-panel.png` y
`ui-iconos-grandes.png`.

**Ojo:** en `assets/` a secas hay archivos con los mismos nombres. Son la primera
versión y ya no se usan: siempre los de `v2`. Lo nuevo también va en
`assets/v2/`. Adjunto además una captura de una aldea armada.

## La idea

Los aldeanos van a descubrir mejoras solos, según lo que hacen: una aldea que
vive de guardia aprende a pelear; una que vive del campo, a cosechar. Son 18
mejoras en 9 pares, y de cada par se toma una sola. **Cada mejora tiene que verse
en el pueblo**: el que mira la pantalla sin abrir ningún menú tiene que notar que
esa aldea cambió, y qué cambió.

Algunas cambian algo que ya está (el suelo arado, la espada del guardia, la
torreta) y otras dejan un objeto nuevo cerca de la cabaña. Pueden aparecer
**varias a la vez en cualquier combinación**, y por eso casi todo se pide como
**capas transparentes que se apilan**.

| Mejora | Qué hace | Cómo se ve |
|---|---|---|
| Surcos derechos | aran y siembran más rápido | suelo arado prolijo, azada en la mano |
| Hoz afilada | cosechan más rápido | hoz en la mano, gavillas al borde del campo |
| Semilla elegida | el trigo crece antes | trigo más alto y dorado, bolsa de semillas |
| Buena trilla | más comida por cosecha | una era para trillar |
| Día de feria | más plata por cosecha | un puesto de feria |
| Olla común | la aldea come menos | una olla al fuego |
| Buen filo | los guardias pegan más fuerte | espada mejor, piedra de afilar |
| Virotes de hierro | la torreta pega más fuerte | virote nuevo, aljaba en la torreta, blanco de práctica |
| Escudos | los guardias aguantan más | escudo mejor, escudos colgados en la cabaña |
| Mira larga | la torreta llega más lejos | una mira en la torreta |
| Vendas | los heridos se curan antes | vendas tendidas al sol |
| Hondas | los guardias tiran piedras | correa y bolsa, piedra en vuelo, pila de piedras |
| Buenas hachas | limpian más rápido | hacha y pico en la mano, tocón con hacha clavada |
| Baqueanos | ven más lejos en la niebla | pluma en el sombrero, cartel de sendas |
| Leña vendida | más plata por árboles y piedras | un carro cargado de leña |
| Buen paso | todos caminan más rápido | botas buenas, botas secándose al sol |
| Vigas nuevas | la cabaña aguanta más | vigas a la vista en la cabaña |
| Piedra labrada | las torretas cuestan menos | la torreta con base de piedra |

## Qué entregar: en el mundo (nombres exactos)

1. **terrain-arado-surcos.png** (16x16): el suelo arado, mejor hecho. Los mismos
   surcos horizontales que el actual pero parejos, bien marcados, con la tierra
   removida más oscura y húmeda. Empalma consigo mismo en los cuatro lados, y se
   distingue del común de un vistazo en un campo de 5x4. Opaco.

2. **trigo-elegido.png** (48x16, 3 cuadros): **solo las plantas, sin suelo**,
   fondo transparente. Sembrado, creciendo y maduro, con el mismo ritmo de hileras
   que `crop-wheat.png`. El maduro, más alto, tupido y dorado que el actual, con
   espigas que se lean. Entre las hileras tiene que verse el suelo de abajo.
   Empalma consigo mismo.

3. **herramientas.png** (64x16, 4 cuadros): **azada, hoz, hacha y pico**. Cada
   una parada, con el mango hacia abajo apoyado en (8, 15) y la cabeza arriba,
   mirando a la derecha. El juego las gira desde ese punto para dar el golpe y las
   espeja, así que van sin sombra y sin luz direccional marcada. Unos 11 a 13 px
   de alto, con el metal claro y brillante: son herramientas buenas.

4. **guardia-capas.png** (64x192, 4 columnas y 12 filas de 16x16): capas sobre
   `unit-guard.png`. Tres bloques de 64x64, cada uno con **el mismo orden de
   cuadros que la hoja del guardia** (filas: abajo, arriba, izquierda, derecha;
   columnas: los 4 pasos), y cada cuadro calzado al píxel con el suyo, incluido
   el subibaja de 1 px al caminar:
   - filas 0 a 3, **espada**: tapa entera la espada actual, que está en las
     columnas 0 a 3. Hoja más ancha y larga, con brillo.
   - filas 4 a 7, **escudo**: tapa entero el escudo actual, siguiéndolo en cada
     dirección (de frente a la izquierda, de costado al medio, de espaldas
     asomando). Más grande, con borde de metal claro. Mantener el azul y el
     emblema dorado.
   - filas 8 a 11, **honda**: una correa cruzada al pecho y una bolsita de
     piedras en la cintura. Chico: es un detalle.
   Transparente en todo lo demás. Se pueden usar las tres a la vez, así que no se
   pisan. De la columna 10 a la 14 y de la fila 2 a la 13 el juego dibuja la
   antorcha encima: ahí no poner nada importante.

5. **aldeano-capas.png** (64x128, 4 columnas y 8 filas de 16x16): lo mismo sobre
   `unit-villager.png`, en dos bloques:
   - filas 0 a 3, **botas**: de cuero claro, que contrasten con el pantalón. Si
     en 2 px de alto no se leen, sumar un pañuelo rojo al cuello.
   - filas 4 a 7, **pluma**: una pluma verde clavada en la cinta del sombrero, que
     se vea en las cuatro direcciones.

6. **virote-hierro.png** (12x5): como `virote.png`, con punta de hierro más
   grande y plumas rojas. Apunta a la derecha, con la punta en el borde derecho,
   centrado en vertical, sin sombra: el juego lo gira.

7. **piedra-honda.png** (6x6): la piedra en vuelo. Redonda y clara, que se vea
   sobre el pasto y de noche. Sin sombra: también gira.

8. **torreta-capas.png** (96x32, 3 cuadros de 32x32): capas sobre la torreta.
   La misma capa va sobre la apagada y sobre la encendida:
   - **piedra**: la parte de abajo del frente rehecha en piedra labrada, de la
     fila 21 a la 28. Dejar libre la tronera (columnas 13 a 18, filas 21 a 25),
     que se ilumina.
   - **aljaba**: un cajón con virotes parados sobre la plataforma, a la derecha
     (columnas 19 a 27, filas 5 a 14).
   - **mira**: un tubo de bronce apoyado en la baranda del medio (columnas 12 a
     18, filas 8 a 19), apuntando hacia afuera.
   El brasero (columnas 3 a 11, filas 0 a 13) queda siempre libre.

9. **cabana-capas.png** (96x48, 2 cuadros de 48x48): capas sobre la cabaña:
   - **vigas**: dos tirantes gruesos de madera nueva cruzando el techo de paja
     (filas 14 a 25) y postes reforzados en las dos esquinas del frente (columnas
     3 a 5 y 40 a 42, filas 26 a 37). Madera más clara que la vieja, con herrajes.
   - **escudos**: escudos redondos chicos colgados en la pared del frente, entre
     las ventanas y las puntas y al lado de la puerta (filas 28 a 34). No tapar
     las ventanas (columnas 10 a 14 y 31 a 35) ni la puerta (20 a 27).
   Libres siempre: la chimenea (columnas 32 a 38, filas 3 a 13) y la bandera
   (columnas 12 a 17, filas 1 a 5).

10. **saberes-objetos.png** (128x16, 8 cuadros), objetos sueltos en el suelo:
    1. gavillas: dos o tres atados de trigo parados
    2. bolsa de semillas abierta, con granos asomando
    3. piedra de afilar: una rueda en su caballete
    4. tocón con un hacha clavada
    5. cartel de sendas: un poste con dos flechas de madera, sin letras
    6. botas: dos pares secándose colgados de una vara
    7. pila de piedras redondas para las hondas
    8. blanco de práctica: un redondel de paja con virotes clavados

11. **saberes-grandes.png** (128x32, 4 cuadros de 32x32), objetos de 2x2 tiles:
    1. era: un círculo de tierra apisonada con trigo desparramado y una horquilla
    2. puesto de feria: toldo a rayas, cajones con pan, trigo y verduras
    3. carro cargado de troncos cortados
    4. tendedero con vendas blancas colgadas entre dos postes

12. **olla-comun.png** (64x16, 4 cuadros): una olla negra sobre un fuego chico,
    en bucle a unos 6 cuadros por segundo. La llama parpadea y sube algo de vapor;
    la olla no se mueve. Prende luz de noche: **decime el píxel del centro del
    fuego**.

## Qué entregar: en la interfaz

El libro donde se ven las mejoras es un panel de madera oscura con pergamino. El
juego dibuja la interfaz a escala x2.

13. **saberes-iconos.png** (144x96, 6 columnas y 4 filas de 24x24). Un ícono por
    mejora; los dos primeros de cada fila son un par, los dos del medio otro y los
    dos últimos otro:
    - fila 1, la tierra: surcos derechos, hoz afilada, semilla elegida, buena
      trilla, día de feria, olla común
    - fila 2, la guardia: buen filo, virotes de hierro, escudos, mira larga,
      vendas, hondas
    - fila 3, el monte: buenas hachas, baqueanos, leña vendida, buen paso, vigas
      nuevas, piedra labrada
    - fila 4: emblema de la tierra (espiga), emblema de la guardia (espada y
      escudo), emblema del monte (pino), **por descubrir** (una silueta velada con
      un signo de pregunta) y dos cuadros vacíos
    Los dos de un par se eligen uno contra el otro, así que tienen que tener
    **siluetas bien distintas**.

14. **ui-saber.png** (128x32, 4 cuadros de 32x32): el marco de cada mejora, de la
    familia de `ui-orden.png`, con el centro de 24x24 libre:
    - aprendida: placa cálida, firme, como grabada en bronce
    - en camino: madera clara sin terminar, se puede apretar
    - elegida: la misma con marco de oro, es la que se va a aprender
    - por descubrir: hundida y oscura

15. **ui-pestana.png** (32x16, 2 cuadros de 16x16): la pestaña del libro,
    **nine-slice de borde 4** con centro liso: la de adelante, unida al panel por
    abajo, y la de atrás, más oscura. El texto lo pone el juego.

## Estilo

- **Vista cenital con leve inclinación**, unos 60°, igual que la cabaña y las
  unidades. Nada de costado.
- Una sola luz, arriba a la izquierda, y sombra de contacto oscura abajo a la
  derecha en los objetos que se apoyan en el suelo. **Las capas no traen sombra
  propia sobre el pasto**: la pone la hoja de abajo.
- Contornos en un tono oscuro del mismo color, nunca negro puro. Tres valores por
  material como mínimo. Un solo tamaño de píxel.
- Lo nuevo se nota por ser **más claro, más nuevo o de otro material**, no por ser
  más grande. Es una aldea humilde que se arregla de a poco.
- Colores del juego: maderas `#5e3a1e` `#8a5a34` `#a9773f` `#c99a63`, paja
  `#e8d3a0` `#cbb178`, piedra `#675c52` `#8f8378` `#b8ada0` `#cbbfa8`, tela azul
  `#33507a` `#4a6fa5`, rojo `#8a3129` `#b5453a`, luz de ventana `#f4e07a`,
  verdes `#2f6b35` `#4a8f4a`. Se pueden sumar pocos más si respetan la saturación.
- Fondo transparente donde dice, sin antialiasing ni píxeles semitransparentes,
  sin espacio entre cuadros, tamaños exactos. Nada sobresale de su cuadro.

## Maqueta y comprobación

Armar **con estas piezas** y las actuales, a escala x3 sobre pasto:

1. La aldea de la captura **sin mejoras** y, al lado, la misma con estas nueve:
   surcos derechos, semilla elegida, olla común, buen filo, escudos, vendas,
   buenas hachas, buen paso y piedra labrada.
2. La misma con las otras nueve.
3. El guardia y el aldeano caminando en las cuatro direcciones con todas sus
   capas puestas, y el guardia también con la antorcha.
4. El libro: tres filas (tierra, guardia, monte) de tres escalones, con mejoras
   aprendidas, un par en camino con una elegida, y el resto por descubrir.

Antes de mandar:
- Prender y apagar cada capa: ninguna corta ni tapa a otra, y no asoma nada de la
  espada ni del escudo viejos.
- Repetir el suelo y el trigo en un campo de 5x4: sin costuras.
- Mirar las maquetas 1 y 2 sin leer: ¿se nota que son dos aldeas distintas?
- Pasar los íconos a grises: los dos de cada par se siguen distinguiendo.

Si una mejora se entendería mejor con otro dibujo, entregá igual este y proponé
el otro aparte.

Entregar en un .zip con los 15 PNG y un `manifest-fragment.json` con una entrada
por archivo: frameW, frameH, cols, rows, los nombres de los cuadros en orden, el
borde de los nine-slice y el centro del fuego de la olla.
