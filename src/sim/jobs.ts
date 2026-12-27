/**
 * Bolsa de trabajos.
 *
 * No hay una IA por aldeano decidiendo qué hacer: el trabajo lo define el
 * estado del tile, y los aldeanos se sirven del que tengan más cerca. Cada tile
 * de un campo pide una sola cosa por vez, y al terminarla se vuelve
 * a preguntar qué necesita ahora (limpiar deja el tile listo para arar, arar
 * para sembrar, y así). Eso mantiene el sistema sin estado propio que se pueda
 * desincronizar del mundo.
 */

import { CROP, JOB_PRIORITY, PROP_STATS, VILLAGER } from '../config';
import type { CropField } from '../world/crops';
import { PROP, type World } from '../world/worldgen';
import type { Bonus } from './knowledge';
import { tileX, tileY, type Area } from '../world/areas';

export type JobKind = 'clear' | 'till' | 'plant' | 'harvest';

export interface Job {
  tile: number;
  kind: JobKind;
}

/** Los trabajos en el orden en que le pasan a un tile, que es como los muestra el panel. */
export const JOB_KINDS: readonly JobKind[] = ['clear', 'till', 'plant', 'harvest'];

/** Niveles de prioridad: 1 es lo primero, 3 lo que se hace si no hay otra cosa. */
export const PRIORITY_LEVELS = [1, 2, 3] as const;

const propKindOf = (prop: number): 'weed' | 'tree' | 'rock' | null => {
  if (prop === PROP.weed) return 'weed';
  if (prop === PROP.tree) return 'tree';
  if (prop === PROP.rock) return 'rock';
  return null;
};

export class JobBoard {
  private readonly world: World;
  private readonly crops: CropField;
  private readonly bonus: Bonus;

  /** Tile -> trabajo que pide, mientras nadie lo haya tomado. */
  private readonly pending = new Map<number, JobKind>();
  /** Tiles que ya tiene tomados algún aldeano. */
  private readonly claimed = new Set<number>();
  /** Tiles de todos los campos: el universo de tiles trabajables. */
  private readonly workable = new Set<number>();
  /** Prioridad de cada trabajo, la que elige el jugador. */
  private readonly priority: Record<JobKind, number> = { ...JOB_PRIORITY };

  constructor(world: World, crops: CropField, bonus: Bonus) {
    this.world = world;
    this.crops = crops;
    this.bonus = bonus;
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  priorityOf(kind: JobKind): number {
    return this.priority[kind];
  }

  /**
   * Cambia la prioridad de un trabajo. Lo que ya está tomado se termina: solo
   * cambia qué se elige de acá en más, que es lo que se espera de un plan.
   */
  setPriority(kind: JobKind, level: number): void {
    this.priority[kind] = level;
  }

  /** Trabajos sin tomar de cada tipo, para mostrar cuánto espera cada cosa. */
  pendingByKind(): Record<JobKind, number> {
    const counts: Record<JobKind, number> = { clear: 0, till: 0, plant: 0, harvest: 0 };
    for (const kind of this.pending.values()) counts[kind]++;
    return counts;
  }

  /** Suma los tiles de un campo recién creado. */
  addArea(area: Area): void {
    for (const tile of area.tiles) {
      this.workable.add(tile);
      this.refresh(tile);
    }
  }

  /** Saca de circulación el trabajo de un área que se borró. */
  removeArea(area: Area): void {
    for (const tile of area.tiles) {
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
      // La prioridad pesa mucho más que la distancia: un 3 se toma solo si no
      // queda ningún 1 ni 2 sin tomar. Entre iguales gana el más cercano, así
      // que dos trabajos con el mismo número se reparten por cercanía.
      const score = this.priority[kind] * 10000 + distance;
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
        return kind ? PROP_STATS[kind].clearSeconds / this.bonus.clearSpeed : 0;
      }
      case 'till':
        return VILLAGER.tillSeconds / this.bonus.sowSpeed;
      case 'plant':
        return VILLAGER.plantSeconds / this.bonus.sowSpeed;
      case 'harvest':
        return VILLAGER.harvestSeconds / this.bonus.harvestSpeed;
    }
  }

  /** Dinero que deja el trabajo al completarse. Solo limpiar props paga. */
  rewardOf(job: Job): number {
    if (job.kind !== 'clear') return 0;
    const kind = propKindOf(this.world.prop[job.tile]);
    return kind ? PROP_STATS[kind].money * this.bonus.propMoney : 0;
  }
}
