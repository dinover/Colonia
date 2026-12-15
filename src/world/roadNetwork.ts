/**
 * Caminos trazados por el jugador.
 *
 * Un camino es un trazo: lo que se dibujó de una vez, que es también lo que se
 * borra de una vez. Borrar por tile obligaría a hacer un click por baldosa, y
 * borrar todo lo conectado se llevaría puesta la red entera de la aldea.
 *
 * Dos trazos pueden cruzarse o pisarse (así se arman los cruces), y por eso se
 * cuenta por tile cuántos trazos pasan: el tile deja de ser camino recién
 * cuando se borra el último que lo usa.
 */

import { BIOME, ROAD } from '../config';
import { inBounds, type World } from './worldgen';
import { tileX, tileY, type TileCheck } from './areas';

export class RoadNetwork {
  /** Cuántos trazos pasan por cada tile: mayor que cero es camino. */
  readonly count: Uint16Array;

  /** Trazos por id, en el orden en que se hicieron. */
  private readonly strokes = new Map<number, number[]>();
  private readonly world: World;
  private readonly revealed: Uint8Array;
  private readonly isField: (tile: number) => boolean;
  private nextId = 1;

  constructor(world: World, revealed: Uint8Array, isField: (tile: number) => boolean) {
    this.world = world;
    this.revealed = revealed;
    this.isField = isField;
    this.count = new Uint16Array(world.biome.length);
  }

  /** Los trazos en el orden en que se hicieron, para el guardado. */
  strokeList(): number[][] {
    return [...this.strokes.values()];
  }

  has(tile: number): boolean {
    return this.count[tile] > 0;
  }

  /** Evalúa un trazo sin modificar nada. Pasar por camino que ya existe está bien. */
  evaluate(tiles: ReadonlySet<number>): TileCheck {
    const list = [...tiles];
    const fail = (reason: string): TileCheck => ({ ok: false, reason, tiles: list });

    if (list.length > ROAD.maxTiles) return fail('el camino es muy largo');
    for (const t of list) {
      const problem = this.tileProblem(t);
      if (problem) return fail(problem);
    }
    return { ok: true, tiles: list };
  }

  private tileProblem(t: number): string | null {
    if (!inBounds(tileX(t), tileY(t))) return 'el camino se sale del mapa';
    if (!this.revealed[t]) return 'no podés trazar caminos sin explorar';
    // Hasta que haya puentes: el río lo cruzan los enemigos, no los aldeanos.
    if (this.world.biome[t] === BIOME.rio) return 'el camino no puede cruzar el río';
    if (this.world.blocked[t]) return 'el camino choca con una construcción';
    if (this.isField(t)) return 'el camino pisa un campo';
    return null;
  }

  /** Registra un trazo ya validado. Devuelve los tiles que recién ahora son camino. */
  commit(check: TileCheck & { ok: true }): number[] {
    this.strokes.set(this.nextId++, check.tiles);
    const added: number[] = [];
    for (const t of check.tiles) {
      if (this.count[t] === 0) added.push(t);
      this.count[t]++;
    }
    return added;
  }

  /**
   * El trazo más nuevo que pasa por el tile, o null. Es el que se borra
   * primero: casi siempre el que se quiere sacar es el último que se hizo.
   */
  strokeAt(tile: number): number | null {
    let found: number | null = null;
    for (const [id, tiles] of this.strokes) {
      if (tiles.includes(tile)) found = id;
    }
    return found;
  }

  /** Saca un trazo y devuelve los tiles que dejaron de ser camino. */
  remove(id: number): number[] {
    const tiles = this.strokes.get(id);
    if (!tiles) return [];
    this.strokes.delete(id);

    const freed: number[] = [];
    for (const t of tiles) {
      this.count[t]--;
      if (this.count[t] === 0) freed.push(t);
    }
    return freed;
  }
}
