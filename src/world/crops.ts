/**
 * Trigo: en qué etapa está cada tile y cuánto le falta para la siguiente.
 *
 * El modificador de crecimiento depende de la vecindad (río cerca acelera,
 * cerro cerca frena) y no cambia nunca durante la partida, así que se calcula
 * una sola vez cuando el tile se siembra y no en cada frame.
 */

import { BIOME, CROP, GROWTH, MAP_W } from '../config';
import { idx, inBounds, type World } from './worldgen';

export class CropField {
  /** Etapa por tile (ver CROP en config). */
  readonly stage: Uint8Array;
  /** Segundos acumulados en la etapa actual. */
  private readonly progress: Float32Array;
  /** Multiplicador de crecimiento del tile, cacheado al sembrar. */
  private readonly rate: Float32Array;

  private readonly world: World;
  /** Tiles que cambiaron de etapa y todavía no se repintaron. */
  private readonly dirty = new Set<number>();
  /** Tiles con trigo creciendo, para no recorrer el mapa entero cada frame. */
  private readonly growing = new Set<number>();

  constructor(world: World) {
    this.world = world;
    const size = world.width * world.height;
    this.stage = new Uint8Array(size);
    this.progress = new Float32Array(size);
    this.rate = new Float32Array(size);
  }

  /** Marca el tile como arado y vacío. */
  till(tile: number): void {
    this.stage[tile] = CROP.tilled;
    this.dirty.add(tile);
  }

  /** Siembra un tile ya arado. */
  plant(tile: number): void {
    this.stage[tile] = CROP.planted;
    this.progress[tile] = 0;
    this.rate[tile] = this.growthRate(tile);
    this.growing.add(tile);
    this.dirty.add(tile);
  }

  /** Cosecha un tile maduro y lo deja arado, listo para volver a sembrarse. */
  harvest(tile: number): void {
    this.stage[tile] = CROP.tilled;
    this.progress[tile] = 0;
    this.growing.delete(tile);
    this.dirty.add(tile);
  }

  /** Ternas planas de tile, etapa y décimas de segundo, para el guardado. */
  toSave(): number[] {
    const out: number[] = [];
    this.stage.forEach((stage, tile) => {
      if (stage !== CROP.none) out.push(tile, stage, Math.round(this.progress[tile] * 10));
    });
    return out;
  }

  /** Vuelve a poner el trigo como estaba. El ritmo de crecimiento se recalcula. */
  restore(saved: number[]): void {
    for (let i = 0; i + 2 < saved.length; i += 3) {
      const tile = saved[i];
      const stage = saved[i + 1];
      this.stage[tile] = stage;
      this.progress[tile] = saved[i + 2] / 10;
      if (stage >= CROP.planted && stage < CROP.mature) {
        this.rate[tile] = this.growthRate(tile);
        this.growing.add(tile);
      }
      this.dirty.add(tile);
    }
  }

  /** Devuelve el tile a terreno sin trabajar. */
  reset(tile: number): void {
    this.stage[tile] = CROP.none;
    this.progress[tile] = 0;
    this.growing.delete(tile);
    this.dirty.add(tile);
  }

  /**
   * Avanza el trigo. Devuelve los tiles que llegaron a maduros en este tick,
   * que es lo que la bolsa de trabajos necesita para crear tareas de cosecha.
   */
  update(deltaSeconds: number): number[] {
    const matured: number[] = [];

    for (const tile of this.growing) {
      this.progress[tile] += deltaSeconds * this.rate[tile];
      if (this.progress[tile] < GROWTH.stageSeconds) continue;

      this.progress[tile] -= GROWTH.stageSeconds;
      this.stage[tile]++;
      this.dirty.add(tile);

      if (this.stage[tile] >= CROP.mature) {
        this.stage[tile] = CROP.mature;
        this.progress[tile] = 0;
        this.growing.delete(tile);
        matured.push(tile);
      }
    }

    return matured;
  }

  /** Entrega los tiles que hay que repintar y limpia la lista. */
  consumeDirty(): number[] {
    if (this.dirty.size === 0) return [];
    const list = [...this.dirty];
    this.dirty.clear();
    return list;
  }

  /**
   * Multiplicador de crecimiento del tile según lo que tenga cerca.
   *
   * El río y el cerro se buscan en un cuadrado y no en un círculo: la
   * diferencia no se nota jugando y evita una raíz cuadrada por tile vecino.
   */
  private growthRate(tile: number): number {
    const x = tile % MAP_W;
    const y = Math.floor(tile / MAP_W);

    let rate = GROWTH.base;
    if (this.hasNearby(x, y, GROWTH.riverRange, BIOME.rio)) rate *= GROWTH.nearRiver;
    if (this.hasNearby(x, y, GROWTH.hillRange, BIOME.cerro)) rate *= GROWTH.nearHill;
    return rate;
  }

  private hasNearby(x: number, y: number, range: number, biome: number): boolean {
    for (let dy = -range; dy <= range; dy++) {
      for (let dx = -range; dx <= range; dx++) {
        const px = x + dx;
        const py = y + dy;
        if (!inBounds(px, py)) continue;
        if (this.world.biome[idx(px, py)] === biome) return true;
      }
    }
    return false;
  }
}
