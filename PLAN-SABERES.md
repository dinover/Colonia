# Plan: que la aldea aprenda sola

Los aldeanos descubren pequeñas mejoras **por lo que hacen todos los días**. Una
aldea que vive de guardia aprende a pelear; una que vive del campo, a cosechar.
Nadie compra nada ni manda a investigar: el jugador orienta el aprendizaje con
las decisiones que ya toma (cuántos hacen guardia, qué campos marca, las
prioridades) y elige el camino cuando hay dos.

> **Estado:** fases 1 a 4 hechas; falta la 5 (balance). Los números siguen
> siendo propuestas (`TUNE`).

---

## Reglas que no se negocian

1. **Se aprende haciendo.** No hay moneda de investigación, ni edificio, ni
   botón de "investigar". Cada rama avanza con el tiempo que la aldea le dedica.
2. **El juego nunca se frena a preguntar.** La elección espera en el libro. Si el
   jugador no elige, eligen los aldeanos.
3. **Mejoras chicas, y que se noten.** Unas 6 o 7 en una partida. Una que no cambia
   nada a la vista no entra (ver "Los golpes son enteros").
4. **El tamaño de la aldea no acelera el aprendizaje.** Si no, crecer daría
   mejoras, las mejoras harían crecer, y la partida se decidiría en la primera
   semana.
5. **Los enemigos no se endurecen porque la aldea aprendió.** Si hace falta más
   dificultad, sube con las noches, igual para todos. Castigar una mejora la
   vuelve inútil.
6. La regla de las invasiones sigue sin mostrarse: el libro no la nombra.

## Cómo se aprende

La aldea junta **1 punto de saber por día**, siempre. Al amanecer se reparte
entre las tres ramas según en qué se fue el tiempo de la gente:

| Rama | Qué la hace avanzar |
|---|---|
| **La tierra** | arar, sembrar y cosechar |
| **La guardia** | rondar, operar una torreta y, contando doble, pelear |
| **El monte** | limpiar árboles, piedras y yuyos, y explorar, contando triple |

El camino hasta el trabajo cuenta como trabajo. Dormir, descansar y estar herido no. Si ese día nadie hizo nada, no se
aprende nada.

Cada rama tiene tres escalones, que cuestan 2,5, 3,5 y 5 puntos. Son 33 en total
y una partida da unos 27: **no se llega a todo**, y ahí está la gracia. Una aldea
pareja llega a 6 de los 9 escalones, dos por rama. Una que le dedica el 60 % del
tiempo a una sola cosa termina esa rama hacia el día 18 y llega a unos 7. Lo que sobra de una rama terminada pasa a
las otras.

## Las mejoras

Cada escalón es una bifurcación: se toma un lado y **el otro queda cerrado por
esa partida**.

### La tierra

| | Un lado | El otro |
|---|---|---|
| 1 | **Surcos derechos**: arar y sembrar 25 % más rápido | **Hoz afilada**: cosechar 30 % más rápido |
| 2 | **Semilla elegida**: el trigo crece 15 % más rápido | **Buena trilla**: 20 % más de comida por cosecha |
| 3 | **Día de feria**: 25 % más de plata por cosecha | **Olla común**: la aldea come 15 % menos |

### La guardia

| | Cuerpo a cuerpo | A distancia |
|---|---|---|
| 1 | **Buen filo**: los guardias pegan 25 % más fuerte | **Virotes de hierro**: la torreta pega 25 % más fuerte |
| 2 | **Escudos**: 20 % más de vida | **Mira larga**: la torreta alcanza 1 tile más |
| 3 | **Vendas**: los heridos vuelven en 1 día y no en 2 | **Hondas**: los que rondan tiran piedras antes del choque |

Las dos columnas son caminos con sentido, pero no hay que quedarse en una: se
elige escalón por escalón. *Hondas* es la única que agrega algo nuevo al
combate; las demás cambian un número que ya existe.

### El monte

| | Un lado | El otro |
|---|---|---|
| 1 | **Buenas hachas**: limpiar 30 % más rápido | **Baqueanos**: ven 2 tiles más lejos en la niebla |
| 2 | **Leña vendida**: 25 % más de plata por árboles y piedras | **Buen paso**: todos caminan 10 % más rápido |
| 3 | **Vigas nuevas**: la cabaña aguanta 25 % más | **Piedra labrada**: las torretas cuestan $120 y no $150 |

### Los golpes son enteros

Con los números de hoy, un enemigo tiene 30 de vida y un guardia le saca 6: cae
en **5 golpes**. Con 15 % más de daño siguen siendo 5, o sea que la mejora no
haría nada. Con 25 % son 4. Lo mismo la torreta: de 3 tiros pasa a 2. Por eso
esas mejoras van en 25 %, y **si se toca `COMBAT.enemyHp` hay que rehacer esta
cuenta**.

*Virotes de hierro* es la más fuerte de la lista (un tercio menos de tiros): es
la primera candidata a bajar si el bot muestra que siempre conviene.

## Quién elige: el jugador, si quiere

Evalué tres formas:

- **Siempre solos.** Es lo más fiel a "que aprendan solos", pero el jugador mira
  pasar las mejoras sin tener nada que ver.
- **Un cartel que frena y pregunta.** Se entiende, pero corta el ritmo seis o siete
  veces por partida y convierte a los aldeanos en un menú.
- **La que propongo: aprenden solos, y el jugador puede inclinar la balanza.**

Cómo funciona esa última:

1. Los dos lados del escalón que se está aprendiendo se ven en el libro desde el
   principio, y se puede marcar uno en cualquier momento.
2. A los tres cuartos del camino sale un aviso corto con nombre propio
   («Tomasa anda probando algo con las espadas») y la marca de novedad en el
   botón. Nada se frena.
3. Al amanecer en que se completa, si hay uno marcado, sale ese. Si no, **eligen
   ellos según lo que más hicieron**: más horas en torreta, *Virotes*; más horas
   de ronda, *Filo*. Sin torretas, nunca eligen solos una mejora de torreta. Si
   empatan, decide la semilla.
4. El descubrimiento lo hace **alguien**: el que más tiempo le dedicó a esa rama.
   Queda en el registro y en sus recuerdos («día 9: Tomasa le encontró la vuelta
   al filo»).

## Dónde se ve: el libro de la aldea

La barra entra justa en 1280 px. Un botón más pide 1350, y en las ventanas más
chicas la partiría en dos filas. En cambio, el botón del registro ya es un libro
y es de los que no tienen nada debajo, así que propongo que sea **el libro de la
aldea**, con dos pestañas:

- **Saberes** (tecla `S`): lo aprendido, lo que se está aprendiendo y lo que
  falta.
- **Registro** (tecla `L`): el de hoy, igual.

Debajo del botón, donde las otras piezas llevan el número, va una barrita con el
avance de la rama que esté más cerca. La marca roja de novedad sirve para las
dos cosas.

```
 SABERES | registro
 ------------------------------------------------
  LA TIERRA    [Hoz]     [Semilla?|Trilla?]  [ ? ]
                          #######----  falta poco
  LA GUARDIA   [Filo|Virotes]  [ ? ]         [ ? ]
                ###--------  recién empieza
  EL MONTE     [Hachas]  [Leña?|Paso?]       [ ? ]
                          --------  hoy nadie
 ------------------------------------------------
  Hoz afilada: se cosecha más rápido. (Tomasa, día 5)
```

- **Aprendido**: el ícono a color. El lado que no se tomó queda apagado.
- **En camino**: los dos lados, y el marcado con borde dorado.
- **Por descubrir**: una silueta con un signo de pregunta. Se sabe que hay algo y
  en qué rama, pero no qué.
- El avance va en barra y en palabras, sin puntos ni porcentajes. Al pasar el
  mouse, el `Tip` dice qué hace cada mejora y quién la descubrió.

## Que se note en el pueblo

Cada mejora cambia algo que se ve sin abrir el libro. Como se combinan de
cualquier manera, casi todo son **capas transparentes** que el código pega sobre
la hoja de base cuando se descubre la mejora (una textura por aldea, no un sprite
más por unidad).

| Mejora | Dónde se ve | Archivo |
|---|---|---|
| Surcos derechos | suelo arado prolijo; azada en la mano | `terrain-arado-surcos`, `herramientas` |
| Hoz afilada | hoz en la mano; gavillas al borde del campo | `herramientas`, `saberes-objetos` |
| Semilla elegida | trigo más alto; bolsa de semillas | `trigo-elegido`, `saberes-objetos` |
| Buena trilla | una era | `saberes-grandes` |
| Día de feria | un puesto | `saberes-grandes` |
| Olla común | una olla al fuego, que da luz | `olla-comun` |
| Buen filo | espada del guardia; piedra de afilar | `guardia-capas`, `saberes-objetos` |
| Virotes de hierro | el virote; aljaba en la torreta; blanco de práctica | `virote-hierro`, `torreta-capas`, `saberes-objetos` |
| Escudos | escudo del guardia; escudos en la cabaña | `guardia-capas`, `cabana-capas` |
| Mira larga | la mira en la torreta | `torreta-capas` |
| Vendas | vendas tendidas | `saberes-grandes` |
| Hondas | correa del guardia; piedra en vuelo; pila de piedras | `guardia-capas`, `piedra-honda`, `saberes-objetos` |
| Buenas hachas | hacha y pico en la mano; tocón | `herramientas`, `saberes-objetos` |
| Baqueanos | pluma en el sombrero; cartel de sendas | `aldeano-capas`, `saberes-objetos` |
| Leña vendida | carro con leña | `saberes-grandes` |
| Buen paso | botas; botas secándose | `aldeano-capas`, `saberes-objetos` |
| Vigas nuevas | vigas en la cabaña | `cabana-capas` |
| Piedra labrada | base de piedra en las torretas | `torreta-capas` |

Hoy no se ve ninguna herramienta en la mano: aparecen recién con su mejora, y el
código las gira para dar el golpe. Los guardias solo existen de noche, así que
sus mejoras dejan además algo que se vea de día.

El libro pide tres piezas más: `saberes-iconos`, `ui-saber` y `ui-pestana`.

## La aldea crece

Aparte de las mejoras, al subir la población aparecen **detalles sueltos** al lado
de lo construido. No hacen nada, no bloquean y no se guardan: salen de la semilla
y del máximo de gente que tuvo la aldea (ese número sí se guarda). Si muere gente,
quedan.

| Zona | De humilde a establecida | Archivo |
|---|---|---|
| Cabaña | balde, barril, banco, macetas, mesita, gallinero, farol, gato | `deco-casa`, `cabana-adornos` |
| Campos | canasto, regadera, paja, cerco, carretilla, espantapájaros, girasoles, colmena | `deco-campo` |
| Caminos | piedritas, flores, mojón, tronco, rueda, poste, farol, altarcito | `deco-camino` |
| Torretas | cajón, barrilito, bolsas, lanzas, estacas, escudo viejo, tambor, farolito | `deco-torre`, `torreta-adornos` |
| Sueltas | gallinas que caminan | `gallina` |

Ocho escalones, uno por cuadro. Propuesta (`DECOR.steps`): 4, 7, 11, 16, 22, 29,
37 y 46 aldeanos, con topes por zona para que el mapa no se llene.

Son **22 PNG en dos pedidos**: `PROMPT-ASSETS-TANDA-9.md` (15, las mejoras y el
libro) y `PROMPT-ASSETS-TANDA-10.md` (7, la decoración). La 10 va después, porque
sus capas se apilan con las de la 9.

## Arquitectura

Módulo nuevo `src/sim/knowledge.ts` con la clase `Knowledge`, con el mismo trato
que `Society`: no conoce al mundo ni a los aldeanos.

- `practice(id, branch, seconds)`: la llama el aldeano mientras trabaja, ronda,
  opera o explora, por un callback del contexto. **No puede ir por `onLife`**:
  ese corta si `society` es null, y apagar la vida social no tiene que apagar las
  mejoras (ni al revés: `Society` sigue sin tocar el juego).
- `dawn(day)`: reparte el punto del día y devuelve lo que se descubrió.
- `prefer(branch, side)`: lo que marcó el jugador.
- `bonus`: un objeto con un multiplicador por cada cosa mejorable, todos en 1 al
  empezar. Quien lee una constante la multiplica: `VILLAGER.harvestSeconds *
  bonus.harvest`.
- `toSave()` / `restore()`, con su propio `Rng` guardado.

**Nunca se pisa `config.ts` en vivo.** Quedaría sucio para la partida siguiente
y, con el server andando, hay dos copias del módulo. La lista de mejoras vive en
`config.ts` como datos (`KNOWLEDGE`): rama, escalón, lado, nombre, texto y qué
multiplicador toca. Agregar una mejora nueva tiene que ser agregar una fila.

Dónde se lee cada número hoy:

| Qué | Dónde |
|---|---|
| Tiempos de trabajo y plata de los props | `sim/jobs.ts`, `durationOf` y `rewardOf` |
| Daño, vida y convalecencia del aldeano | `sim/villagers.ts` (la vida máxima se lee en varios lugares: juntarla en un getter) |
| Comida y plata de la cosecha | `sim/villagers.ts`, `HARVEST` |
| Paso | `sim/villagers.ts`, `VILLAGER.speed` |
| Daño y alcance de la torreta | `sim/turrets.ts` |
| Crecimiento del trigo | `world/crops.ts`, en `update` y no en `rate`, que se calcula una vez por tile |
| Lo que come la aldea | `sim/colony.ts`, en el amanecer **y** en `foodReport` |
| Vista, vida de la cabaña, costo de la torreta | `GameScene`, y el precio también en `UiScene` |

**Guardado:** un campo opcional en `SaveData`, como `pace`. Así no se sube
`SAVE.version` y las partidas de los jugadores no se pierden: cargan sin nada
aprendido y empiezan desde ahí.

## Fases

Cada una se puede jugar y publicar sola.

1. **Aprender.** `Knowledge`, todas las mejoras menos *Hondas*, guardado, y
   avisos por el registro y `flash`. Eligen siempre los aldeanos. Al final, una
   medición con el bot: antes de hacer la pantalla hay que saber si el ritmo y
   los números sirven.
2. **El libro.** Las dos pestañas, la barrita, la elección del jugador y el
   aviso de los tres cuartos. Con íconos provisorios de los que ya hay.
3. **Que se vea en el pueblo.** El arte de la tanda 9: capas, objetos, íconos
   definitivos. Un globito de idea sobre el que está por descubrir algo, el
   momento del descubrimiento y *Hondas*, que reusa el vuelo del virote de
   `render/fx.ts`.
4. **La aldea crece.** La decoración por población, con la tanda 10
   (`render/decor.ts`). No depende de las fases 1 y 2.
5. **Balance.** Partidas enteras con las mejoras puestas.

### Qué dio la fase 1

Bot de 28 días, que juega bien y crece rápido:

| Guardia | Primero | Total | Qué aprendió, en orden |
|---|---|---|---|
| por defecto (difícil) | día 5 | 7 | surcos, filo, trilla, baqueanos, escudos, feria, vendas |
| por defecto (otro mapa) | día 6 | 7 | surcos, filo, baqueanos, trilla, escudos, feria, vendas |
| mucha | día 5 | 7 | surcos, filo, escudos, trilla, vendas, feria, baqueanos |
| poca | día 5 | 7 | surcos, filo, trilla, baqueanos, olla, mira, vendas |

- El ritmo es el buscado. El monte valía 1 y se llevaba el 5 % del tiempo: con 3
  llega al 12 o 15 % y tiene su primer descubrimiento hacia el día 14. Con mucha
  guardia sigue en el 5 % y recién aprende algo ahí el día 26.
- **Las aldeas se parecen demasiado.** Cambia el orden más que lo que se aprende:
  las cuatro hacen *Surcos* y *Filo* primero. Que elija el jugador (fase 2) es lo que
  más lo va a mover; si no alcanza, tocar los `habits`.
- **Ayuda bastante.** En difícil, con la misma semilla y los mismos dados, sin
  saberes se pierde la última noche y con saberes se gana con la cabaña al 92 %.
  Es una sola partida y la última noche varía mucho, pero va para el lado que se
  temía: más trabajo para la fase 5.

### Qué dieron las fases 2 a 4

Bot de 28 días, sin marcar nada en el libro: 7 mejoras en cada partida, con uno a
tres días casi siempre entre el aviso y el descubrimiento. En difícil y con la semilla de
siempre gana con la cabaña al 96 %; sin saberes, la misma partida a veces gana y a
veces cae la última noche. La población llega a 48 y con eso al último escalón de
la decoración. *Hondas* salió recién en los días 27 y 28: falta verla jugada más
temprano.

## Cómo probarlo

- Bot de 28 días, tres veces: con la guardia por defecto, con mucha guardia y con
  la mínima. Tienen que salir **aldeas con saberes distintos**. Si las tres
  aprenden lo mismo, el reparto está mal.
- Cuántos escalones se descubren y qué día. Buscado: el primero entre el día 3 y
  el 5, 6 o 7 en total, y ninguno la última noche, que ya no sirve.
- Cada par, jugado de un lado y del otro. Si uno gana siempre, no es una elección.
- La misma semilla con `Knowledge` apagado tiene que dar la partida de hoy.
- Guardar y cargar con un escalón a medias y uno marcado.
- Cargar una partida guardada antes de esto.

## Riesgos

- **Que quede demasiado fácil.** Es el más grande: en normal el bot ya gana con
  la cabaña casi intacta. Las mejoras empujan todas para el mismo lado, así que la
  fase 5 seguramente pida enemigos un poco más duros hacia el final. Con cuidado:
  la vida del enemigo tiene un precipicio (ver el comentario en `COMBAT`).
- **Que nadie se entere.** Si las mejoras pasan solas y son chicas, puede parecer
  que no hay nada. Por eso el descubrimiento tiene nombre propio, aviso y un
  momento en el mundo.
- **Más comida trae más gente, y más gente trae más enemigos.** *Trilla* y *Olla
  común* pueden volverse en contra. Puede ser una sorpresa linda o una trampa:
  mirarlo en el bot.

## Lo que decide el usuario antes de arrancar

1. **Quién elige.** Propuesta: aprenden solos y el jugador puede marcar.
2. **Si el lado que no se toma se pierde.** Propuesta: sí, por esa partida. Le da
   peso a la elección y hace distinta la partida siguiente.
3. **Dónde va.** Propuesta: el libro con dos pestañas, sin botón nuevo.
