# Colonia

Gestor de colonia top-down en pixelart. Phaser 3 + TypeScript + Vite.

## Jugar

En el navegador, sin instalar nada: **https://colonia.leinonair.com**

La partida se guarda en el navegador de cada uno. Se publica sola con cada
push a `main` (`.github/workflows/pages.yml`).

## Correr

```
npm install
npm run dev
```

Abre en `http://localhost:5178`, en la pantalla de título: ahí se elige la
dificultad y la semilla, o se sigue la partida guardada con *Continuar*. Con
`?seed=DEMO-0001` en la URL se saltea el título y se juega directo ese mapa
(`&dif=facil|normal|dificil` para la dificultad).

## Controles

- **Botón izquierdo**: sin ninguna herramienta elegida, que es como se arranca,
  mueve el mapa; con *Cultivo* (`A`), arrastrar de una esquina a la otra
  para marcar un campo; con *Camino* (`R`), arrastrar de un punto a otro para
  trazar un camino, que dobla una sola vez hacia donde arrancó el arrastre. La
  vista previa se pinta verde si sirve y roja si no, y arriba de la barra dice
  cuánta comida va a gastar
- **Botón derecho**: arrastrar para mover el mapa
- **Rueda**: zoom
- `ESC`: cancelar lo que se está dibujando o soltar la herramienta; si no hay
  nada que cancelar, abre la pausa
- Todo se maneja desde la barra de abajo. Cada pieza es un dibujo con su número,
  y al dejar el mouse encima un segundo aparece un cartel que dice qué es, qué
  hace y con qué tecla. De izquierda a derecha:
  - **Lo que tengo**: oro, aldeanos y comida, y el botón para sumar un aldeano
    (`C`). La canasta se llena o se vacía según cómo esté la despensa, y una
    marca sobre los aldeanos avisa si hay heridos o gente descansando.
  - **Lo que hago**: cultivo (`A`), camino (`R`), torreta (`T`) y borrar
    (`B`). Son modos: dicen qué hace el botón izquierdo, y volver a apretar uno
    lo suelta. Al lado, prioridades (`P`, con cuántos trabajos esperan)
    y el libro de la aldea, con dos pestañas: saberes (`S`) y registro (`L`).
    Lleva un lacre si hay algo nuevo y una barrita con lo que está por aprenderse.
  - **Lo que se viene**: el cielo, donde el sol y la luna cruzan mientras pasa el
    tiempo, y qué noche es; cómo está la aldea (farol, cuerno o enemigos); la
    cabaña con su vida; y los guardias de noche, con `−` y `+` (también con las
    teclas).
- En la punta de la barra: pausa (*Guardar*, *Guardar y salir* y *Salir sin
  guardar*, y la semilla de la partida) y sonido (`M`, queda guardado)
- En ventanas angostas las órdenes pasan a una segunda barra, arriba de la otra
- Click sobre un aldeano: su ficha, con nombre, ánimo, familia (pareja, padres,
  hijos y hermanos), amigos y lo que más recuerda. Se cierra con la cruz o con `ESC`

## Cómo se juega

Se marca un campo y los aldeanos se ocupan solos: limpian los props que haya
adentro (eso da dinero), aran, siembran y cosechan. Cada cosecha se reparte
entre comida para la aldea y plata de la venta. Sembrar gasta 1 de comida por
tile, que es la semilla; con lo último de la despensa se siembra igual.

En el panel de *Prioridades* cada uno de esos cuatro trabajos lleva un 1, un
2 o un 3. Los aldeanos toman primero lo que tenga 1, después lo de 2, y lo de
3 solo si no queda otra cosa; entre iguales, lo más cercano. Sirve para
planificar: marcar campos nuevos con limpiar y arar en 3 y que no los toquen
hasta que esté cosechado y sembrado lo demás. Cada fila dice cuántos de ese
trabajo esperan.

Los caminos van aparte y gastan 1 de comida por tile nuevo (si no alcanza, no
se puede; pasar por camino ya hecho no cuesta): se trazan por donde uno quiera, se
empalman y se cruzan, y los aldeanos andan más rápido encima. Un camino no
puede pisar un campo ni un campo un camino; así cada aldea sale con la forma
que se le dé, en vez de una grilla de cuadrados rodeados de tierra.

Con *Borrar* y un click se saca un campo (se pierde lo sembrado y se libera
el terreno) o un camino (se va el último tramo que pasa por ahí y vuelve el
pasto).

Cuando no queda trabajo se van a explorar y le sacan niebla al mapa, que es lo
que habilita terreno nuevo donde dibujar. Al cerrar cada día la aldea come; si
la comida llega a cero, empiezan a morirse de a uno.

La comida cambia de color según cómo está la despensa, contando lo guardado
más lo que se cosechó en el último día contra lo que come la aldea:

- **rojo** (*hambre*): no queda nada y se muere gente
- **amarillo** (*poca*): alcanza para menos de 2 días
- **verde**: alcanza
- **oro con ✦** (*llena*): alcanza para 5 días o más y se cosecha al menos lo
  que se come. Con la despensa llena, al amanecer **llega alguien a vivir a la
  aldea** sin pagar oro; la despensa paga 40 de comida por recibirlo. También es
  cuando las parejas se animan a tener hijos, que a los días se suman aparte

Pasando el mouse por la comida se ve la cuenta.

De noche la mitad de la aldea (redondeando para abajo) hace la guardia: agarran
una antorcha, se ponen la armadura y rondan de a tres lo que hay que cuidar, sin
meterse en la niebla. El resto se guarda en la cabaña hasta que amanezca. Con
el botón se cambia cuántos hacen la guardia. Si alguno está herido, a la noche
siguiente lo reemplaza un aldeano sano.

**El que hace la guardia pasa el día siguiente descansando** en la cabaña: no
trabaja el campo, y adentro se cura de a poco de lo que le hayan pegado. A la
noche ya puede volver a salir. Si se lo saca de la guardia de día, igual
descansa hasta el día siguiente: lo que cuenta es que trabajó anoche. Por eso
la guardia no sale gratis, y conviene rotarla o achicarla las noches
tranquilas. El cartel de los aldeanos, en la barra, dice cuántos descansan.

**Una aldea grande hace ruido, y el ruido atrae enemigos.** El emblema
de la barra, al lado del cielo, dice cómo está: *en calma* (un farol) si esa
noche no viene nadie, *bulliciosa* (un cuerno sonando) si viene una invasión.
Cuántos vienen y qué noches no se dice: hay que aprenderlo jugando.

Los enemigos aparecen en la oscuridad (se los ve venir por los ojos), repartidos
alrededor de la aldea: cada uno viene derecho desde su lado, cruza el río a nado
y va a voltear la cabaña; solo se desvía si se cruza de frente con un aldeano.
Los guardias se plantan alrededor de la cabaña y salen a interceptarlos **en
grupo**, de a dos o tres contra uno. El que queda a un golpe de caer se mete en
la cabaña a curarse un poco y vuelve a salir. Un aldeano que cae no muere: queda herido un par de días y recién después vuelve a trabajar. Estar
adentro de la cabaña protege, así que mandar a todos de guardia es tan mala idea
como no mandar a nadie. **Si la cabaña se queda sin vida, se terminó la partida.**

La noche 28 es la última y siempre viene: más grande, y con un **jefe**. Si al
amanecer la cabaña sigue en pie, **se gana**. La noche anterior es siempre
tranquila. Una partida entera dura unos 70 minutos.

**Si la aldea se queda sin nadie** y no alcanza la plata para comprar un
aldeano, al rato se muda alguien solo («¡Qué desastre!»). Trae un poco de
comida y hace todo al doble: camina, trabaja, pelea y se cura más rápido. Pasa
cada vez que la aldea quede vacía, así que la partida solo se pierde si cae la
cabaña.

Las torretas pegan el triple que un aldeano y de lejos, pero **no disparan
solas**: necesitan un guardia adentro. El que la opera se mete en la torreta —
deja de verse, la torreta se enciende y desde ahí solo dispara: no sale a pelear
cuerpo a cuerpo y los enemigos tampoco pueden alcanzarlo. Los guardias cubren
las torretas antes de salir a rondar, así que cada torreta que se levanta es un
guardia menos patrullando: ahí está el intercambio. Al elegirle el lugar se ve
hasta dónde llega.

El enemigo que pasa al lado de una torreta la ataca, haya o no alguien adentro.
Si la voltean se pierde, y el que la operaba sale a pelear. Si aguanta la noche, a
la mañana está arreglada.

Con el dinero se compran más aldeanos, que trabajan más rápido pero también
comen más.

**La aldea aprende sola.** Cada tantos días alguien le encuentra la vuelta a algo
de lo que hace siempre: el que cosecha, a la hoz; el que ronda, al filo. Son
mejoras chicas y para toda la aldea, y dependen de a qué le dedica el tiempo la
gente. No se llega a aprender todo en una partida, así que dos aldeas no terminan
iguales.

En el libro de la aldea se ve lo aprendido, lo que falta y lo que están
aprendiendo. Cada paso tiene dos lados y se toma uno solo: se puede marcar cuál,
y si no, eligen ellos. Lo que aprenden se nota en el pueblo: surcos más prolijos,
herramientas en la mano, escudos, una olla al fuego, un puesto de feria. Y a
medida que llega gente, la aldea se va llenando de cosas: macetas, cercos,
faroles, gallinas.

La partida se guarda sola en el navegador cada amanecer y al cerrar la
pestaña, y a mano desde la pausa. Hay una sola partida guardada: en el título
aparece *Continuar*, y empezar una nueva la reemplaza recién cuando la nueva se
guarda. Ganar o perder la borra.

## Estado actual

Andando:

- Generación procedural de mapa con semilla (320x320 tiles, 4 biomas + río tallado)
- Props removibles sembrados por bioma (maleza / árboles / piedras)
- Render por tilemap con un tileset armado en runtime a partir de los PNG sueltos
- Cámara y zoom, agua animada
- Fog of war persistente, revelado inicial y revelado por los aldeanos al caminar
- Campos de cultivo y caminos por arrastre, por separado, con vista previa en
  vivo; el camino se autotilea con sus vecinos, y los dos se pueden borrar y el
  terreno vuelve a como estaba
- Aldeanos con pathfinding A*, que se sirven solos de una bolsa de trabajos
  (limpiar / arar / sembrar / cosechar) por cercanía y por la prioridad que
  elige el jugador en un panel desplegable
- Trigo con sus etapas y los modificadores de crecimiento por río y cerro
- Economía: dinero por limpiar y por vender la cosecha, comida por cosechar,
  compra de aldeanos
- Ciclo día/noche con consumo diario de comida y muertes por hambre
- Exploración automática cuando no hay trabajo, con límite de distancia
- Turno de guardia nocturno: por defecto la mitad de la aldea, con antorcha que
  ilumina y en escuadras de tres; el resto se resguarda en la cabaña.
  El que hizo guardia descansa al día siguiente y se cura de a poco
- Estado de la despensa en cuatro colores, y gente que llega sola cuando está
  llena
- Guardado en el navegador (al amanecer, al cerrar y desde la pausa) y menú de
  pausa; *Continuar* en el título
- Invasiones que crecen con la aldea, con rachas de noches agitadas y de calma;
  la noche 28 con un jefe
- Segunda chance: con la aldea vacía y sin plata se muda un aldeano que hace
  todo al doble
- Combate cuerpo a cuerpo con barras de vida, chispazo y destello blanco al
  golpear; los enemigos llegan cada uno por su lado, vadean el río, van a voltear la cabaña y se desvían solo
  si se cruzan a alguien, y al caer se deshacen en humo
- Aldeanos heridos que se retiran a convalecer un par de días
- Torretas: se ubican con el mouse, cuestan plata, ocupan 2x2 y disparan
  virotes solo si un guardia se mete adentro a manejarlas. Cada guardia reserva
  su torreta, así que se reparten una por cabeza
- Logo pixelart en el título (tanda 6: empalizada de madera, trigo y antorcha)
  y el mismo emblema como ícono de la pestaña
- Pantalla de título (dificultad y semilla), victoria al pasar la última oleada,
  derrota si cae la cabaña, y cartel final con resumen, "repetir semilla" y "volver al menú"
- Noche oscura de verdad, con luz solo alrededor de antorchas, torretas y la
  cabaña; atardecer y amanecer graduales, cielo rojizo las noches de oleada
- Anuncio de cada oleada con cartel y la cámara mirando de dónde vienen;
  temblor de cámara cuando golpean la cabaña; brasas, luciérnagas y humo de
  chimenea
- Vida de la cabaña siempre a la vista en el HUD
- Interfaz con letra pixelart (Press Start 2P) para que se vea del mismo mundo
  que el mapa
- Sonido sintetizado, sin archivos: golpes, virotes, muertes, cuerno de oleada,
  cosecha, compra, golpes a la cabaña, amanecer, victoria y derrota. Los
  efectos suenan desde donde pasan (más bajo y paneados si están lejos de la
  cámara). Música generada: de día acordes suaves con una melodía de campana y
  reverb larga, de noche un zumbido grave, y tambores encima mientras hay
  enemigos, con fundido entre las tres. Sin agudos: todo pasa por un pasabajos
- Arte nuevo en unidades, construcciones, terreno y efectos (Claude Design)
- HUD rehecho: recursos con números que avisan cuando suben o bajan, vida de la
  cabaña y reloj de cuánto falta para la noche, panel de la oleada que viene,
  barra de acciones con atajos y ayuda al pasar el mouse. El título y el cartel
  final usan los mismos paneles y botones, con arte e íconos de la tanda 5
- Bordes irregulares donde se tocan dos biomas, y playa de arena a los dos lados
  del río (tanda 7)
- HUD en una sola barra abajo, con dibujos en vez de rótulos y carteles de ayuda
  al pasar el mouse (tanda 8), y las prioridades y el registro como cajones que
  suben de ella. Deja el mapa libre arriba, por donde llegan los enemigos
- Vida propia de los aldeanos, que casi no toca el juego (solo suma a los hijos): cada
  uno tiene nombre y recuerda lo que vivió desde que se fundó la aldea; se
  hacen amigos, rivales y pareja según lo que comparten (la ronda, el campo, la
  pelea, quién sacó a quién de una pelea); las parejas tienen hijos,
  que a los días se suman a la aldea; cuando
  muere alguien, sus amigos pueden ponerse tristes unos días y su familia casi
  siempre; y se animan si la aldea crece. La despensa marca el clima: con poca
  comida aparecen los roces, las peleas por las raciones y las rivalidades; con
  la despensa llena se llevan mejor, hacen las paces y andan contentos, aunque
  igual les pasen cosas. Se ve en el registro, en la ficha de
  cada uno, en un globito cada tanto y en algún comentario sobre lo que decide
  el jugador. Se apaga con `SOCIAL.enabled`
- Saberes: la aldea aprende mejoras según lo que hace cada día, el jugador puede
  elegir el lado en el libro, y cada una se ve en el pueblo (`PLAN-SABERES.md`).
  Se apaga con `KNOWLEDGE.enabled`
- Decoración que aparece al crecer la población, en la cabaña, los campos, los
  caminos y las torretas (tandas 9 y 10)

Pendiente (en orden sugerido):

1. Construcciones: cuartel, chozas, puentes para cruzar el río
2. Caza y animales (los sprites de ciervo y jabalí están sin usar)
3. Jugar unas partidas con la vida de los aldeanos prendida y decidir si algo
   de eso pasa a afectar el juego (fase 4 de `PLAN-VIDA-ALDEANOS.md`)

### Deudas conocidas

- **El balance está medido con un bot, no jugado por una persona.** Con un bot
  que juega acelerado, normal se gana si se invierte en torretas y se pierde en
  la última noche si no; en difícil el bot pierde con la plata sin gastar. Todo
  está en `config.ts` marcado con `TUNE`.
- **La pelea en escuadras se midió con un solo bot y una semilla**: en normal
  gana con la cabaña intacta y algún herido suelto, y en difícil llega hasta la
  última noche y pierde. Quizás normal quedó fácil. La perilla es
  `COMBAT.enemyHp`, y es sensible: ver el comentario.
- La población crece mucho con la despensa llena, y eso atrae enemigos. Hay que
  jugarlo y ver si conviene frenar las llegadas o poner un techo a las
  invasiones.
- **Falta volver a medir el balance** con el descanso de los guardias y la gente
  que llega con la despensa llena. Con la guardia por defecto en media aldea,
  ahora de día trabaja solo la otra mitad: puede que la comida ya no sobre y
  convenga bajar ese default, o que lleguen demasiados aldeanos gratis.
- Los props que pisa un camino se borran sin pagar, y al borrar el camino no
  vuelven. Lo lógico sería que los limpie un aldeano y cobre, como pasa con los
  de los campos.
- El balance se midió cuando cada área traía su anillo de camino: un campo del
  mismo tamaño ahora rinde más tiles. El límite sigue siendo la mano de obra,
  pero conviene volver a pasar el bot.
- Los aldeanos se pisan entre ellos: no hay noción de ocupación de tile.
- Con 70 aldeanos la vida social guarda unas 2400 relaciones y la partida
  pesa unos 160 KB. Entra en `localStorage` de sobra, pero si las aldeas
  crecen mucho más conviene guardar solo los pares que no son "conocido".
- Los hijos aparecen ya grandes: no hay dibujo de chicos.
- La tristeza por una muerte se ve pero no cambia nada del juego: es parte de la
  fase 4. Y hoy solo se muere de hambre, así que en una aldea que come casi no
  se ve.
- El río todavía no se cruza, ni a pie ni con camino, así que un campo al otro
  lado queda inalcanzable y los aldeanos lo ignoran. Se destraba con los puentes.

## Estructura

```
src/
  config.ts             constantes de diseño y balance (todo lo tuneable)
  main.ts               arranque de Phaser
  util/rng.ts           PRNG con semilla + ruido de valor
  world/worldgen.ts     generación de biomas, río y props
  world/areas.ts        campos de cultivo: qué tiles son de cuál y validación
  world/roadNetwork.ts  caminos por trazo, con conteo por tile para cruces
  world/crops.ts        etapas del trigo y su crecimiento
  world/pathfinding.ts  A* y búsqueda por anchura del tile más cercano que sirva
  world/flowfield.ts    distancias hasta la cabaña, para el viaje largo de los enemigos
  render/tileset.ts     combina los spritesheets sueltos en un tileset único
  render/roads.ts       elige pieza y rotación de camino según los vecinos
  render/borders.ts     bordes irregulares donde se tocan dos biomas
  render/fx.ts          virotes, humo, temblor de cámara y partículas
  render/nightSky.ts    la oscuridad de la noche, recortada por las luces
  render/rangeRing.ts   alcance de la torreta mientras se le elige lugar
  render/skins.ts       aldeanos y construcciones con las capas de lo aprendido
  render/decor.ts       objetos de las mejoras, detalles por población y gallinas
  render/bubbles.ts     globitos con ícono sobre los aldeanos
  audio/sound.ts        efectos y música sintetizados con Web Audio
  ui/kit.ts             paleta, letras, panel y botón comunes a las escenas
  ui/bar.ts             cuerpo de la barra, reparto de los lugares y el cielo
  ui/book.ts            el libro de la aldea: saberes y registro
  ui/help.ts            carteles de ayuda al pasar el mouse
  input/ShapeDrawer.ts  arrastre de rectángulo (campo) o L (camino) y vista previa
  sim/jobs.ts           bolsa de trabajos derivada del estado de los tiles
  sim/villagers.ts      aldeanos: trabajar, explorar, resguardarse, pelear
  sim/enemies.ts        enemigos y calendario de oleadas
  sim/squads.ts         escuadras: a quién va cada grupo de guardias y por dónde ronda
  sim/turrets.ts        torretas: apuntan y disparan si hay quien las opere
  sim/combat.ts         lo que comparten los dos bandos: blancos y barra de vida
  sim/colony.ts         dinero, comida, ciclo día/noche, hambre y estado de la despensa
  sim/social.ts         vida de los aldeanos: recuerdos, relaciones, ánimo, registro
  sim/knowledge.ts      saberes: lo que la aldea aprende y lo que mejora
  save/savegame.ts      forma de la partida guardada y acceso a localStorage
  scenes/               Boot (carga), Title, Game (mundo), Ui (HUD), End (final)
public/assets/          los PNG y el manifest.json del handoff de Claude Design
```

## Notas sobre los assets

Las unidades (aldeano, guardia, enemigo y herido), la cabaña, la torreta, el
terreno, el trigo, los props, la niebla, la antorcha, el virote, el impacto, la
barra de vida y el relleno de áreas ya son del rediseño en Claude Design:
vista cenital, 4 cuadros de caminata por dirección y las 4 direcciones
distintas. La torreta tiene una variante encendida (`building-turret-lit`) que
se muestra mientras alguien la opera. Limitaciones conocidas que afectan al
render y que conviene tener presentes al reemplazarlos:

- El cuartel, la choza y el puente (sin usar todavía) siguen con el estilo
  viejo, y el cazador, el ciervo y el jabalí siguen con 2 cuadros
- Los bordes entre biomas (`terrain-bordes`, tanda 7) son piezas transparentes
  que se giran y se apilan, así que tampoco llevan sombreado direccional
- El camino tiene 4 piezas en una sola rotación (las 4 orientaciones salen
  rotando el tile), por eso no lleva sombreado direccional
- El río tiene un solo tile de agua; para que no se note la grilla, sus dos
  cuadros se animan a contratiempo en tiles vecinos (`animateWater`)

La letra de la interfaz es [Press Start 2P](https://github.com/google/fonts/tree/main/ofl/pressstart2p),
de CodeMan38, con licencia SIL Open Font License 1.1: está en
`public/assets/fonts/` junto con su licencia.

Al reemplazarlos, mantener los nombres de archivo y el layout de frames que
describe `public/assets/manifest.json`; el código lee todo desde ahí. Las hojas
de unidades pueden traer 2 o 4 cuadros por dirección: `unitFrame()` en
`src/sim/combat.ts` saca la cuenta del ancho del PNG.
