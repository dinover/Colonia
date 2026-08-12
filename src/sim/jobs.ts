/**
 * Bolsa de trabajos.
 *
 * No hay una IA por aldeano decidiendo qué hacer: el trabajo lo define el
 * estado del tile, y los aldeanos se sirven del que tengan más cerca. Cada tile
 * del interior de un área pide una sola cosa por vez, y al terminarla se vuelve
 * a preguntar qué necesita ahora (limpiar deja el tile listo para arar, arar
 * para sembrar, y así). Eso mantiene el sistema sin estado propio que se pueda
 * desincronizar del mundo.
 */

import { CROP, PROP_STATS, VILLAGER } from '../config';
import type { CropField } from '../world/crops';
import { PROP, type World } from '../world/worldgen';
import { tileX, tileY, type Area } from '../world/areas';

export type JobKind = 'clear' | 'till' | 'plant' | 'harvest';

export interface Job {
  tile: number;
  kind: JobKind;
}

/** Cuanto más bajo, antes se atiende. Cosechar primero: la comida es la vida. */
const PRIORITY: Record<JobKind, number> = {
  harvest: 0,
  clear: 1,
  till: 2,
  plant: 3,
};

const propKindOf = (prop: number): 'weed' | 'tree' | 'rock' | null => {
  if (prop === PROP.weed) return 'weed';
  if (prop === PROP.tree) return 'tree';
  if (prop === PROP.rock) return 'rock';
  return null;
};

export class JobBoard {
  private readonly world: World;
  private readonly crops: CropField;

  /** Tile -> trabajo que pide, mientras nadie lo haya tomado. */
  private readonly pending = new Map<number, JobKind>();
  /** Tiles que ya tiene tomados algún aldeano. */
  private readonly claimed = new Set<number>();
  /** Tiles del interior de todas las áreas: el universo de tiles trabajables. */
  private readonly workable = new Set<number>();

  constructor(world: World, crops: CropField) {
    this.world = world;
    this.crops = crops;
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  /** Suma el interior de un área recién creada. El borde es camino, no se trabaja. */
  addArea(area: Area): void {
    for (const tile of area.interior) {
      this.workable.add(tile);
      this.refresh(tile);
    }
  }

  /** Saca de circulación el trabajo de un área que se borró. */
  removeArea(area: Area): void {
    for (const tile of area.interior) {
      this.workable.delete(tile);
      this.pending.delete(tile);
      this.claimed.delete(tile);
    }
  }

  /** Vuelve a preguntar qué necesita el tile ahora. */
  refresh(tile: number): void {
    if (!this.workable.has(tile) || this.claimed.has(tile)) {
      this.pending.delete(tile);
      return;
    }

    const kind = this.neededAt(tile);
    if (kind) this.pending.set(tile, kind);
    else this.pending.delete(tile);
  }

  /** Qué le falta al tile, o null si no hay nada que hacer todavía. */
  private neededAt(tile: number): JobKind | null {
    if (this.world.prop[tile] !== PROP.none) return 'clear';

    switch (this.crops.stage[tile]) {
      case CROP.none:
        return 'till';
      case CROP.tilled:
        return 'plant';
      case CROP.mature:
        return 'harvest';
      default:
        // Sembrado o creciendo: hay que esperar, no hay trabajo.
        return null;
    }
  }

  /**
   * Entrega el trabajo más conveniente para un aldeano parado en `from`, y lo
   * marca como tomado. Devuelve null si no hay nada pendiente.
   */
  claim(from: number): Job | null {
    let best: Job | null = null;
    let bestScore = Infinity;

    const fx = tileX(from);
    const fy = tileY(from);

    for (const [tile, kind] of this.pending) {
      const distance = Math.abs(tileX(tile) - fx) + Math.abs(tileY(tile) - fy);
      // La prioridad pesa mucho más que la distancia, pero la distancia sigue
      // desempatando entre trabajos del mismo tipo.
      const score = PRIORITY[kind] * 10000 + distance;
      if (score >= bestScore) continue;
      bestScore = score;
      best = { tile, kind };
    }

    if (best) {
      this.pending.delete(best.tile);
      this.claimed.add(best.tile);
    }
    return best;
  }

  /**
   * Suelta un trabajo tomado, lo haya completado el aldeano o no.
   *
   * Sirve para los dos casos porque `refresh` no mira lo que pasó sino cómo
   * quedó el tile: si el trabajo se hizo, el tile pedirá el siguiente paso; si
   * se abandonó, volverá a pedir lo mismo y lo tomará otro.
   */
  unclaim(job: Job): void {
    this.claimed.delete(job.tile);
    this.refresh(job.tile);
  }

  /** Cuánto tarda un aldeano en completar el trabajo, en segundos. */
  durationOf(job: Job): number {
    switch (job.kind) {
      case 'clear': {
        const kind = propKindOf(this.world.prop[job.tile]);
        return kind ? PROP_STATS[kind].clearSeconds : 0;
      }
      case 'till':
        return VILLAGER.tillSeconds;
      case 'plant':
        return VILLAGER.plantSeconds;
      case 'harvest':
        return VILLAGER.harvestSeconds;
    }
  }

  /** Dinero que deja el trabajo al completarse. Solo limpiar props paga. */
  rewardOf(job: Job): number {
    if (job.kind !== 'clear') return 0;
    const kind = propKindOf(this.world.prop[job.tile]);
    return kind ? PROP_STATS[kind].money : 0;
  }
}
