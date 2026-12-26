# Pedido a Claude Design: tanda 8, el HUD nuevo

La barra única de abajo resolvió el desorden de paneles, pero quedó con mucho
texto, poco dibujo y todo apretado en dos renglones (`captura-hud-actual.jpg`).
Este pedido la rehace con una sola regla: **arriba el dibujo, abajo el número**,
y las palabras pasan a carteles de ayuda.

**Adjuntar** (y fijarse que lleguen: en las tandas 6 y 7 no llegaron, por eso el
pedido repite los colores y las medidas):
- `captura-hud-actual.jpg` y `captura-hud-cajon.jpg`, al lado de este archivo
- `public/assets/ui-panel.png`, `ui-boton.png`, `ui-iconos.png`
- `public/assets/building-cabin.png`, `building-turret.png`, `unit-villager.png`,
  `unit-guard.png` y `terrain-camino.png`
- `public/assets/fonts/PressStart2P.ttf`

**Al recibirlo** (esto es para el código, no va en el pedido):
- Rehacer las zonas de `UiScene` en un solo renglón. La barra pasa a medir 120 px.
- Los carteles aparecen **al segundo** de dejar el mouse quieto encima, y al
  instante si ya había uno abierto y se pasa al botón de al lado. Se van al
  salir, al apretar o al abrir un cajón. Demora en `config.ts`.
- La leyenda "la aldea está en calma / bulliciosa" se muda al cartel del
  emblema. La regla de cuántos vienen sigue sin mostrarse.
- La ayuda fija de arriba de la barra se va: queda solo unos segundos al cambiar
  de modo. Los avisos (`flash`) quedan.
- Los trabajos sin tomar pasan al botón de prioridades; campos y tiles, al
  cartel de cultivo; heridos y descansando, a marcas sobre los aldeanos.
- Si no entra en una ventana angosta, partir en dos barras o achicar, como hoy.

Copiar desde acá abajo:

---

Pixelart para **Colonia**, octava tanda: **rediseño del HUD**. Colonia es un
gestor de aldea visto de arriba: se marcan campos, los aldeanos los trabajan y
de noche hay que aguantar invasiones. La interfaz tiene que parecer hecha por
esa aldea: madera, bronce, fuego y pergamino. Adjunto capturas del HUD actual y
arte del juego como referencia de estilo.

## El problema

El HUD es una barra a lo ancho, abajo de todo. Hoy:

- **Tiene demasiado texto**: ORO, ALDEANOS, COMIDA, CABAÑA, GUARDIAS, "1 campo ·
  30 tiles · 0 trabajos sin tomar". Son rótulos que el dibujo ya debería decir.
- **Está apretada**: dos o tres renglones de letra de distintos tamaños, uno
  arriba del otro.
- **No se entiende de un vistazo**: todo pesa igual, y los botones son madera
  lisa con letras y un ícono chico.

## La idea

**Una sola fila de piezas grandes, y todas con la misma forma: arriba el dibujo,
abajo el número.** El dibujo dice qué es; el número, cuánto hay o cuánto cuesta.
Si no hay nada que contar, abajo no va nada. No hay rótulos.

Las palabras viven en **carteles de ayuda** que aparecen cuando el mouse queda
un segundo quieto sobre una pieza. Ahí van el nombre, qué hace y la tecla.

Leída de izquierda a derecha, la barra cuenta la partida:
**lo que tengo → lo que hago → lo que se viene.**

```
+----------------------+--------------------------------+------------------------------+----+
| [$]  [ald] [com] [+] | [cul] [cam] [tor] [bor] [P][R] | (  cielo  ) [!] [cab] -[esc]+ | II |
| 547    8   180  $60  |             $150          12   |    1/28          ====   4/8  | <) |
+----------------------+--------------------------------+------------------------------+----+
        TENGO                       HAGO                          SE VIENE
```

### Lo que tengo
- **Oro** y el número.
- **Aldeanos** y el número. Si hay heridos o gente descansando, una marca chica
  sobre el dibujo.
- **Comida** y el número. El dibujo cambia según cómo está la despensa: vacía,
  poca, bien o llena. Tiene que entenderse sin mirar el número ni el color.
- **Sumar un aldeano**: es un botón, con el precio en una etiqueta colgada.

### Lo que hago
- Cuatro **órdenes**: marcar un campo, trazar un camino, poner una torreta (con
  precio) y borrar. Una queda siempre elegida: es la herramienta que uno tiene en
  la mano, y tiene que ser lo que más resalta de la barra.
- Dos botones que abren un cajón hacia arriba: **prioridades** (qué hacen
  primero los aldeanos; abajo, cuántos trabajos esperan) y **registro** (la
  historia de la aldea; con una marca si hay algo nuevo). Son de otra familia:
  separados un poco más de las órdenes.

### Lo que se viene
- **El cielo**: una ventana donde el sol cruza de izquierda a derecha durante el
  día y la luna durante la noche. Reemplaza al reloj: se ve cuánto falta sin leer
  segundos. Abajo, qué noche es: "1/28".
- **El ánimo de la aldea**: un emblema que dice si esta noche la aldea está en
  calma o bulliciosa (vienen a atacar), y otro para cuando los enemigos ya están
  en el mapa, con cuántos son. Es el aviso más importante del juego: calma y
  peligro tienen que tener **siluetas distintas**, no solo otro color.
- **La cabaña**, con su barra de vida abajo. Si cae, se pierde. El dibujo se va
  rompiendo.
- **Guardias de noche**: un escudo con "4/8" y un botón de menos y uno de más.
- En la punta, chicos y uno arriba del otro: **pausa** y **sonido**.

## Medidas

El juego dibuja la interfaz **a escala x2**: cada píxel de textura ocupa 2x2 de
pantalla. Todas las medidas de acá son en píxeles de textura.

- La barra mide **60 de alto** y entre 630 y 950 de ancho (ventanas de 1280 a
  1920). Tiene que entrar completa en 630 y verse cómoda en 710 (1440).
- De arriba a abajo: 8 de borde y aire, 32 para el dibujo, 3 de aire, 12 para el
  número, 5 de borde.
- Botones de 32x32, íconos de 24x24.
- Los textos los escribe el juego con Press Start 2P, a 8 o 6 píxeles de textura
  de alto. **No dibujar números ni letras** dentro de las piezas.

## Qué entregar (nombres exactos)

1. **ui-barra.png** (64x60): el cuerpo de la barra. Los 16 de la izquierda son la
   punta izquierda, los 32 del medio **se repiten** a lo ancho y los 16 de la
   derecha son la punta derecha. Tablones oscuros con veta y algún clavo, listón
   de bronce arriba, herrajes en las puntas. El medio se puede cortar en
   cualquier columna, así que tiene que empalmar siempre. Donde van los
   números, oscuro y tranquilo.
2. **ui-poste.png** (8x60): el separador entre zonas, un poste o una soga con
   nudo. Transparente alrededor.
3. **ui-orden.png** (128x32, 4 cuadros de 32x32): el botón cuadrado. No se estira,
   así que puede tener detalle de verdad.
   - normal: una placa de madera con relieve;
   - encima: la misma, más clara y cálida;
   - elegido: iluminado, marco de oro, como recién sacado del fuego;
   - apagado: gris y hundido, no alcanza la plata.
   El centro de 24x24 queda libre para el ícono.
4. **ui-iconos-grandes.png** (120x96, 5 columnas y 4 filas de 24x24), en orden
   por filas:
   1. oro: una pila de monedas o un cofre chico
   2. aldeanos: cabeza y hombros con sombrero de paja, como en el juego
   3. comida vacía: el recipiente vacío
   4. comida poca: el mismo, con algo en el fondo
   5. comida bien: el mismo, casi lleno de trigo
   6. comida llena: el mismo, desbordando
   7. sumar aldeano: el aldeano con un signo más
   8. cultivo: surcos con brotes, o un surco y espigas
   9. camino: un tramo de tierra que se aleja en curva
   10. torreta: la de la ballesta, de frente
   11. borrar: una pala levantando tierra
   12. prioridades: una lista de tareas en una tablilla, con marcas
   13. registro: un libro abierto con pluma
   14. guardias: escudo con lanza
   15. cabaña entera
   16. cabaña dañada: agujeros en el techo
   17. cabaña en ruinas: medio caída y con fuego
   18. aldea en calma: por ejemplo, un farol tranquilo o humo de chimenea
   19. aldea bulliciosa: por ejemplo, una campana o un cuerno sonando
   20. enemigos en el mapa: dos ojos rojos o armas cruzadas
5. **ui-cielo.png** (224x32, 4 cuadros de 56x32): el fondo del cielo al
   amanecer, de día, al atardecer y de noche con estrellas. Sin sol ni luna.
6. **ui-cielo-marco.png** (56x32): va encima del cielo. Marco de madera y bronce,
   con unas lomas o techos en silueta abajo, por detrás de los cuales salen y se
   esconden los astros. El resto, transparente.
7. **ui-astros.png** (24x12, 2 cuadros de 12x12): sol y luna. El juego los mueve
   en arco, del borde izquierdo al derecho.
8. **ui-vida.png** (32x6): el marco de la vida de la cabaña, con el interior de
   30x4 transparente. El juego lo rellena de verde, amarillo o rojo.
9. **ui-etiqueta.png** (32x12, 2 cuadros de 16x12): la etiqueta de precio
   colgada, como **nine-slice de borde 4** con centro liso. Normal y "no
   alcanza".
10. **ui-iconos-chicos.png** (80x16, 5 cuadros de 16x16): limpiar (una hoz),
    arar (una azada), sembrar (una mano o una bolsa con semillas), cosechar (una
    guadaña con espigas) y pausa. Los cuatro primeros son las filas del cajón de
    prioridades.
11. **ui-marcas.png** (24x8, 3 cuadros de 8x8): herido (venda), descansando
    (zzz o luna) y novedad (un sello o un punto de lacre).
12. **ui-ayuda.png** (16x16): el cartel de ayuda, **nine-slice de borde 4** con
    centro liso. De pergamino claro, para que no se confunda con la barra. Lleva
    texto oscuro (`#2b2320`).
13. **ui-ayuda-punta.png** (10x6): la punta del cartel, hacia abajo, que lo une a
    su botón. Tiene que empalmar con el borde de abajo del cartel.
14. **ui-tecla.png** (12x12): una tecla, **nine-slice de borde 4** con centro
    liso. Va dentro del cartel, con la letra del atajo.

Siguen como están: `ui-panel.png` (los cajones), `ui-boton.png` (los botones
chicos: menos, más, pausa, sonido y los niveles 1, 2 y 3) y los cuadros de sonido
de `ui-iconos.png`.

## Los carteles de ayuda

Todos iguales: nombre arriba, una línea corta abajo y la tecla a la derecha del
nombre. Estos son los textos, para que la maqueta use los de verdad:

| Pieza | Nombre | Qué dice | Tecla |
|---|---|---|---|
| Oro | Oro | Sale del trabajo en los campos. Con él sumás gente y torretas. | |
| Aldeanos | 8 aldeanos | 1 herido y 3 descansan. | |
| Comida | Despensa bien | Alcanza para 4 días. | |
| Sumar | Sumar un aldeano | Trabaja de día y puede hacer guardia. | C |
| Cultivo | Campo | Arrastrá un rectángulo en el mapa. | A |
| Camino | Camino | Arrastrá para trazarlo. Por ahí van más rápido. | R |
| Torreta | Torreta | Dispara de noche, con un guardia adentro. | T |
| Borrar | Borrar | Click en un campo o un camino. | B |
| Prioridades | Prioridades | Qué hacen primero. 12 trabajos esperan. | P |
| Registro | Registro | Lo que fue pasando en la aldea. | L |
| Cielo | Noche 1 de 28 | Faltan 65 segundos para que oscurezca. | |
| Ánimo | La aldea está bulliciosa | Esta noche puede haber visitas. | |
| Cabaña | Cabaña | 100 %. Si cae, se pierde la aldea. | |
| Guardias | 4 guardias de 8 | Salen de noche y al otro día descansan. | - + |

## Estilo

- Mismo mundo que el arte del juego: contornos en un tono oscuro del mismo
  color, nunca negro puro; tres valores por material como mínimo; luz de arriba.
- **Más detalle, pero con jerarquía.** Lo que se aprieta tiene relieve; lo que
  solo informa va apoyado en la madera, sin placa. Así se distinguen sin probar.
- El oro queda para lo elegido y el rojo para el peligro. Nada más los usa como
  color principal.
- Que cada ícono se reconozca por la silueta, sin color y a tamaño real.
- Colores de la interfaz actual: centro del panel `#1d1613`, bisel claro
  `#6e5338`, bisel oscuro `#2e221b`, bronce `#b88a48`, texto pergamino
  `#f2e6cc`, oro `#f0c45c`, bien `#9fd27a`, mal `#e8735f`, noche `#9cc0e8`.
- Fondo transparente, sin antialiasing ni píxeles semitransparentes, sin espacio
  entre cuadros, tamaños exactos.

## Maqueta y comprobación

Armar la barra completa **con estas piezas**, a escala x2 y sobre una captura
del juego si llegó, en cuatro momentos:

1. De día, en calma, con el campo elegido, a 1440 de ancho.
2. De día, bulliciosa, poca comida, sin plata para la torreta, a 1280 de ancho.
3. De noche, 5 enemigos en el mapa, la cabaña dañada y un herido.
4. Con el cartel de la torreta abierto, y al lado el cajón de prioridades: cuatro
   filas con ícono, niveles 1, 2 y 3 y cuántos esperan.

Antes de mandar:
- Mirar la maqueta 1 tres segundos y sin leer nada: ¿se entiende cuánto hay, qué
  herramienta está elegida y si hay peligro esta noche?
- Pasarla a grises: calma y peligro, y elegido y normal, se siguen distinguiendo.
- Estirar los nine-slice y repetir el medio de la barra: sin costuras.
- Que entre en 1280 sin que las piezas se toquen. Si no entra, decime qué sacarías.

Si al armarla ves un orden o una pieza que se entienda mejor, entregá igual esta
versión y proponé la otra aparte.

Entregar en un .zip con los 14 PNG y un `manifest-fragment.json` con una entrada
por archivo (frameW, frameH, cols, rows, los nombres de los cuadros en orden, y
el borde de los nine-slice).
