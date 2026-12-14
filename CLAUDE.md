# Colonia — notas para el agente

Gestor de colonia top-down en pixelart. Phaser 3 + TypeScript + Vite.
El `README.md` es para el jugador y para el estado del proyecto; este archivo es
para quien siga programando.

## Cómo correr y verificar

```
npm install
npm run dev      # http://localhost:5178
npm run build    # tsc --noEmit && vite build, es el chequeo que tiene que pasar
```

Para repetir un mapa siempre: `?seed=DEMO-0001`. Usar una semilla fija al probar,
si no cada reload cambia el terreno y no se puede comparar nada.

El warning de chunk >500 kB del build es Phaser entero en un bundle. Es esperado.

## Convenciones

- **Los comentarios van en castellano** y explican el *por qué*, no el qué. Si el
  código ya dice lo que hace, no hay comentario. Mirar `world/worldgen.ts` o
  `render/tileset.ts` para el tono.
- **Todo número tuneable vive en `config.ts`**, marcado con `TUNE` si es una
  propuesta sin jugar todavía. No dejar constantes de balance sueltas en la lógica.
- **La lógica pura va fuera de las escenas.** Las escenas arman capas, escuchan
  input y dibujan; el cálculo va en `world/` o `render/`. `GameScene` ya está en
  el límite de lo que conviene que crezca: lo próximo que sea sistema (aldeanos,
  cultivos) merece su propio módulo, no más métodos ahí adentro.
- Los assets se leen a partir de `public/assets/manifest.json`. Al reemplazar
  PNGs hay que mantener nombres y layout de frames.

## Arquitectura

```
src/
  config.ts             constantes de diseño y balance
  main.ts               arranque de Phaser; expone el juego como window.colonia
  util/rng.ts           PRNG con semilla + ruido de valor
  world/worldgen.ts     biomas, río, props, blocked, spot de la cabaña
  world/areas.ts        modelo de área, flood fill del interior, validación
  world/crops.ts        etapas del trigo, crecimiento y tiles a repintar
  world/pathfinding.ts  A* (findPath) y BFS al más cercano (findNearestMatching)
  world/flowfield.ts    distancias por anchura hasta un tile, para viajes largos
  render/tileset.ts     pega los spritesheets sueltos en un tileset único de canvas
  render/roads.ts       pieza + rotación de camino según máscara de vecinos
  render/fx.ts          efectos: virotes, humo, temblor, partículas, texturas runtime
  render/nightSky.ts    oscuridad de noche con agujeros de luz, atardecer/amanecer
  audio/sound.ts        efectos y música sintetizados con Web Audio, sin archivos
  ui/kit.ts             paleta, letras, Panel y UiButton comunes a las escenas
  input/AreaDrawer.ts   arrastre del rectángulo y vista previa en vivo
  sim/jobs.ts           bolsa de trabajos derivada del estado de los tiles
  sim/villagers.ts      aldeanos: máquina de estados + intención
  sim/enemies.ts        enemigos y calendario de oleadas
  sim/turrets.ts        torretas, su puesto de operador y el disparo
  sim/combat.ts         tipos y barra de vida comunes a los dos bandos
  sim/colony.ts         dinero, comida, ciclo día/noche, hambre
  scenes/               Boot (carga), Title, Game (mundo), Ui (HUD), End (cartel final)
```

Sin `?seed=` en la URL el juego arranca en el título y `GameScene` no corre:
para probar desde la consola, entrar siempre con una semilla.

Estado del mundo que ya existe y conviene reusar en vez de duplicar:

- `world.biome` / `world.prop` / `world.variant`: `Uint8Array` por tile.
- `world.blocked`: `Uint8Array`, tiles ocupados por construcciones. Toda
  construcción nueva tiene que marcar acá su footprint.
- `GameScene.revealed`: `Uint8Array`, espeja la niebla sin tocar el tilemap.
- `GameScene.road`: `Uint8Array`, tiles con camino.
- `AreaManager.owner`: `Int32Array`, id de área por tile (`-1` = libre).
- `CropField.stage`: `Uint8Array`, etapa de cultivo por tile.

Orden de capas (depth): 0 suelo (el camino se pinta acá), 1 props, 2 relleno de
área, 3 cultivos, 5 construcciones, 6 unidades, 10 niebla, 11 oscurecido de
noche, 12 vista previa.

### Cómo encajan las piezas de la simulación

`GameScene.update` es el único lugar que corre el reloj, y llama en orden a
`Colony` (tiempo y recursos), `VillagerManager` (cada aldeano decide y actúa) y
`CropField` (el trigo crece). Los tres se hablan por callbacks que arma
`setupSimulation()`, no por referencias cruzadas.

La pieza que hay que entender antes de tocar nada es `JobBoard`: **no guarda
estado propio del trabajo, lo deriva del tile**. `refresh(tile)` se pregunta qué
necesita ese tile ahora (¿tiene prop? ¿está sin arar? ¿maduró?) y de ahí sale el
trabajo. Por eso al terminar una tarea se llama `unclaim`, que hace `refresh` y
el tile pide solo el paso siguiente. Si agregás una tarea nueva, va en
`neededAt()` y en `PRIORITY`; no hace falta tocar a los aldeanos.

En `sim/villagers.ts` el estado (`idle`/`walking`/`working`) no alcanza: hace
falta la **intención** (`job`/`explore`/`shelter`/`patrol`/`return`), porque los
cinco casos llegan a destino como `walking` y al llegar hay que saber a qué fue.
`explore` y `return` se abandonan apenas aparece trabajo o cae la noche.

Ojo con la diferencia entre `assigned` y `onDuty` en `Villager`: **ser guardia es
un turno, no una identidad**. `assigned` es estar anotado y no cambia nada de
día; `onDuty` es `assigned && isNight()` y es lo que manda para el sprite, la
antorcha y el comportamiento. Toda condición de guardia tiene que mirar `onDuty`,
salvo la de salir del refugio, que mira `assigned` (si lo anotan mientras
duerme, tiene que levantarse).

La cantidad de guardias por defecto es media población para abajo y sigue a la
población sola; `VillagerManager.chosenGuards` en null es justamente eso, y se
fija recién cuando el jugador toca el botón.

### Combate

Los dos bandos se pegan entre sí, así que `sim/villagers.ts` y `sim/enemies.ts`
no pueden importarse mutuamente: lo común (`Target`, `HealthBar`) está en
`sim/combat.ts`, y quién ve a quién lo resuelve `GameScene` pasando callbacks
(`nearestEnemy` de un lado, `nearestVillager` del otro).

Reglas que vienen del diseño y no hay que romper:

- **El aldeano pega 1.5 y el enemigo 1.** Está expresado como
  `enemyDamage * COMBAT.villagerDamageMultiplier`; si se toca el daño, se toca
  `enemyDamage` y la proporción se mantiene sola.
- Los enemigos van **a voltear la cabaña**, no a cazar gente: solo se desvían si
  se cruzan a un aldeano a menos de `COMBAT.encounterTiles`. Que ese número sea
  chico es la regla, no un descuido.
- Los enemigos **cruzan el río**; los aldeanos no. Por eso hay dos
  `PathQuery` distintas en `setupSimulation()`.
- Estar adentro de la cabaña protege de verdad: `Villager.gone` deja afuera a
  los resguardados y a los heridos, y los enemigos no los ven.

Dos trampas que ya costaron una tarde:

- **No usar A* para el viaje de los enemigos hasta la aldea.** Son 60 tiles o
  más: se come el presupuesto de nodos y devuelve null, y los enemigos quedan
  clavados sin moverse. Ese viaje va por `world/flowfield.ts`, que recorre el
  mapa una sola vez desde la cabaña. El A* queda para perseguir a alguien, que
  es siempre a menos de `encounterTiles`.
- **Un enemigo tiene que aparecer en un tile alcanzable.** Se valida con
  `enemyFlow.reachable()` antes de crearlo; si no, aparecen del otro lado de
  algo y se quedan quietos toda la noche.

Los guardias rondan alrededor de `guardAnchors` (la cabaña, el centro de cada
área y cada torreta), no de todo el mapa explorado. Cuando existan más
construcciones, cada una tiene que sumar su ancla ahí.

### Construcciones y el campo de distancias

**Toda construcción nueva que marque `world.blocked` tiene que rehacer
`enemyFlow`.** El campo se calcula una vez y no se entera solo de que apareció
una pared; si no se rehace, los enemigos siguen queriendo pasar por donde ahora
hay una torreta. Está hecho en `buildTurret()` y es el patrón a copiar.

La torreta no dispara sin alguien adentro (`TURRET.requiresOperator`), y eso es
diseño, no una restricción técnica: cada torreta cuesta un guardia que deja de
rondar. `takePostOrPatrol()` en `sim/villagers.ts` es lo que hace que se cubran
las torretas antes de salir a la ronda.

El operador **entra** a la torreta: `Villager.operating` lo deja invisible, sin
antorcha propia (se enciende la de la torreta) y con un `return` temprano en
`update()` que le corta el combate cuerpo a cuerpo. También lo cuenta como
`gone`, así que los enemigos no lo ven: adentro está a salvo.

Ojo con una consecuencia de eso: como el operador es `gone`, **`nearestOutside`
no lo encuentra**, y por eso saber si una torreta está ocupada va por
`VillagerManager.isOperating(post)`, que busca justamente por `operatingTurret`.
Si algún día se cambia una de las dos, hay que mirar la otra.

**El puesto se reserva al elegirlo, no al llegar** (`Villager.post`). Antes
"libre" era "nadie adentro", y como al anochecer salen todos juntos de la
cabaña, todos elegían la misma torreta y se metían los cuatro ahí. La reserva se
suelta al terminar el turno (`updateDuty`) o al caer herido. Por la misma razón
"operada" se resuelve por la reserva y no por distancia al puesto: con dos
torretas pegadas, un operador prendía las dos. Cada torreta tiene puesto propio,
y `turretProblem` no deja construir encima del puesto de otra.

## Cosas que ya se averiguaron (no volver a investigarlas)

- **`tile.rotation` funciona** en tilemaps, en los dos renderers, y pivotea en el
  centro del tile. Es lo que permite sacar 4 orientaciones de camino de una sola
  pieza.
- **`putTileAt(-1, x, y)` borra el tile.** Es lo que usan la niebla y la vista previa.
- **El borde del área tiene que ser 4-conexo** o el flood fill de `enclosedBy`
  se escapa por las diagonales. Hoy el borde es un rectángulo y eso se cumple
  solo; si alguna vez vuelve el trazo a mano alzada, hay que rasterizarlo
  forzando un eje por paso, porque un Bresenham común deja diagonales.
- **El puntero manda pocos eventos de movimiento**: un arrastre de 200 px puede
  llegar como 2 `pointermove`. Cualquier cosa que siga el puntero tile por tile
  tiene que interpolar (al rectángulo no le afecta, solo le importan las esquinas).
- **El HUD está en otra escena y recibe el puntero por su cuenta.** Un click en
  un botón del HUD también le llega a `GameScene`. Lo que lo frena es el flag
  `uiHover` del registry, que ponen los botones en `pointerover`/`pointerout`.
  Todo botón nuevo tiene que ser un `UiButton` de `ui/kit.ts` para heredarlo.
  Ojo: si la escena se cierra con el mouse encima de un botón (EMPEZAR), nunca
  llega el `pointerout`; `UiButton` limpia el flag al cerrarse la escena.
- **Las piezas de `terrain-camino` se rotan**, así que no pueden traer sombreado
  direccional, y el cruce tiene que cubrir el tile entero: donde dos áreas
  quedan pegadas, toda la banda de dos tiles de ancho cae en el `default` de
  `roadPiece()`. Con el cruce de la v1, que tenía pasto en las esquinas, la
  banda parecía una escalera.
- **El error `Framebuffer status: Incomplete Attachment` en consola es del
  entorno**, no del juego: aparece con la página recién cargada y sin tocar nada.

### Cómo probar el juego desde el navegador

`main.ts` expone la instancia como `window.colonia`, así que se puede manejar
todo desde la consola:

```js
const scene = window.colonia.scene.getScene('game');
scene.drawer.setEnabled(true);
scene.areas.areas.size;
```

Detalles que cuestan tiempo si no se saben:

- Los `PointerEvent` sintéticos despachados sobre el canvas **no le llegan** a
  Phaser. Para probar input real hay que usar el arrastre del harness; para
  gestos que el harness no sabe hacer (arrastre con botón derecho, varios
  tramos) conviene llamar directo a `scene.drawer.pointerDown/pointerMove/
  pointerUp` con un puntero falso que tenga `positionToCamera()` y
  `leftButtonDown()`.
- Las teclas hay que despacharlas en `window` con `keyCode` definido a mano
  (Phaser lee `event.keyCode`, que el constructor de `KeyboardEvent` no setea).
- El `javascript_tool` corta a los 30 s: para observar el juego hay que
  encadenar esperas más cortas.
- **Ojo al forzar la fase del día**: no alcanza con `colony.phase = 'noche'`,
  hay que poner también `colony.phaseElapsed = 0`. Si no, el reloj ya venía
  cargado y la fase forzada dura un frame. Da la falsa impresión de que los
  aldeanos ignoran la noche.
- `Colony.advanceClock` hace **una** transición de fase por llamada. Con deltas
  reales sobra, pero un test con un delta gigante de un saque no cruza dos
  fronteras.
- Los errores de consola que aparecen mientras se edita suelen ser del HMR de
  Vite (métodos que todavía no existen en el módulo recargado). Antes de
  perseguirlos, recargar la página.
- **Medir el juego después de editar sin recargar da números falsos.** Las
  entidades ya creadas siguen corriendo el código viejo del módulo reemplazado.
  Pasó midiendo la plata de las cosechas: daba una sola cobrada de trece. Con la
  página recargada daba bien. Recargar siempre antes de medir.

## Dónde quedó y qué sigue

El bucle de juego está cerrado y jugable: dibujar área → limpiar → arar →
sembrar → cosechar → comida → comprar aldeanos, con día/noche, hambre y
exploración. Verificado en el navegador de punta a punta.

El combate y las torretas andan, y la partida tiene principio y fin: título,
7 oleadas con jefe en la última, victoria al amanecer siguiente, derrota si cae
la cabaña y cartel final. Las fases 1 a 4 de `PLAN-EPICO.md` están hechas: el
sonido y el arte nuevo (pedido en tandas, `PROMPT-ASSETS-TANDA-*.md`). Del arte
falta el autotiling de los bordes entre biomas.

Después vienen las construcciones (cuartel, chozas, puentes), la caza con los
sprites de ciervo y jabalí que están sin usar, y el guardado.

### Cómo se reinicia una partida

"Jugar otra vez" **recarga la página** con `?seed=…&dif=…` en vez de reiniciar
las escenas. Phaser reusa la instancia de `GameScene` al reiniciarla y los
campos inicializados en la clase no vuelven a correr, así que cada campo
olvidado sería una segunda partida rara. Si algún día hace falta reiniciar sin
recargar, hay que mover toda la inicialización de campos a `create()`.

### Efectos y noche

`render/fx.ts` (`Effects`) tiene todo lo que es sensación y no simulación:
virotes, humo, temblor, brasas, luciérnagas. La única excepción es el virote,
que aplica el daño de la torreta **al llegar**: `TurretContext.fire` no pega,
dispara. `render/nightSky.ts` es la oscuridad: un `RenderTexture` en
coordenadas de mundo que sigue a la cámara, se llena de oscuro y se le borra
(`erase`) un círculo por cada luz. Toda fuente de luz nueva tiene que sumarse en
`GameScene.updateNight()` y, si querés brasas, en el `fx.update` de `update()`.

`Effects.buildTextures` dibuja por código las texturas que el set no trae, pero
**solo si no existe ya una con esa clave**. Así la antorcha y el virote vienen de
PNG (`antorcha.png`, `virote.png`) y el código queda de respaldo. Los halos
(`luz-antorcha`, `luz-mascara`) y las partículas siguen siendo de código a
propósito: son degradados y puntos que se tiñen. Lo que emite luz (ojos,
impacto, halos) va por encima del oscurecido, en las capas 11.5 a 11.7; si no,
de noche queda gris.

### Sonido

`audio/sound.ts` sintetiza todo con Web Audio: no hay archivos de audio. Usa el
`AudioContext` de Phaser porque Phaser ya lo desbloquea en el primer click (los
navegadores no dejan sonar nada antes), y es **uno solo para todo el juego**
(`soundFor(scene)`), porque el HUD y el mundo están en escenas distintas y
comparten el silencio.

- Los efectos visibles ya suenan solos: `Effects.impact`, `bolt`, `death` y
  `dust` llaman a `play` con su posición. Un efecto nuevo en `fx.ts` que tenga
  que sonar va por el mismo lado; uno que no se ve (cuerno, compra) se llama
  desde `GameScene`.
- Con posición, el volumen y el paneo salen de la distancia al centro de la
  cámara (`AUDIO.hearingScreens`). Sin posición suena centrado: es para la
  interfaz y para lo que le pasa a toda la aldea.
- `MIN_GAP` evita que diez golpes en el mismo frame suenen diez veces más fuerte.
- La música es generativa y la elige `GameScene.currentMood()` en cada frame;
  `setMood` con la misma de antes no hace nada. Cada capa tiene su bus y el
  fundido es entre buses. La de oleada depende de que haya enemigos, no de la
  fase.
- La mezcla se midió con un `AnalyserNode` colgado de `master` desde la
  consola: la música de oleada tiene que quedar por debajo del golpe y del
  virote, o en combate no se oye la pelea.
- **El timbre se pidió así y no hay que volver atrás**: nada de ondas cuadradas,
  todo pasa por el pasabajos de `AUDIO.lowpassHz` y la música de día va por la
  reverb. La primera versión sonaba a 8 bits y cansaba en una partida larga.
  La noche se dejó igual porque gustó.
- La melodía del día no elige notas al azar: arma frases con `MOTIFS` en el
  orden de `DAY_FORM`. Al azar no se recordaba nada.

### Interfaz

`ui/kit.ts` tiene `Panel` y `UiButton`, que usan el HUD, el título y el cartel
final. Se dibujan con `Graphics` y, si existen las texturas `ui-panel` y
`ui-boton`, pasan a nine-slice a escala x2 (el HUD no tiene zoom, y a x1 el
píxel de la interfaz sería un tercio del del mapa). El arte está pedido en
`PROMPT-ASSETS-TANDA-5.md`, con los íconos.

- `UiButton` no usa `active` para "modo prendido": ese campo es de `GameObject`
  y apagarlo frena el objeto. Es `setSelected`.
- La posición de un botón adentro de un contenedor se saca de
  `getWorldTransformMatrix()`; `getBounds()` daba cualquier cosa.
- En ventanas de menos de ~1050 px el panel del centro baja abajo del de
  recursos (`layout()`), y la barra de acciones se achica entera si no entra.

### Cómo se midió el balance

Con un bot que corre en la consola del navegador y llama a `scene.update(0, 50)`
en un loop: 28 días de juego tardan unos 20 segundos. Arma áreas de 6x6 según la
población, compra aldeanos si sobra comida y levanta torretas antes de cada
oleada. Las áreas se crean con `scene.areas.evaluate(bordeComoSet)` y
`scene.createArea(check)`, y las torretas con `scene.buildTurret(origen)`.
Además, `await import('/src/config.ts')` devuelve el mismo módulo que usa el
juego, así que se pueden probar valores en vivo sin tocar el archivo. Dos
cuidados: los `delayedCall` corren en tiempo real, así que el cartel del final
aparece recién después de que el loop termina; y el loop no puede pasar de los
30 s del `javascript_tool`, hay que partirlo en tandas.

Antes de agregar cosas nuevas, leer "Deudas conocidas" en el README. El balance
ahora está medido, pero **con un bot y no con una persona**: conviene jugar una
partida entera antes de apilar sistemas encima.
