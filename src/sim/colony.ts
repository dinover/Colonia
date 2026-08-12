/**
 * Recursos de la colonia y paso del tiempo.
 *
 * No toca ni el mundo ni las escenas: avanza el reloj, cobra la comida del día
 * y avisa por callback cuando el hambre se lleva a alguien. Quien lo llama
 * decide qué hacer con eso.
 */

import {
  DAY_CYCLE,
  FOOD,
  HUNGER,
  STARTING_FOOD,
  STARTING_MONEY,
  VILLAGER,
  type Difficulty,
} from '../config';

export type Phase = 'dia' | 'noche';

export interface ColonyHooks {
  /** Cuántos aldeanos hay ahora mismo. */
  population: () => number;
  /** El hambre se llevó a uno: hay que sacarlo del mundo. */
  onStarve: () => void;
  /** Terminó un día completo. */
  onNewDay: (day: number) => void;
  /** Cayó la noche. Es cuando se larga la oleada, si toca. */
  onNightfall: (night: number) => void;
}

export class Colony {
  money: number;
  food: number;
  day = 1;
  phase: Phase = 'dia';
  readonly difficulty: Difficulty;

  /** Segundos transcurridos de la fase actual. */
  private phaseElapsed = 0;
  /** Segundos acumulados sin comida, para espaciar las muertes por hambre. */
  private starveElapsed = 0;

  constructor(difficulty: Difficulty = 'normal') {
    this.difficulty = difficulty;
    this.money = STARTING_MONEY;
    this.food = STARTING_FOOD[difficulty];
  }

  /** Cuánto llevamos de la fase actual, de 0 a 1. Sirve para el fundido de la noche. */
  get phaseProgress(): number {
    const total = this.phase === 'dia' ? DAY_CYCLE.daySeconds : DAY_CYCLE.nightSeconds;
    return Math.min(1, this.phaseElapsed / total);
  }

  get isNight(): boolean {
    return this.phase === 'noche';
  }

  get villagerCost(): number {
    return VILLAGER.cost;
  }

  canBuyVillager(): boolean {
    return this.money >= VILLAGER.cost;
  }

  /** Cobra un aldeano. Devuelve false si no alcanzaba la plata. */
  buyVillager(): boolean {
    if (!this.canBuyVillager()) return false;
    this.money -= VILLAGER.cost;
    return true;
  }

  update(deltaSeconds: number, hooks: ColonyHooks): void {
    this.advanceClock(deltaSeconds, hooks);
    this.applyHunger(deltaSeconds, hooks);
  }

  private advanceClock(deltaSeconds: number, hooks: ColonyHooks): void {
    this.phaseElapsed += deltaSeconds;
    const total = this.phase === 'dia' ? DAY_CYCLE.daySeconds : DAY_CYCLE.nightSeconds;
    if (this.phaseElapsed < total) return;

    this.phaseElapsed -= total;

    if (this.phase === 'dia') {
      this.phase = 'noche';
      hooks.onNightfall(this.day);
      return;
    }

    // La noche cierra el día: recién ahí come la aldea y cambia el contador.
    this.phase = 'dia';
    this.day++;
    this.food = Math.max(0, this.food - hooks.population() * FOOD.perVillagerPerDay);
    hooks.onNewDay(this.day);
  }

  /**
   * Con la despensa vacía se muere un aldeano cada tanto, no todos de golpe:
   * da tiempo a reaccionar cosechando algo.
   */
  private applyHunger(deltaSeconds: number, hooks: ColonyHooks): void {
    if (this.food > 0 || hooks.population() === 0) {
      this.starveElapsed = 0;
      return;
    }

    this.starveElapsed += deltaSeconds;
    if (this.starveElapsed < HUNGER.secondsPerVictim) return;

    this.starveElapsed = 0;
    hooks.onStarve();
  }
}
