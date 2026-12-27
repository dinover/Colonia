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
  FOOD_STATUS,
  HUNGER,
  STARTING_FOOD,
  STARTING_MONEY,
  VILLAGER,
  type Difficulty,
} from '../config';
import type { Bonus } from './knowledge';

export type Phase = 'dia' | 'noche';

/**
 * Cómo está la despensa: `hambre` es que ya no hay y se muere gente, `poco`
 * que se viene el hambre, `bien` que alcanza y `lleno` que sobra, que es
 * cuando llega gente nueva.
 */
export type FoodStatus = 'hambre' | 'poco' | 'bien' | 'lleno';

/** Lo que se guarda del reloj y de la despensa. */
export interface ColonySave {
  money: number;
  food: number;
  day: number;
  phase: Phase;
  phaseElapsed: number;
  starveElapsed: number;
  harvestedToday: number;
  harvestedYesterday: number;
}

export interface FoodReport {
  status: FoodStatus;
  /** Para cuántos días alcanza, contando lo que se cosecha en un día. */
  days: number;
  /** Lo cosechado en el último día. */
  production: number;
  /** Lo que come la aldea por día. */
  consumption: number;
}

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
  private readonly bonus: Bonus;

  /** Segundos transcurridos de la fase actual. */
  private phaseElapsed = 0;
  /** Segundos acumulados sin comida, para espaciar las muertes por hambre. */
  private starveElapsed = 0;
  /** Comida cosechada desde el último amanecer, menos la semilla que se usó. */
  private harvestedToday = 0;
  /** Comida cosechada el día anterior completo. */
  private harvestedYesterday = 0;

  constructor(difficulty: Difficulty, bonus: Bonus) {
    this.difficulty = difficulty;
    this.bonus = bonus;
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

  /** Lo que come esa cantidad de gente en un día. */
  private appetiteOf(population: number): number {
    return population * FOOD.perVillagerPerDay * this.bonus.appetite;
  }

  toSave(): ColonySave {
    return {
      money: this.money,
      food: this.food,
      day: this.day,
      phase: this.phase,
      phaseElapsed: this.phaseElapsed,
      starveElapsed: this.starveElapsed,
      harvestedToday: this.harvestedToday,
      harvestedYesterday: this.harvestedYesterday,
    };
  }

  restore(save: ColonySave): void {
    this.money = save.money;
    this.food = save.food;
    this.day = save.day;
    this.phase = save.phase;
    this.phaseElapsed = save.phaseElapsed;
    this.starveElapsed = save.starveElapsed;
    this.harvestedToday = save.harvestedToday;
    this.harvestedYesterday = save.harvestedYesterday;
  }

  /** Entra comida de una cosecha. Se anota para medir cuánto produce la aldea. */
  addFood(amount: number): void {
    this.food += amount;
    this.harvestedToday += amount;
  }

  /**
   * Sale la semilla de un tile sembrado, y se descuenta de lo que se produce.
   *
   * Con lo último de la despensa se siembra igual y gratis: si cobrara hasta
   * dejarla en cero, sembrar mataría gente de hambre, y si sin comida no se
   * pudiera sembrar, una aldea que tocó fondo no se levantaría nunca más.
   */
  paySeed(): void {
    if (!this.canSpendFood(FOOD.seedPerTile)) return;
    this.food -= FOOD.seedPerTile;
    this.harvestedToday -= FOOD.seedPerTile;
  }

  /** ¿Se puede gastar esa comida sin vaciar la despensa? En cero se muere gente. */
  canSpendFood(amount: number): boolean {
    return amount <= 0 || this.food > amount;
  }

  /**
   * Estado de la despensa.
   *
   * La producción es la del último día entero, o la de hoy si ya la superó:
   * con solo la de ayer, el primer día de cosecha seguía diciendo que no se
   * produce nada hasta el amanecer.
   */
  foodReport(population: number): FoodReport {
    // El día que se siembra un campo nuevo sale más semilla de la que entra.
    const production = Math.max(0, this.harvestedYesterday, this.harvestedToday);
    const consumption = this.appetiteOf(population);
    const days = consumption > 0 ? (this.food + production) / consumption : Infinity;

    let status: FoodStatus = 'bien';
    if (this.food <= 0 && population > 0) status = 'hambre';
    else if (days < FOOD_STATUS.lowDays) status = 'poco';
    else if (days >= FOOD_STATUS.fullDays && production >= consumption && population > 0) status = 'lleno';
    return { status, days, production, consumption };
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
    this.food = Math.max(0, this.food - this.appetiteOf(hooks.population()));
    this.harvestedYesterday = this.harvestedToday;
    this.harvestedToday = 0;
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
