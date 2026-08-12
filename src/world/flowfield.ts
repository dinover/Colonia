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
 * mirar los cuatro vecinos y elegir el de número más chico, y saber si un tile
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

  constructor(source: number, walkable: (tile: number) => boolean) {
    this.distance = new Int32Array(MAP_W * MAP_H).fill(UNREACHABLE);
    this.distance[source] = 0;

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
   * Vecino por el que hay que seguir para acercarse al origen.
   *
   * Devuelve el mismo tile si ya está en el origen, y -1 si no hay camino.
   */
  next(tile: number): number {
    const here = this.distance[tile];
    if (here === UNREACHABLE) return -1;
    if (here === 0) return tile;

    const x = tile % MAP_W;
    const y = Math.floor(tile / MAP_W);

    for (const [nx, ny] of [
      [x, y - 1],
      [x + 1, y],
      [x, y + 1],
      [x - 1, y],
    ]) {
      if (!inBounds(nx, ny)) continue;
      const neighbour = idx(nx, ny);
      if (this.distance[neighbour] === here - 1) return neighbour;
    }
    return -1;
  }
}
