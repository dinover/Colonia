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

**Publicación:** cada push a `main` corre `.github/workflows/pages.yml`, que
hace el build y lo publica en GitHub Pages, que se sirve en
https://colonia.leinonair.com (un CNAME de `colonia` a `dinover.github.io`
en el DNS de Namecheap). Es estático, no hay servidor. **No agregar un archivo
`CNAME`**: publicando con Actions, GitHub lo ignora; el dominio se configura
en Settings → Pages. Si el build falla en CI no se publica nada y queda la versión
anterior. Cambiar la dirección pierde las partidas guardadas de los jugadores
(el `localStorage` es por dominio).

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
  world/areas.ts        campos de cultivo: dueño por tile y validación
  world/roadNetwork.ts  caminos por trazo, con conteo por tile para cruces
  world/crops.ts        etapas del trigo, crecimiento y tiles a repintar
  world/pathfinding.ts  A* (findPath) y BFS al más cercano (findNearestMatching)
  world/flowfield.ts    distancias por anchura hasta un tile, para viajes largos
  render/tileset.ts     pega los spritesheets sueltos en un tileset único de canvas
  render/roads.ts       pieza + rotación de camino según máscara de vecinos
  render/borders.ts     bordes entre biomas: qué piezas lleva cada tile y su textura
  render/fx.ts          efectos: virotes, humo, temblor, partículas, texturas runtime
  render/nightSky.ts    oscuridad de noche con agujeros de luz, atardecer/amanecer
  audio/sound.ts        efectos y música sintetizados con Web Audio, sin archivos
  ui/kit.ts             paleta, letras, Panel y UiButton comunes a las escenas
  ui/bar.ts             BarBody, reparto de lugares (Slot, arrangeBar) y SkyClock
  ui/book.ts            Book: el libro de la aldea, pestañas Saberes y Registro
  ui/help.ts            HelpTip, los carteles de ayuda
  input/ShapeDrawer.ts  arrastre de rectángulo (campo) o L (camino), vista previa
  sim/jobs.ts           bolsa de trabajos derivada del estado de los tiles
  sim/villagers.ts      aldeanos: máquina de estados + intención
  sim/enemies.ts        enemigos y calendario de oleadas
  sim/squads.ts         escuadras: qué enemigo le toca a cada grupo y dónde rondan
  sim/turrets.ts        torretas, su puesto de operador y el disparo
  sim/combat.ts         tipos y barra de vida comunes a los dos bandos
  sim/colony.ts         dinero, comida, ciclo día/noche, hambre, estado de la despensa
  sim/social.ts         vida de los aldeanos: recuerdos, relaciones, ánimo, registro
  sim/knowledge.ts      saberes: lo que la aldea aprende sola y los multiplicadores que da
  render/rangeRing.ts   círculo de alcance al ubicar una torreta
  render/skins.ts       hojas de la aldea: la de base con las capas de lo aprendido encima
  render/decor.ts       objetos de las mejoras, detalles por población y gallinas
  render/bubbles.ts     globitos con ícono sobre los aldeanos, dibujados por código
  save/savegame.ts      forma de la partida guardada, localStorage y compresión de la niebla
  scenes/               Boot (carga), Title, Game (mundo), Ui (HUD), End (cartel final)
```

Sin `?seed=` en la URL el juego arranca en el título y `GameScene` no corre:
para probar desde la consola, entrar siempre con una semilla.

Estado del mundo que ya existe y conviene reusar en vez de duplicar:

- `world.biome` / `world.prop` / `world.variant`: `Uint8Array` por tile.
- `world.blocked`: `Uint8Array`, tiles ocupados por construcciones. Toda
  construcción nueva tiene que marcar acá su footprint.
- `GameScene.revealed`: `Uint8Array`, espeja la niebla sin tocar el tilemap.
- `GameScene.road`: `Uint16Array` (es `RoadNetwork.count`), cuántos trazos de
  camino pasan por el tile. Mayor que cero es camino: no comparar con `=== 1`.
- `AreaManager.owner`: `Int32Array`, id de campo por tile (`-1` = libre).
- `CropField.stage`: `Uint8Array`, etapa de cultivo por tile.

Orden de capas (depth): 0 suelo, 0.5 bordes entre biomas, 0.6
caminos, 1 props, 2 relleno de área, 3 cultivos, 5 construcciones, 6 unidades, 10 niebla, 11 oscurecido de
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
`neededAt()`, en `JOB_KINDS` y en `JOB_PRIORITY` de `config.ts` (y con eso
sale sola su fila en el panel de prioridades); no hace falta tocar a los
aldeanos.

La prioridad la elige el jugador, de 1 a 3 por tipo de trabajo, y `claim()`
la pesa por 10000 contra la distancia: un 3 se toma solo si no queda ningún 1
ni 2 **sin tomar**. Lo ya tomado no se suelta al cambiarla. Los valores de
arranque reproducen el orden fijo que había antes del panel.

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

El descanso es un tercer estado aparte de esos dos: **`resting` es un hecho de
anoche, no una orden**. `updateDuty` marca `servedNight` cuando el aldeano entra
de turno; `startDay()` (al amanecer) lo pasa a `resting`, y el `update` lo suelta
apenas es de noche. Mientras tanto se queda en la cabaña aunque lo desanoten,
y `interrupted()` no le corta el viaje de vuelta como al resto de los `shelter`
de día. Adentro se cura con `rest()`; ya no hay cura completa al amanecer para
los que no cayeron. Si se agrega otra forma de quedarse en la cabaña de día,
que pase por ese mismo `if (this.resting) return` del bloque `sheltered`.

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
  se cruzan a un aldeano a menos de `COMBAT.encounterTiles` o a una torreta a
  menos de `TURRET.sightTiles`. Que esos números sean chicos es la regla, no un
  descuido.
- Los enemigos **cruzan el río**; los aldeanos no. Por eso hay dos
  `PathQuery` distintas en `setupSimulation()`.
- **Los enemigos llegan separados**, en lugar y en tiempo. `startNight` le da a
  cada uno un sector alrededor de la aldea, `WAVES.spawnDepth` los saca de
  distancias distintas y `FlowField.next(tile, from)` elige, entre los caminos
  igual de cortos, el pegado a la recta desde donde salió. Si se elige siempre el
  primer vecino que sirve, terminan todos en la misma fila.
- **La guardia pelea en escuadras** (`Squads`). `Squads` no mueve a nadie:
  contesta `orderFor(id)` (a quién ir y si hay que esperar a los demás) y
  `patrolFor(id)` (dónde estar), y el aldeano obedece. El que va a una torreta no
  entra en el reparto. Ningún guardia tiene que salir solo a buscar pelea.
- **La guardia se arma con los sanos, y se rearma recién al amanecer**
  (`applyGuards`, `convalescent`). El que cae de noche conserva su lugar hasta
  la mañana: reemplazarlo en el momento despertaría a la aldea de a uno.
- El guardia se retira a curarse recién a un golpe de caer
  (`SQUAD.retreatHealth`). Con el doble, media guardia pasaba la noche adentro y
  la cabaña se caía.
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

### Invasiones

`WaveCalendar` (en `sim/enemies.ts`) separa las dos preguntas: **qué noches
son de riesgo** sale de la semilla, con su propio `Rng`, y no se guarda;
**cuántos vienen** sale de la población al caer la noche
(`floor(pop / 2) - 1`, por la dificultad, y nada si da menos de `minSize`).
`EnemyManager.startNight` ya no decide nada: recibe tamaño y jefe.

- "Hubo invasión anoche" es `enemies.lastWave === noche`, no "era de riesgo":
  una aldea chica pasa las noches de riesgo sin que venga nadie.
- La victoria es el amanecer de `WAVES.finalNight` con la cabaña en pie, haya
  salido o no el jefe.
- **La regla no se muestra en ningún lado, a propósito**: ni el panel, ni un
  tooltip, ni el cartel de la invasión, ni el README. El jugador solo ve la
  leyenda "la aldea está en calma" o "bulliciosa", calculada con la población
  de ahora (`GameScene.invasionTonight`), y la intuye. No agregar números.

**La aldea vacía tiene segunda chance** (`GameScene.checkEmptyVillage`): sin
nadie y sin plata para comprar, a los `RESCUE.delaySeconds` se muda un aldeano
con `pace` 2. El `pace` multiplica el `delta` entero de `Villager.update`, así
que todo lo que hace va al doble sin tocar cada sistema. Se guarda en
`VillagerSave.pace`, opcional para no romper las partidas de antes.

Las escuadras rondan alrededor de `guardAnchors` (la cabaña, el centro de cada
campo y cada torreta), no de todo el mapa explorado. Cuando existan más
construcciones, cada una tiene que sumar su ancla ahí.

### Construcciones y el campo de distancias

**Toda construcción nueva que marque `world.blocked` tiene que rehacer
`enemyFlow`.** El campo se calcula una vez y no se entera solo de que apareció
una pared; si no se rehace, los enemigos siguen queriendo pasar por donde ahora
hay una torreta. Está hecho en `buildTurret()` y es el patrón a copiar.
Lo mismo al revés cuando algo se cae: `onTurretFallen()` libera el terreno, rehace
el campo y saca el ancla de la guardia.

**A la torreta la pueden voltear** (`TURRET.hp`). `Turret` es un `Target` más,
con `radius` porque se le pega en la pared y no en el centro. La baja se procesa
en `TurretManager.update` y no en `hurt()`, para no tocar la lista en el medio del
turno de los enemigos. El operador sale con `ousted`: pelea con los que tiene a
`encounterTiles` sin esperar a su escuadra, y cuando no queda ninguno vuelve a
ella. La que aguantó se arregla sola al amanecer.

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
- **Un camino tiene que ser 4-conexo** o `roadPiece()` lo dibuja cortado: dos
  tiles pegados solo en diagonal no son vecinos. La L de `ShapeDrawer.path()`
  lo cumple sola; si alguna vez vuelve el trazo a mano alzada, hay que
  rasterizarlo forzando un eje por paso, porque un Bresenham común deja
  diagonales.
- **Campos y caminos van separados.** Antes el área era un
  rectángulo cuyo borde se pavimentaba solo; ahora el campo es el rectángulo
  entero y el camino se traza aparte. No se pisan: cada uno le pregunta al otro
  antes de aceptar un tile (los callbacks de `create()` en `GameScene`). Borrar
  un camino saca un *trazo*, el más nuevo que pase por el tile.
- **El puntero manda pocos eventos de movimiento**: un arrastre de 200 px puede
  llegar como 2 `pointermove`. Cualquier cosa que siga el puntero tile por tile
  tiene que interpolar (al rectángulo no le afecta, solo le importan las esquinas).
- **El HUD está en otra escena y recibe el puntero por su cuenta.** Un click en
  un botón del HUD también le llega a `GameScene`. Lo que lo frena es el flag
  `uiHover` del registry, que ponen los botones en `pointerover`/`pointerout`.
  Todo botón nuevo tiene que ser un `UiButton` de `ui/kit.ts` para heredarlo; lo
  que solo informa va con `infoZone`.
  Ojo: si la escena se cierra con el mouse encima de un botón (EMPEZAR), nunca
  llega el `pointerout`; `UiButton` limpia el flag al cerrarse la escena.
- **Las piezas de `terrain-camino` se rotan**, así que no pueden traer sombreado
  direccional, y el cruce tiene que cubrir el tile entero: donde dos caminos
  van pegados, toda la banda de dos tiles de ancho cae en el `default` de
  `roadPiece()`. Con el cruce de la v1, que tenía pasto en las esquinas, la
  banda parecía una escalera.
- **El pasto de `terrain-camino` se saca al armar el tileset** (`withoutGrass`
  borra todo píxel más verde que rojo) y el camino va en su propia capa
  (`GameScene.roadLayer`): en las esquinas se ve el suelo real, borde de bioma
  incluido. Pintado sobre el suelo, llevaba verde de pradera a la arena y a la
  roca. Si la hoja se rehace, la tierra no puede tener píxeles verdosos.
- **Los bordes entre biomas van en su propia capa** (`GameScene.borderLayer`), no
  pegados al suelo: así el agua se anima por debajo sola. `render/borders.ts`
  gira y apila las piezas de `terrain-bordes` y arma un cuadro por combinación
  que aparece en el mapa (unas 140). Precedencia: pradera < monte < cerro, y con
  el río manda siempre la arena.
- **La arena del lado de la tierra no está en la hoja**: `withBeach()` la saca
  de la orilla cambiando la espuma por arena mojada. Si la hoja trae una cuarta
  fila, usa esa.
- **Las hojas de terreno se cargan como imagen entera**, sin cuadros: las corta
  `Tileset`. Para usar un tile fuera del mapa (el ícono del botón Camino),
  `iconImage()` le agrega el cuadro a la textura la primera vez.
- **El error `Framebuffer status: Incomplete Attachment` en consola es del
  entorno**, no del juego: aparece con la página recién cargada y sin tocar nada.
- **`RenderTexture.resize()` no sirve en Phaser 3.90 con WebGL**: agranda el
  cuadro pero no la superficie donde se dibuja, que queda del tamaño con que se
  creó. Lo que se pinta sale estirado y corrido. Para cambiar de tamaño hay que
  destruirla y crear otra (`NightSky.build`). Y ojo con `camera.worldView`
  durante el `update`: es la del cuadro anterior, se recalcula recién al dibujar.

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

El bucle de juego está cerrado y jugable: marcar campo → limpiar → arar →
sembrar → cosechar → comida → comprar aldeanos, con día/noche, hambre y
exploración. Verificado en el navegador de punta a punta.

El combate y las torretas andan, y la partida tiene principio y fin: título,
invasiones según la población durante 28 noches con jefe en la última,
victoria al amanecer siguiente, derrota si cae la cabaña y cartel final. Las fases 1 a 4 de `PLAN-EPICO.md` están hechas: el
sonido y el arte nuevo (pedido en tandas, `PROMPT-ASSETS-TANDA-*.md`), con los
bordes entre biomas incluidos.

El guardado también está, con menú de pausa y *Continuar* en el título.

Después vienen las construcciones (cuartel, chozas, puentes), la caza con los
sprites de ciervo y jabalí que están sin usar, y la vida propia de los aldeanos,
que tiene su plan aparte en `PLAN-VIDA-ALDEANOS.md`.

### Despensa y llegadas

`Colony.foodReport()` da el estado de la comida (`hambre`, `poco`, `bien`,
`lleno`) y el HUD lo pinta en la celda. La producción es lo cosechado en el
último día entero o en el de hoy, lo que sea más: por eso la comida de una
cosecha entra por `Colony.addFood` y no sumando a `food` a mano. Con `lleno`
al amanecer llega un aldeano gratis (`GameScene.welcomeNewcomer`), uno por día
como mucho, y la despensa paga `ARRIVAL.foodCost`.

Sembrar (`FOOD.seedPerTile`) y los caminos (`ROAD.foodPerTile`) gastan comida.
**Nada que gaste comida puede dejarla en cero**, porque en cero se muere gente en
el acto: preguntar siempre con `Colony.canSpendFood`. La semilla con la despensa
vacía sale gratis, a propósito: si no, una aldea que tocó fondo no se levanta. La
semilla se resta de lo producido, y el camino no. El costo del camino lo mira
`GameScene.evaluateRoad` y no `RoadNetwork`, para que la carga no lo pague. Medido
con el bot: la aldea crece más despacio y termina con la mitad de comida
guardada, pero gana igual en normal y en difícil.

### Guardado

`save/savegame.ts` tiene la forma del archivo (`SaveData`) y el acceso a
`localStorage`; cada sistema arma y lee su parte con `toSave()` / `restore()`, y
`GameScene.snapshot()` / `restore()` los juntan. Cosas que conviene saber:

- **El mapa no se guarda, sale de la semilla.** Se guardan solo los cambios:
  los props que ya no están se sacan comparando contra `originalProp`, la copia
  que se hace al generar.
- **Los trabajos no se guardan**: `JobBoard` los deriva de los tiles. Por eso
  `restore()` repone props y trigo *antes* de devolver los campos. El orden de
  ese método está comentado y no es casual.
- Los aldeanos no guardan qué estaban haciendo: arrancan quietos y deciden de
  nuevo. Los de adentro (cabaña o torreta) arrancan en la cabaña, y el operador
  vuelve a elegir torreta solo.
- `createArea`, `createRoad` y `buildTurret` cobran y avisan; `addField`,
  `addRoad` y `placeTurret` son la parte que solo construye, y es la que usa la
  carga. Algo construible nuevo necesita las dos mitades.
- **Todo campo nuevo de estado de partida tiene que entrar en `SaveData`**, y si
  cambia la forma, subir `SAVE.version`: las partidas de otra versión se
  descartan.
- Se autoguarda en cada amanecer (menos el de la victoria) y en `pagehide`.
  Ganar o perder borra la partida. "Salir sin guardar" prende `skipAutosave`
  antes de recargar, si no el `pagehide` guardaría igual.
- Las pruebas desde la consola **escriben en el mismo `localStorage`** que la
  pestaña donde juega el usuario: al terminar, borrar la partida de prueba.

### Vida de los aldeanos

`sim/social.ts` (`Society`) es un experimento que, salvo los hijos, **no toca el juego**: el
plan y sus reglas están en `PLAN-VIDA-ALDEANOS.md`. Para no romperlo:

- **`Society` no conoce a los aldeanos ni al mundo.** Recibe ids y eventos.
  Los aldeanos avisan por `VillagerContext.onLife` (`turno`, `golpe`,
  `herido`, `trabajo`), y `GameScene.onLife` lo traduce (qué campo es un
  tile, quién estaba cerca de un herido). Las altas, las muertes, el anochecer,
  el amanecer y las decisiones del jugador las llama `GameScene` directo.
- **Tiene su propio `Rng`, con semilla propia y guardado en la partida.**
  Si usara `Math.random` le movería la secuencia al resto del juego y la
  misma semilla daría otra partida. La prueba es correr el bot con
  `scene.society = null` y con `society.grownChildren` devolviendo `[]`: tienen que
  dar la misma cosecha.
- Los `id` de aldeano no se reusan nunca, ni los de los muertos
  (`VillagerManager.nextId`, que se guarda): los recuerdos los nombran.
- Nada se inventa para atrás: cada uno arranca sin recuerdos y sin historia
  con los que ya estaban.
- **Las rivalidades salen de la comida.** La afinidad negativa solo aleja con
  la despensa en `poco` o `hambre` (`nudge`); el estado que manda es el del
  último amanecer (`Society.food`, guardado). Si se agrega otra fuente de
  conflicto, que pase por `SOCIAL.food` o que sea algo que pasa igual con la
  aldea bien comida (una culpa, una muerte), no un roce sin motivo.
- Lo que se ve tiene topes por aldea, no por aldeano: un globito cada
  `SOCIAL.bubbleSeconds` y un comentario por día. En el bot de 28 días
  salen unos 30 globitos y 25 comentarios.
- Los comentarios salen por `flash` con unos segundos de demora, para no
  tapar el aviso propio de la acción que los provocó.
- Un click quieto sobre un aldeano abre su ficha. Con *Cultivo* o *Camino* además
  **cancela** el dibujo.
- **La familia sale de `Person.parents`**: hijos y hermanos se buscan al revés con
  `kinOf`. Los del mismo linaje no se juntan (`sameBlood`).
- **Un nacimiento suma un aldeano** (`grownChildren` y `GameScene.welcomeChildren`),
  además del que llega con la despensa llena. Es pedido del usuario y es lo único
  de `Society` que cambia la partida.
- **"Triste" es un estado y no un ánimo bajo** (`Person.grief`, por `SOCIAL.grief`);
  el ánimo bajo se lee "desanimado". Hoy solo se ve. Cuando afecte al juego, la
  simulación tiene que preguntar por `Society.isSad(id)`.
- Para mirar historias desde la consola: `scene.society.of(id)` y
  `scene.society.card(id)`.

### Saberes

`sim/knowledge.ts` (`Knowledge`) es lo que la aldea aprende sola; el plan
entero está en `PLAN-SABERES.md`. Están hechas las fases 1 a 4 (aprender, el
libro, que se vea en el pueblo y la decoración); falta la 5, el balance.

- **El resto del juego solo lee `knowledge.bonus`**, un objeto de multiplicadores
  que arrancan en 1. Es siempre el mismo objeto: se pasa por referencia al crear
  cada sistema. Un número mejorable se multiplica donde se lee; **nunca pisar
  `config.ts` en vivo**.
- Una mejora nueva es una fila en `KNOWLEDGE.skills`. Las velocidades dividen el
  tiempo; el resto multiplica. Además le toca algo que se vea: una capa en
  `render/skins.ts` o un objeto en `render/decor.ts`, y su ícono en el libro.
- La que no es un número se pregunta con `knowledge.has(id)`. Hoy es solo
  *Hondas*: el guardia tira piedras de lejos (`SLING`) mientras se acerca.
- El jugador marca un lado con `prefer()`. Es una preferencia, no un pedido: la
  mejora sale cuando se junta el saber, y si no marcó nada eligen ellos. Se borra
  al descubrirse.
- A los tres cuartos (`KNOWLEDGE.hintAt`) alguien "anda probando algo": es el
  aviso para ir a elegir. El libro dice el avance en palabras, sin números.
- Los aldeanos avisan por `VillagerContext.onPractice` y no por `onLife`: la vida
  social se puede apagar y no toca el juego, y esto sí lo toca.
- El camino hasta el trabajo cuenta como trabajo, y el monte vale el triple. Sin
  eso la guardia, que suma la noche entera, se llevaba casi todo.
- La vida máxima es `Villager.maxHp` y la de la cabaña `GameScene.cabinMaxHp`; el
  precio de la torreta, `GameScene.turretCost`. No leer las constantes sueltas.
- El que cayó esta noche se sabe por `fellTonight` y no por los días que le
  faltan: con *Vendas* es uno solo.
- Con `KNOWLEDGE.enabled` en false tiene que dar **exactamente** la partida de
  antes. Para comprobarlo hay que apagar también la música: sortea notas en
  tiempo real con el mismo `Math.random` que usan los enemigos. Hay que arrancar
  desde el título con `Math.random` ya fijo y el loop frenado; aun así la
  publicada contra sí misma varía un poco en las peleas. Lo que tiene que
  coincidir siempre es la economía.

#### Cómo se ve en el pueblo

- **Las unidades y las construcciones usan las claves de `SKIN`**, no las hojas
  de base: son copias que `Skins.refresh` vuelve a pintar al aprender algo. Pedir
  `unit-villager` a mano deja a uno sin mejoras.
- **`Decor` no toca la simulación**: no bloquea, no se guarda y no usa
  `Math.random`. El lugar de cada detalle sale de la semilla y de la construcción
  al lado de la que está. Toda construcción nueva tiene que llamar a
  `decor.refresh()`, si no quedan detalles abajo de ella.
- La decoración sale de `peakPopulation`, el máximo de gente que hubo, que sí se
  guarda: si muere gente, lo que estaba queda. En el bot se llega a 48.
- Un detalle que da luz va en `LIGHTS` de `decor.ts`. No larga brasas, a
  propósito: cada luz con brasas sortea un `Math.random` por cuadro.
- Las hojas de las tandas 9 y 10 no tienen respaldo dibujado por código.

### Pausa

La pausa es `scene.pause('game')` desde el HUD, que sigue andando. ESC lo
escucha **solo el HUD**: si lo escucharan las dos escenas, el mismo ESC que abre
el menú lo cerraría en el mismo cuadro. El HUD manda `escape` y `GameScene`
decide si había algo que cancelar o si abre la pausa. Mientras está abierta,
una capa que tapa la pantalla se come los clicks y las teclas del HUD no hacen
nada salvo ESC y M: con el mundo frenado, la barra seguiría mandando órdenes.

### Cómo se reinicia una partida

"Repetir semilla", en el cartel final, **recarga la página** con `?seed=…&dif=…` en vez de reiniciar
las escenas, y salir al título desde la pausa también recarga, sin parámetros. Phaser reusa la instancia de `GameScene` al reiniciarla y los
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
El halo cálido de esas luces también lo pinta `NightSky`, en una segunda
textura: **no agregar halos sueltos en modo ADD** por unidad, porque donde se
juntan cuatro guardias la luz se suma cuatro veces y quema a blanco.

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
final. El logo del título es `titulo.png` (tanda 6, la mezcla E): el trigo y la
llama sobresalen arriba, así que `TitleScene.logo()` centra la palabra y no la
imagen. Con `ui-panel` y `ui-boton` (tanda 5) son nine-slice de borde 4 a
escala x2: el HUD no tiene zoom, y a x1 el píxel de la interfaz sería un tercio
del del mapa. Esas dos se dibujan con `Graphics` si faltan; las de la tanda 8
(la barra y sus íconos) no tienen respaldo.

**La letra es Press Start 2P** (`public/assets/fonts/`, OFL), la misma para
todo. Pixelify Sans se probó y se descartó: su 5 es igual a la S. Lo que hay
que saber antes de tocar un texto:

- `main.ts` la carga con `FontFace` **antes** de crear el juego: Phaser dibuja
  cada texto una vez y no se entera si la fuente llega después.
- Está dibujada en una grilla de 8 px. `textStyle(size)` recibe los tamaños de
  la letra de antes y `pixelSize()` los lleva a 8, 12, 16, 24, 32 o 40. El 12
  despareja algún píxel, pero a 8 el texto corrido no se leía.
- No tiene negrita ni cursiva: `textStyle` pisa `fontStyle` con vacío, porque
  el navegador las inventaría deformando los píxeles.
- Es monoespaciada y el doble de ancha que una letra común: **12 px de texto
  son 12 px por letra**. Todo texto que cambia o que puede no entrar pasa por
  `fitText()`, que lo achica de tamaño en tamaño de la grilla.
- Dibuja las mayúsculas con tilde como minúsculas ("DíA"). `kit.ts` parcha
  `Text.setText` para sacarles la tilde a Á É Í Ó Ú en todos los textos; la Ñ
  queda. Tampoco trae ▸ ni ▾: usar caracteres ASCII.

Los íconos salen de `ui-iconos-grandes` (24x24, `BIG`), `ui-iconos-chicos`
(16x16, `SMALL`) y, el de sonido, `ui-iconos` (`ICON`), siempre a x2 con
`iconImage()`.

**La barra no tiene rótulos: arriba el dibujo, abajo el número.** Es el pedido
del usuario, porque la versión con texto era confusa y apretada. Algo nuevo en
la barra es una pieza (`slot`) con dibujo, número si hay algo que contar, y su
`Tip`; no agregar palabras. Lo que se aprieta va en `plate` (placa de madera);
lo que solo informa va apoyado en la madera. El oro es de la herramienta
elegida y el rojo del peligro.

- Las medidas van en píxeles de textura y `T()` las pasa a pantalla.
  `arrangeBar` reparte lo que sobra, casi parejo entre las piezas, los postes
  y los bordes.
- **El usuario pidió aire**: que nada quede pegado al borde ni a lo de al lado.
  La barra mide 69 píxeles de textura y el arte 60: `tallTexture()` repite filas
  lisas (`TALLER` en `ui/bar.ts`). Si se rehace esa hoja, revisar qué filas son.
- Un `Tip` se arma con una función y no con un texto: el cartel abierto se
  rehace solo si cambia lo que dice. La espera (`HUD.tooltipDelayMs`) se mide con
  `performance.now()`, porque el reloj de Phaser se atrasa a pocos fps.
- El cartel esquiva el cajón abierto (`avoid`), y el aviso de `flash` y la ayuda
  del modo esquivan al cartel (`dodgeHelp`).
- Phaser reprocesa la cola del teclado si caen dos teclas en el mismo cuadro: en
  `bindKeys` todo pasa por `always`, que atiende cada evento una vez.
- `UiButton` no usa `active` para "modo prendido": ese campo es de `GameObject`
  y apagarlo frena el objeto. Es `setSelected`.
- Se arranca con el modo `ninguno`: sin herramienta, el botón izquierdo mueve el
  mapa. Apretar de nuevo un botón de modo, o ESC, vuelve ahí.
- La posición de un botón adentro de un contenedor se saca de
  `getWorldTransformMatrix()`; `getBounds()` daba cualquier cosa.
- **El HUD es una sola barra abajo** con cuatro zonas de lugares (`village`,
  `orders`, `night`, `side`). Por debajo de 1280 px no entra y las órdenes
  pasan a una segunda barra arriba de la otra; por debajo de unos 800 se achica
  entera. `barWidth()` dice cuánto necesita: si se agrega una pieza, fijarse que
  siga entrando en 1280 en una sola fila: hoy entra justo, no sobra nada.
- La barra entera tiene una zona que prende `uiHover`: sin eso, un click en un
  hueco entre botones marcaría un campo debajo.
- Las prioridades (un cajón) y el libro (`ui/book.ts`, teclas S y L) suben
  arriba de su botón, uno a la vez. La ayuda del modo se ve unos segundos al cambiarlo (`showHint`) y se va.
- La semilla ya no está en pantalla: se ve en el menú de pausa.

### Cómo se midió el balance

Con un bot que corre en la consola del navegador y llama a `scene.update(0, 50)`
en un loop: 28 días de juego tardan unos 20 segundos. Arma áreas de 6x6 según la
población, compra aldeanos si sobra comida y levanta torretas antes de cada
oleada. Los campos se crean con `scene.areas.evaluate(tilesComoSet)` y
`scene.createArea(check)`, los caminos con `scene.roads.evaluate(tilesComoSet)`
y `scene.createRoad(check)`, y las torretas con `scene.buildTurret(origen)`.
El bot armaba áreas de 6x6 con anillo de camino, así que un campo de 6x6
ahora son 36 tiles de cultivo y no 16: el balance hay que volver a medirlo.
Además, `await import('/src/config.ts')` devuelve el mismo módulo que usa el
juego, así que se pueden probar valores en vivo sin tocar el archivo. **Pero si
`config.ts` se editó con el server andando, el juego usa otra copia**
(`config.ts?t=…`) y ese import a secas cambia una que nadie lee, sin avisar: sacar
la URL de adentro de `/src/sim/enemies.ts` tal como la sirve Vite, o reiniciar el
server. Para comparar contra lo publicado: `git archive HEAD` a una carpeta
temporal y otro Vite en otro puerto. Dos cuidados: los `delayedCall` corren en tiempo real, así que el cartel del final
aparece recién después de que el loop termina; y el loop no puede pasar de los
30 s del `javascript_tool`, hay que partirlo en tandas.

Antes de agregar cosas nuevas, leer "Deudas conocidas" en el README. El balance
ahora está medido, pero **con un bot y no con una persona**: conviene jugar una
partida entera antes de apilar sistemas encima.
