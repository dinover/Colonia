# Colonia

Gestor de colonia top-down en pixelart. Phaser 3 + TypeScript + Vite.

## Correr

```
npm install
npm run dev
```

Abre en `http://localhost:5178`, en la pantalla de título: ahí se elige la
dificultad y la semilla. Con `?seed=DEMO-0001` en la URL se saltea el título y
se juega directo ese mapa (`&dif=facil|normal|dificil` para la dificultad).

## Controles

- **Botón izquierdo**: arrastrar de una esquina a la otra para crear un área de
  cultivo (mínimo 3x3). La vista previa se pinta verde si el área es válida y
  roja si no
- **Botón derecho**: arrastrar para mover el mapa
- **Rueda**: zoom
- `ESC`: cancelar lo que se está dibujando o volver al modo normal
- Botones abajo a la derecha: poner una torreta, borrar un área, elegir cuántos
  hacen guardia y comprar aldeanos. Los de torreta y borrar son modos: mientras
  están activos el botón izquierdo hace eso en vez de dibujar áreas

## Cómo se juega

Se dibuja un área de cultivo y los aldeanos se ocupan solos: limpian los props
que haya adentro (eso da dinero), aran, siembran y cosechan. Cada cosecha se
reparte entre comida para la aldea y plata de la venta. El borde del área se
pavimenta y el camino los hace caminar más rápido.

Un área se puede dar de baja con el botón *borrar un área* y después un click
encima: se levanta el camino, vuelve el pasto y se libera el terreno.

Cuando no queda trabajo se van a explorar y le sacan niebla al mapa, que es lo
que habilita terreno nuevo donde dibujar. Al cerrar cada día la aldea come; si
la comida llega a cero, empiezan a morirse de a uno.

De noche la mitad de la aldea (redondeando para abajo) hace la guardia: agarran
una antorcha, se ponen la armadura y rondan todo el terreno explorado sin
meterse en la niebla. El resto se guarda en la cabaña hasta que amanezca. Ser
guardia es un turno, no un oficio: de día son aldeanos como cualquier otro y
trabajan el campo. Con el botón se cambia cuántos hacen la guardia.

A partir de la noche 10, y después cada 3 noches, viene una oleada. Los enemigos
aparecen en la oscuridad del borde del mapa (se los ve venir por los ojos), cruzan
el río a nado y van derecho a voltear la cabaña; solo se desvían si se cruzan de
frente con un aldeano. Los guardias salen a interceptarlos. Un aldeano que cae no
muere: queda herido un par de días y recién después vuelve a trabajar. Estar
adentro de la cabaña protege, así que mandar a todos de guardia es tan mala idea
como no mandar a nadie. **Si la cabaña se queda sin vida, se terminó la partida.**

Son 7 oleadas. La última, en la noche 28, es más grande y trae un **jefe**: si
al amanecer la cabaña sigue en pie, **se gana**. Una partida entera dura unos 70
minutos.

Las torretas pegan el triple que un aldeano y de lejos, pero **no disparan
solas**: necesitan un guardia adentro. El que la opera se mete en la torreta —
deja de verse, la torreta se enciende y desde ahí solo dispara: no sale a pelear
cuerpo a cuerpo y los enemigos tampoco pueden alcanzarlo. Los guardias cubren
las torretas antes de salir a rondar, así que cada torreta que se levanta es un
guardia menos patrullando: ahí está el intercambio.

Con el dinero se compran más aldeanos, que trabajan más rápido pero también
comen más.

## Estado actual

Andando:

- Generación procedural de mapa con semilla (320x320 tiles, 4 biomas + río tallado)
- Props removibles sembrados por bioma (maleza / árboles / piedras)
- Render por tilemap con un tileset armado en runtime a partir de los PNG sueltos
- Cámara y zoom, agua animada
- Fog of war persistente, revelado inicial y revelado por los aldeanos al caminar
- Áreas de cultivo por arrastre, con vista previa en vivo, flood fill del
  interior y camino autotileado en el borde; se pueden borrar y el terreno vuelve
  a como estaba
- Aldeanos con pathfinding A*, que se sirven solos de una bolsa de trabajos
  (limpiar / arar / sembrar / cosechar) por cercanía y prioridad
- Trigo con sus etapas y los modificadores de crecimiento por río y cerro
- Economía: dinero por limpiar y por vender la cosecha, comida por cosechar,
  compra de aldeanos
- Ciclo día/noche con consumo diario de comida y muertes por hambre
- Exploración automática cuando no hay trabajo, con límite de distancia
- Turno de guardia nocturno: por defecto la mitad de la aldea, con antorcha que
  ilumina y ronda por todo lo explorado; el resto se resguarda en la cabaña
- 7 oleadas desde la noche 10 y después cada 3, creciendo de tamaño; la última
  con un jefe
- Combate cuerpo a cuerpo con barras de vida, chispazo y destello blanco al
  golpear; los enemigos vadean el río, van a voltear la cabaña y se desvían solo
  si se cruzan a alguien, y al caer se deshacen en humo
- Aldeanos heridos que se retiran a convalecer un par de días
- Torretas: se ubican con el mouse, cuestan plata, ocupan 2x2 y disparan
  virotes solo si un guardia se mete adentro a manejarlas. Cada guardia reserva
  su torreta, así que se reparten una por cabeza
- Pantalla de título (dificultad y semilla), victoria al pasar la última oleada,
  derrota si cae la cabaña, y cartel final con resumen y "jugar otra vez"
- Noche oscura de verdad, con luz solo alrededor de antorchas, torretas y la
  cabaña; atardecer y amanecer graduales, cielo rojizo las noches de oleada
- Anuncio de cada oleada con cartel y la cámara mirando de dónde vienen;
  temblor de cámara cuando golpean la cabaña; brasas, luciérnagas y humo de
  chimenea
- Vida de la cabaña siempre a la vista en el HUD

Pendiente (en orden sugerido):

1. Sonido: no hay ninguno todavía (ver `PLAN-EPICO.md`, fase 3)
2. Arte nuevo (`PROMPT-ASSETS.md` y fase 4 del plan)
3. Construcciones: cuartel, chozas, puentes para cruzar el río
4. Caza y animales (los sprites de ciervo y jabalí están sin usar)
5. Guardado (localStorage)

### Deudas conocidas

- **El balance está medido con un bot, no jugado por una persona.** Con un bot
  que juega acelerado, normal se gana si se invierte en torretas y se pierde en
  la última noche si no; en difícil el bot pierde con la plata sin gastar. La
  comida sigue sobrando a partir de la mitad de la partida. Todo está en
  `config.ts` marcado con `TUNE`.
- Los props del borde se borran sin pagar al pavimentar, y al borrar el área no
  vuelven. Lo lógico sería que los limpie un aldeano y cobre, como pasa con los
  del interior.
- La antorcha, los halos de luz, el virote, los ojos de los enemigos y las
  partículas se dibujan en runtime en `render/fx.ts` (`buildTextures`) porque el
  set de assets no los trae. Si llega arte de verdad, se reemplazan ahí con los
  mismos nombres.
- Dos áreas pegadas generan una banda de camino de dos tiles de ancho. Funciona,
  pero lo lógico sería que la segunda reutilice el camino de la primera.
- El interior del área sin trabajar se marca con el overlay de highlight, que es
  un contorno: repetido por tile queda una grilla tenue en vez de un relleno.
- Los aldeanos se pisan entre ellos: no hay noción de ocupación de tile.
- El río todavía no se cruza, así que un área al otro lado queda inalcanzable y
  los aldeanos la ignoran. Se destraba con los puentes.

## Estructura

```
src/
  config.ts             constantes de diseño y balance (todo lo tuneable)
  main.ts               arranque de Phaser
  util/rng.ts           PRNG con semilla + ruido de valor
  world/worldgen.ts     generación de biomas, río y props
  world/areas.ts        modelo de área, flood fill del interior y validación
  world/crops.ts        etapas del trigo y su crecimiento
  world/pathfinding.ts  A* y búsqueda por anchura del tile más cercano que sirva
  world/flowfield.ts    distancias hasta la cabaña, para el viaje largo de los enemigos
  render/tileset.ts     combina los spritesheets sueltos en un tileset único
  render/roads.ts       elige pieza y rotación de camino según los vecinos
  render/fx.ts          virotes, humo, temblor de cámara y partículas
  render/nightSky.ts    la oscuridad de la noche, recortada por las luces
  input/AreaDrawer.ts   arrastre del rectángulo y vista previa en vivo
  sim/jobs.ts           bolsa de trabajos derivada del estado de los tiles
  sim/villagers.ts      aldeanos: trabajar, explorar, resguardarse, pelear
  sim/enemies.ts        enemigos y calendario de oleadas
  sim/turrets.ts        torretas: apuntan y disparan si hay quien las opere
  sim/combat.ts         lo que comparten los dos bandos: blancos y barra de vida
  sim/colony.ts         dinero, comida, ciclo día/noche y hambre
  scenes/               Boot (carga), Title, Game (mundo), Ui (HUD), End (final)
public/assets/          los PNG y el manifest.json del handoff de Claude Design
```

## Notas sobre los assets

Son los placeholders del handoff de Claude Design. Limitaciones conocidas que
afectan al render y que conviene tener presentes al reemplazarlos:

- No hay animación de caminata real (los 2 frames por dirección son casi iguales)
- Las 4 direcciones de las unidades no se distinguen entre sí
- Falta el set de autotiling: solo hay 3 tiles de transición y el camino tiene
  4 piezas en una sola rotación (las 4 orientaciones salen rotando el tile)
- Las 4 piezas de camino no son del mismo estilo: la recta cubre el tile entero
  y el codo, el cruce y la punta son de tierra fina con pasto en las esquinas.
  Por eso `render/roads.ts` usa la recta también para los cruces. Cuando lleguen
  assets consistentes, el `default` de `roadPiece` vuelve a ser la pieza de cruce
- El tile de fog no es seamless: se ve la grilla al superponerlo
- El río es direccional (las rayas van todas en el mismo sentido)

Al reemplazarlos, mantener los nombres de archivo y el layout de frames que
describe `public/assets/manifest.json`; el código lee todo desde ahí.
