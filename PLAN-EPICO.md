# Plan: cerrar Colonia y que se sienta épico

La idea de fondo: **lo épico sale más del "game feel" que de los sprites.** Un
golpe con temblor de cámara, un virote que se ve volar, un cuerno que anuncia la
oleada y una noche que de verdad da miedo se sienten épicos incluso con el arte
de hoy. Por eso el plan arranca por lo que se puede hacer en código, y el arte
nuevo va en paralelo y se enchufa al final sin romper nada.

Para "cerrar" el juego también falta algo que hoy no existe: **se puede perder
pero no se puede ganar**, y al perder la pantalla se queda congelada.

---

> **Estado:** fases 1 a 4 hechas y verificadas en el navegador. Del arte queda
> el autotiling de los bordes entre biomas. Lo que cambió respecto de lo planeado: la victoria es
> en la noche 28 y no en la 40 (primera oleada en la 10), y el balance se midió
> con un bot que juega acelerado, no con partidas a mano.

## Fase 1 — Que el juego tenga principio y fin (código)

Sin esto no está completo, por más lindo que se vea.

1. **Pantalla de título**: nombre, semilla editable, "empezar". Escena nueva
   `TitleScene`, antes de `GameScene`.
2. **Condición de victoria**: sobrevivir hasta la noche N (propuesta: 40) con
   una **oleada final** más grande y un **jefe** (un enemigo con más vida, más
   lento, que pega a la cabaña fuerte). Números en `config.ts` con `TUNE`.
3. **Pantallas de fin**: derrota y victoria con resumen (días, cosechas,
   enemigos abatidos, aldeanos perdidos) y botón de reiniciar / misma semilla.
4. **Barra de vida de la cabaña** visible en el HUD, que hoy no se ve hasta que
   ya es tarde.
5. **Pasada de balance**: la deuda más grande del README. Jugar 2 o 3 partidas
   completas y tunear `config.ts` (la comida sobra, la plata escasea).

## Fase 2 — Game feel sin arte nuevo (código)

El salto más grande por esfuerzo. Todo con el arte actual.

- **Proyectiles visibles**: hoy la torreta pega instantáneo y no se ve de dónde
  vino el golpe. Un virote que vuela con estela, y el impacto al llegar.
- **Temblor de cámara** cuando golpean la cabaña y cuando cae el jefe.
- **Flash blanco** de 1-2 frames en la unidad que recibe un golpe, y un
  pequeño empujón hacia atrás.
- **Muerte del enemigo**: se disuelve en humo en vez de desaparecer.
- **Anuncio de oleada**: banner grande ("LA NOCHE 20 · SE ACERCAN"), el cielo se
  pone rojizo, la cámara viaja un segundo hacia por donde vienen.
- **Ojos que brillan en la niebla**: los enemigos se ven antes de salir de la
  oscuridad, como dos puntitos rojos. Da miedo gratis.
- **Noche de verdad**: hoy es un oscurecido azul parejo y las antorchas suman
  luz encima. Pasar a una máscara de luz (RenderTexture que "recorta" la
  oscuridad) para que fuera de las antorchas casi no se vea nada.
- **Partículas**: brasas que suben de las antorchas y las torretas encendidas,
  polvo al caminar por el camino, humo de la chimenea de la cabaña, luciérnagas
  de noche en el pasto.
- **Transiciones**: atardecer y amanecer graduales en vez de un corte.

## Fase 3 — Sonido (código + archivos CC0)

> **Hecha**, con un cambio: la música también se genera por código en vez de
> venir de packs CC0. Así el juego sigue sin archivos de audio ni licencias, y
> la música de oleada se suma arriba de la de noche en vez de cortarla. Los
> efectos no usan ZzFX sino un sintetizador propio de pocas primitivas
> (`audio/sound.ts`), que además ubica cada sonido según la cámara.

Hoy el juego **no tiene audio**, y es lo que más lo hace sentir "básico".

- **Efectos generados por código** (ZzFX, un generador de ~1 KB): golpe, disparo
  de torreta, cosecha, compra, aldeano herido, cuerno de oleada. Sin archivos ni
  licencias.
- **Música**: un loop tranquilo de día y uno tenso de noche, con fundido entre
  los dos. De packs CC0 (por ejemplo los de OpenGameArt o Kenney) que elijas
  vos; yo los integro.
- Botón de silencio en el HUD.

## Fase 4 — Arte nuevo (Claude Design, en paralelo)

`PROMPT-ASSETS.md` ya tiene el pedido completo y el contrato técnico (nombres de
archivo, 16x16, layout de frames, footprints). Lo que propongo es ir por tandas,
en este orden de impacto:

1. ~~**Unidades**: guardia con espada y escudo, enemigo, aldeano, con 4 frames de
   caminata por dirección. Es lo que más se mira.~~ Hecho: pedido en
   `PROMPT-ASSETS-TANDA-1.md`, probado de día y de noche.
2. ~~**Cabaña y torreta** en vista cenital, con la variante de torreta
   encendida.~~ Hecho: pedido en `PROMPT-ASSETS-TANDA-2.md`. La luz de la
   torreta sale del brasero (`BRAZIER` en `sim/turrets.ts`).
3. ~~**Antorcha, halo de luz y virote** (hoy se dibujan por código).~~ Hecho
   después del terreno: pedido en `PROMPT-ASSETS-TANDA-4.md`, con el impacto,
   la barra de vida y el relleno de áreas. Los halos quedaron en código.
4. ~~**Terreno**: camino consistente, río neutro, niebla seamless.~~ Hecho
   antes que el punto 3, porque el suelo era lo que más desentonaba: pedido en
   `PROMPT-ASSETS-TANDA-3.md`, con trigo y props incluidos.
5. **Autotiling** de bordes entre biomas (lo más trabajoso, lo último).

Cada tanda: la pedís (o la pido yo, ver abajo), se bajan los PNG a
`public/assets`, yo chequeo tamaños y frames contra `manifest.json` y
`render/tileset.ts`, y lo pruebo de día y de noche en el juego.

## Orden recomendado

Fase 1 y 2 primero, acá: no dependen del arte y cada una se puede probar en el
navegador. La Fase 4 corre en paralelo en Claude Design mientras tanto. La 3
puede ir en cualquier momento. Al final, una partida completa de punta a punta
con la semilla `DEMO-0001` como prueba de cierre.
