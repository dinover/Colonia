# Plan: que los aldeanos tengan vida propia

Hoy un aldeano es intercambiable: no tiene nombre, ni historia, ni nadie a
quien extrañar. La idea es que cada uno **recuerde lo que le pasó en esta
partida**, tenga familia y amigos, y que eso se note en cómo se siente.

> **Estado:** fases 1 a 3 hechas y probadas con el bot (28 días, misma
> cosecha y mismas muertes con la vida prendida y apagada; guardado y carga
> devuelven todo igual). La fase 4 queda para después de jugarlo.
>
> Lo que cambió al implementarlo: con afinidades siempre positivas nadie
> llegaba a rival, así que ahora pueden ser negativas (`SOCIAL.affinityMin`);
> el ánimo por amigos tiene tope (`moodFriendsCap`) porque en una aldea
> grande todos terminaban contentos; las amistades de un mismo amanecer se
> resumen en una línea del registro, y hay una discusión por día como mucho.
> Los globitos se dibujan por código (`render/bubbles.ts`): no hizo falta
> arte nuevo.
>
> **La despensa marca el clima** (`SOCIAL.food`), pedido después de la
> primera versión. Con `poco` o `hambre`, lo compartido une menos, la
> incompatibilidad (afinidad negativa) aleja, hay roces callados entre los que
> compartieron el día y peleas por las raciones: de ahí salen las
> rivalidades. Con la despensa bien, dos incompatibles solo no se hacen
> amigos. Con `lleno`, lo compartido une más, el rencor se pasa de a poco
> (`mend`, con histéresis en `peaceAt` para que no se peleen y amiguen
> cada día) y todos suman ánimo. Medido forzando el estado: 10 días de escasez
> dejaron 2 rivalidades y ánimo promedio 4; los 10 de abundancia que
> siguieron, las dos paces, 17 amistades y ánimo 40. Lo que no depende de la
> comida sigue pasando igual: heridos, culpas, duelos.

> **Hijos y tristeza**, pedidos después de jugarlo. Los hijos ahora aparecen: a
> los `SOCIAL.childGrowDays` días de anunciados se suman a la aldea, además de la
> gente que llega sola. Es la **única excepción a la regla 4**, decidida por el
> usuario: con la vida apagada la partida ya no da igual. La tristeza es un estado aparte del ánimo
> (`Person.grief`): a la muerte de alguien le pega a cada amigo con una chance y
> a cada familiar con otra más alta (`SOCIAL.grief`), y dura unos días. Todavía no
> cambia nada: para la fase 4 está `Society.isSad(id)`, que es donde la
> simulación tiene que preguntar.

Es un **experimento**: en esta etapa no cambia nada del juego. Nadie trabaja
más lento ni deja la guardia por estar triste. Primero hay que ver si las
historias que salen son interesantes. Recién si lo son se decide qué parte
afecta al juego (ver la fase 4).

---

## Reglas que no se negocian

1. **Todo empieza cuando empieza la aldea.** Nadie trae pasado inventado. Los
   dos primeros aldeanos no son hermanos ni pareja "porque sí": se conocen el
   día 1 y lo que tengan sale de lo que vivan juntos. El que llega después llega
   sin nada, y a partir de ahí se arma.
2. **Un recuerdo es algo que pasó en la simulación**, con día y con quiénes. No
   se generan recuerdos de relleno ni frases que no correspondan a un evento.
3. **Determinista con la semilla** cuando se pueda: con la misma partida
   jugada igual deberían salir las mismas relaciones. Las tiradas van por un
   `Rng` propio sembrado con la semilla de la partida, no por `Math.random`.
4. **No toca el balance** hasta la fase 4. Si algo del ánimo cambia un número
   del juego antes de esa fase, es un bug.
5. **Nada obliga a administrar aldeano por aldeano.** El jugador maneja la
   aldea entera (campos, prioridades, cuántos hacen guardia), no a cada uno.
   Por eso el ánimo no depende de qué tarea le tocó ni de cuánto tiempo lleva
   en ella: hacer siempre lo mismo, o muchas guardias seguidas, no pone mal a
   nadie. Lo que mueve el ánimo son cosas que le pasan a la aldea y a su gente.

## Arquitectura

Un módulo nuevo `src/sim/social.ts` con una clase `Society`, aparte de
`VillagerManager`. Los aldeanos no se enteran de su propia vida social: la
simulación de hoy sigue igual, y `Society` escucha eventos y lleva la cuenta.
Así se puede borrar entero sin tocar nada si el experimento no sirve.

- **Identidad estable.** Hoy un aldeano es un índice en un array y el hambre
  saca al último (`removeOne`). Hace falta un `id` numérico que no cambie
  (contador en `VillagerManager`, se guarda en la partida) y un nombre. Los
  nombres salen de una lista en `config.ts`, sin repetir mientras viva alguien
  con ese nombre.
- **Eventos.** `VillagerManager` emite eventos con el `id`: llegó, trabajó en
  tal campo, hizo guardia, peleó, cayó herido, se curó, murió (y de qué). Desde
  `GameScene` salen los de toda la aldea: oleada resistida, torreta nueva,
  campo nuevo, despensa llena, hambre, y si la guardia o la aldea crecieron o
  se achicaron en el día. `Society` los recibe por callback, igual que el resto
  de los sistemas (ver "Cómo encajan las piezas").
- **Recuerdos.** Cada aldeano guarda una lista corta de recuerdos
  `{ dia, tipo, con: id[], peso }`. Los de poco peso se olvidan con los días;
  los grandes (la muerte de alguien cercano, sobrevivir a la última oleada)
  quedan. Tope de 12 por aldeano para que el guardado no crezca sin límite.
- **Relaciones.** Un número de -100 a 100 por par que se conoce, más un tipo
  cuando cruza un umbral: conocido, amigo, pareja, rival. Sube por compartir
  turno de guardia, trabajar el mismo campo el mismo día, que el otro te haya
  salvado (estaba peleando cerca cuando no caíste). Baja por roces que no
  dependen del reparto de tareas: discutir por quién come cuando hay hambre,
  culparse por un herido de la misma ronda. El reparto lo hace el jugador, y
  no debería sembrar enemistades que él no eligió (ver la regla 5).
- **Familia.** Una pareja que dura varios días puede tener un hijo cuando la
  despensa está llena: ese es el único lugar donde el experimento rozaría el
  juego, así que en las fases 1 a 3 el hijo **se anuncia pero no aparece**.
  La familia es lo que le da peso a una muerte.
- **Ánimo.** Un número por aldeano que se recalcula al amanecer a partir de
  los recuerdos recientes: le baja que se haya muerto alguien cercano, sobre
  todo en la guardia; que la guardia no crezca mientras las oleadas sí; pasar
  hambre. Le sube resistir una oleada, que llegue gente nueva, que la aldea
  crezca, y tener amigos cerca. No entra en la cuenta qué tarea hace ni cuánto
  hace que la hace (regla 5).
- **Comentarios sobre lo que hace el jugador.** De vez en cuando un aldeano
  opina de una decisión: una torreta nueva ("ahora sí dormimos tranquilos"),
  un campo borrado con trigo adentro, subir o bajar la guardia antes de una
  oleada, la despensa llena, alguien que llegó. La frase sale de una lista por
  tipo de decisión en `config.ts`, y el tono lo da el ánimo de quien habla. No
  piden nada ni cambian nada: son color. Para que no sea un ruido constante,
  como mucho uno cada `SOCIAL.commentCooldownDays` días (propuesta: 1) y solo
  de las decisiones grandes, nunca de cada click.
- **Problemas entre ellos.** Cuando dos rivales coinciden mucho (mismo turno,
  mismo campo) se genera una discusión, que es un recuerdo para los dos y una
  línea en el registro. En el experimento no pasa nada más.

## Fases

### Fase 1 — Identidad y registro

- `id` y nombre por aldeano, guardados en la partida (subir `SAVE.version`).
- `Society` con los eventos y los recuerdos, sin relaciones todavía.
- Un **registro de la aldea** en el HUD: una lista desplegable, como la de
  prioridades, con lo que pasó día por día ("día 12: Tomasa cayó herida
  defendiendo el campo del río").
- Con la consola: `scene.society.of(id)` devuelve recuerdos y relaciones,
  para mirar las historias sin interfaz.

### Fase 2 — Relaciones, familia y ánimo

- Pares, umbrales y tipos de relación.
- Ánimo recalculado al amanecer.
- El registro suma lo social: "Ana y Bruno son amigos", "Ciro está de duelo
  por su hermana".

### Fase 3 — Que se vea en el mundo

- Click sobre un aldeano: ficha con nombre, ánimo, familia y sus 3 recuerdos
  más pesados.
- Un globito con un ícono encima del sprite (corazón, nube, rayo, signo de
  pregunta) **cada mucho**: cuando cambia el ánimo de verdad o hay una
  discusión, y aun así con un tope por aldea, no por aldeano (propuesta: un
  globito cada 40 segundos en toda la aldea, `SOCIAL.bubbleSeconds`). Tiene
  que sentirse como un detalle que se descubre, no como notificaciones. Pide
  arte nuevo: una tanda chica de íconos de 8x8.
- Los comentarios sobre decisiones del jugador salen como una línea corta en
  el mismo lugar que los avisos (`flash`), con el nombre de quien habla, y
  quedan en el registro. Si en la prueba molestan, se dejan solo en el
  registro.

### Fase 4 — Decidir si afecta al juego (fuera del experimento)

Solo si las fases 1 a 3 dejan historias que se disfrutan. Candidatos, de menos
a más invasivo: el ánimo cambia un poco la velocidad de trabajo; un aldeano
muy triste (`Society.isSad`) se niega a hacer guardia; los hijos se ven crecer;
una pareja no quiere que el otro haga guardia. Cada uno con su número en
`config.ts`, marcado `TUNE`, y medido con el bot antes de dejarlo.

## Cómo probarlo

- Bot acelerado (ver CLAUDE.md) corriendo 28 días con `Society` prendida:
  revisar que las relaciones no queden todas en "amigo" ni todas en "rival", y
  que la cantidad de recuerdos por aldeano no pase el tope.
- Contar globitos y comentarios en esa partida: si salen más de unos pocos por
  día de juego, los topes están mal.
- Guardar y cargar a mitad de partida: los nombres, recuerdos y relaciones
  tienen que volver iguales.
- Medir que el balance no cambió: la misma semilla con `Society` y sin ella
  tiene que dar la misma cosecha y las mismas muertes en las fases 1 a 3.
