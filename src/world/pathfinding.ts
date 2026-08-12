/**
 * A* sobre la grilla de tiles.
 *
 * El mapa tiene 102400 tiles, así que reservar un array del tamaño del mapa por
 * cada búsqueda sería carísimo con varios aldeanos pidiendo camino. En vez de
 * eso los nodos visitados van en mapas dispersos y la búsqueda corta a los
 * `maxNodes` nodos: un aldeano que no encuentra camino en ese presupuesto se
 * queda quieto un rato y vuelve a intentar, que es preferible a congelar el
 * frame recorriendo medio mapa.
 */

import { MAP_W } from '../config';
import { idx, inBounds } from './worldgen';

export interface PathQuery {
  /** ¿Se puede pisar este tile? */
  walkable: (tile: number) => boolean;
  /** Costo de entrar al tile. 1 es terreno normal; menos es más rápido. */
  cost: (tile: number) => number;
}

/** Cola de prioridad mínima. Lo justo para el open set del A*. */
class MinHeap {
  private readonly tiles: number[] = [];
  private readonly scores: number[] = [];

  get size(): number {
    return this.tiles.length;
  }

  push(tile: number, score: number): void {
    this.tiles.push(tile);
    this.scores.push(score);

    let i = this.tiles.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.scores[parent] <= this.scores[i]) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): number {
    const top = this.tiles[0];
    const lastTile = this.tiles.pop()!;
    const lastScore = this.scores.pop()!;

    if (this.tiles.length > 0) {
      this.tiles[0] = lastTile;
      this.scores[0] = lastScore;

      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let best = i;
        if (left < this.tiles.length && this.scores[left] < this.scores[best]) best = left;
        if (right < this.tiles.length && this.scores[right] < this.scores[best]) best = right;
        if (best === i) break;
        this.swap(i, best);
        i = best;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    [this.tiles[a], this.tiles[b]] = [this.tiles[b], this.tiles[a]];
    [this.scores[a], this.scores[b]] = [this.scores[b], this.scores[a]];
  }
}

const manhattan = (a: number, b: number): number =>
  Math.abs((a % MAP_W) - (b % MAP_W)) +
  Math.abs(Math.floor(a / MAP_W) - Math.floor(b / MAP_W));

/**
 * Camino de `start` a `goal`, sin incluir `start`.
 *
 * Devuelve null si no hay camino o si la búsqueda se pasó del presupuesto. El
 * tile de destino se prueba aunque no sea caminable: así un aldeano puede ir a
 * cosechar a un tile que él mismo va a ocupar.
 */
export function findPath(
  start: number,
  goal: number,
  query: PathQuery,
  maxNodes = 4000,
): number[] | null {
  if (start === goal) return [];

  const open = new MinHeap();
  const cameFrom = new Map<number, number>();
  const bestCost = new Map<number, number>();

  open.push(start, manhattan(start, goal));
  bestCost.set(start, 0);

  let explored = 0;
  while (open.size > 0) {
    const current = open.pop();
    if (current === goal) return rebuild(cameFrom, start, goal);

    if (++explored > maxNodes) return null;

    const x = current % MAP_W;
    const y = Math.floor(current / MAP_W);
    const soFar = bestCost.get(current)!;

    for (const [nx, ny] of [
      [x, y - 1],
      [x + 1, y],
      [x, y + 1],
      [x - 1, y],
    ]) {
      if (!inBounds(nx, ny)) continue;
      const next = idx(nx, ny);
      // El destino se acepta siempre; los intermedios tienen que ser pisables.
      if (next !== goal && !query.walkable(next)) continue;

      const cost = soFar + query.cost(next);
      const known = bestCost.get(next);
      if (known !== undefined && known <= cost) continue;

      bestCost.set(next, cost);
      cameFrom.set(next, current);
      open.push(next, cost + manhattan(next, goal));
    }
  }

  return null;
}

/**
 * Camino al tile pisable más cercano que cumpla `matches`, sin incluir `start`.
 *
 * Es una búsqueda por anchura, no un A*: acá no se sabe adónde se va, se busca
 * lo primero que sirva. Lo usan los aldeanos ociosos para ir al borde de lo
 * explorado, que es simplemente el tile pisable más cercano todavía con niebla.
 */
export function findNearestMatching(
  start: number,
  query: PathQuery,
  matches: (tile: number) => boolean,
  maxNodes = 3000,
): number[] | null {
  const cameFrom = new Map<number, number>();
  const seen = new Set<number>([start]);
  const queue: number[] = [start];

  let head = 0;
  let explored = 0;
  while (head < queue.length) {
    const current = queue[head++];
    if (current !== start && matches(current)) return rebuild(cameFrom, start, current);
    if (++explored > maxNodes) return null;

    const x = current % MAP_W;
    const y = Math.floor(current / MAP_W);

    for (const [nx, ny] of [
      [x, y - 1],
      [x + 1, y],
      [x, y + 1],
      [x - 1, y],
    ]) {
      if (!inBounds(nx, ny)) continue;
      const next = idx(nx, ny);
      if (seen.has(next) || !query.walkable(next)) continue;
      seen.add(next);
      cameFrom.set(next, current);
      queue.push(next);
    }
  }

  return null;
}

function rebuild(cameFrom: Map<number, number>, start: number, goal: number): number[] {
  const path: number[] = [];
  let node = goal;
  while (node !== start) {
    path.push(node);
    const previous = cameFrom.get(node);
    if (previous === undefined) break;
    node = previous;
  }
  return path.reverse();
}
