/**
 * Elección de pieza de camino según los vecinos.
 *
 * `terrain-camino` trae cuatro piezas en una sola rotación (recta horizontal,
 * codo, cruce y punta), así que las cuatro orientaciones de cada una salen de
 * rotar el tile. Phaser respeta `tile.rotation` en ambos renderers y pivotea en
 * el centro del tile, que es justo lo que hace falta acá.
 */

/** Bits de vecindad, en el orden en que rotan (N -> E -> S -> O). */
export const DIR = { n: 1, e: 2, s: 4, w: 8 } as const;

/** Frames dentro de `terrain-camino`, en el orden del manifest. */
const FRAME = { straight: 0, corner: 1, cross: 2, end: 3 } as const;

export interface RoadPiece {
  frame: number;
  /** Rotación en radianes, siempre múltiplo de 90°. */
  rotation: number;
}

const QUARTER = Math.PI / 2;

/**
 * Pieza y rotación para un tile de camino, dada la máscara de vecinos que
 * también son camino.
 *
 * Las orientaciones base de los assets son: recta este-oeste, codo este-sur y
 * punta hacia el norte. Cada cuarto de vuelta en sentido horario corre las
 * conexiones N->E->S->O.
 */
export function roadPiece(mask: number): RoadPiece {
  const piece = (frame: number, quarters: number): RoadPiece => ({
    frame,
    rotation: quarters * QUARTER,
  });

  switch (mask) {
    case DIR.e | DIR.w:
      return piece(FRAME.straight, 0);
    case DIR.n | DIR.s:
      return piece(FRAME.straight, 1);

    case DIR.e | DIR.s:
      return piece(FRAME.corner, 0);
    case DIR.s | DIR.w:
      return piece(FRAME.corner, 1);
    case DIR.w | DIR.n:
      return piece(FRAME.corner, 2);
    case DIR.n | DIR.e:
      return piece(FRAME.corner, 3);

    // Puntas: un solo vecino, o ninguno (tile suelto).
    case DIR.n:
      return piece(FRAME.end, 0);
    case DIR.e:
      return piece(FRAME.end, 1);
    case DIR.s:
      return piece(FRAME.end, 2);
    case DIR.w:
      return piece(FRAME.end, 3);
    case 0:
      return piece(FRAME.end, 0);

    // Tres o cuatro vecinos. Cuando dos áreas quedan pegadas se forma una banda
    // de camino de dos tiles de ancho donde todos los tiles caen en este caso,
    // así que el cruce tiene que cubrir el tile entero de tierra. El de la v1 no
    // lo hacía (tenía pasto en las esquinas y la banda parecía una escalera) y
    // acá se usaba la recta; el de la tanda 3 sí, y ya se puede usar el cruce.
    default:
      return piece(FRAME.cross, 0);
  }
}
