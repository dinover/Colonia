/**
 * Campo de distancias hasta un tile.
 *
 * Los enemigos vienen del borde del mapa hasta la cabaña, 60 tiles o más. Pedir
 * un A* por enemigo para ese viaje es caro y encima falla: el río corta el mapa
 * de lado a lado, así que media isla no tiene camino y el A* se gasta todo el
 * presupuesto para terminar devolviendo null.
 *
 * En vez de eso se recorre el mapa una sola vez por anchura desde la cabaña y se
 * guarda a cuántos pasos quedó cada tile. Con eso, moverse hacia la aldea es
 * mirar los vecinos y elegir uno de número más chico, y saber si un tile
 * es alcanzable es mirar si tiene número. El campo no cambia mientras no cambien
 * las construcciones, así que se calcula al empezar y listo.
 */

import { MAP_H, MAP_W } from '../config';
import { idx, inBounds } from './worldgen';

/** Tile sin camino hasta el origen. */
const UNREACHABLE = -1;

export class FlowField {
  /** Pasos hasta el origen por tile, o UNREACHABLE. */
  private readonly distance: Int32Array;

  private readonly source: number;

  constructor(source: number, walkable: (tile: number) => boolean) {
    this.distance = new Int32Array(MAP_W * MAP_H).fill(UNREACHABLE);
    this.distance[source] = 0;
    this.source = source;

    const queue = new Int32Array(MAP_W * MAP_H);
    queue[0] = source;
    let head = 0;
    let tail = 1;

    while (head < tail) {
      const current = queue[head++];
      const x = current % MAP_W;
      const y = Math.floor(current / MAP_W);
      const next = this.distance[current] + 1;

      for (const [nx, ny] of [
        [x, y - 1],
        [x + 1, y],
        [x, y + 1],
        [x - 1, y],
      ]) {
        if (!inBounds(nx, ny)) continue;
        const neighbour = idx(nx, ny);
        if (this.distance[neighbour] !== UNREACHABLE) continue;
        if (!walkable(neighbour)) continue;

        this.distance[neighbour] = next;
        queue[tail++] = neighbour;
      }
    }
  }

  /** ¿Se puede llegar desde acá hasta el origen? */
  reachable(tile: number): boolean {
    return this.distance[tile] !== UNREACHABLE;
  }

  /** A cuántos pasos quedó el tile, o -1 si no se llega. */
  stepsFrom(tile: number): number {
    return this.distance[tile];
  }

  /**
   * Tile por el que hay que seguir para acercarse al origen, pegado a la línea
   * recta que va desde `from`.
   *
   * En campo abierto hay muchos caminos igual de cortos. Eligiendo siempre el
   * primer vecino que servía, todos doblaban en el mismo lugar y terminaban en
   * la misma fila; así cada uno entra por el lado del que vino. También corta en
   * diagonal si las dos esquinas están libres, para no caminar en escalerita.
   *
   * Devuelve el mismo tile si ya está en el origen, y -1 si no hay camino.
   */
  next(tile: number, from: number): number {
    const here = this.distance[tile];
    if (here === UNREACHABLE) return -1;
    if (here === 0) return tile;

    const x = tile % MAP_W;
    const y = Math.floor(tile / MAP_W);
    const lineX = (this.source % MAP_W) - (from % MAP_W);
    const lineY = Math.floor(this.source / MAP_W) - Math.floor(from / MAP_W);

    let best = -1;
    let bestDrift = Infinity;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const steps = Math.abs(dx) + Math.abs(dy);
        if (steps === 0 || this.at(x + dx, y + dy) !== here - steps) continue;
        if (steps === 2 && (this.at(x + dx, y) !== here - 1 || this.at(x, y + dy) !== here - 1)) continue;

        // Cuánto se aparta de la línea; sin dividir por su largo, que es fijo.
        const drift = Math.abs(
          lineX * (y + dy - Math.floor(from / MAP_W)) - lineY * (x + dx - (from % MAP_W)),
        );
        if (drift >= bestDrift) continue;
        bestDrift = drift;
        best = idx(x + dx, y + dy);
      }
    }
    return best;
  }

  private at(x: number, y: number): number {
    return inBounds(x, y) ? this.distance[idx(x, y)] : UNREACHABLE;
  }
}
