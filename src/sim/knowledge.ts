/**
 * Saberes: lo que la aldea aprende por lo que hace todos los días.
 *
 * Mismo trato que `Society`: no conoce al mundo ni a los aldeanos. Le llega
 * cuánto tiempo le dedicó cada uno a cada cosa (`practice`), y al amanecer
 * reparte el punto del día entre las ramas y dice si se descubrió algo.
 *
 * El resto del juego no pregunta qué se aprendió: lee `bonus`, que tiene un
 * multiplicador por cada cosa mejorable y arranca con todos en 1. Las mejoras
 * son datos y viven en `KNOWLEDGE` (`config.ts`).
 */

import { KNOWLEDGE, type Activity, type BonusKey, type Branch, type Skill, type SkillId } from '../config';
import { hashSeed, Rng } from '../util/rng';

/** Multiplicadores que leen los sistemas. Es siempre el mismo objeto: se puede guardar la referencia. */
export type Bonus = Record<BonusKey, number>;

export interface Learned {
  id: SkillId;
  day: number;
  /** Quién lo descubrió, o null si no quedaba nadie que hubiera hecho algo de eso. */
  by: number | null;
}

export interface Discovery extends Learned {
  skill: Skill;
}

/** Alguien está por descubrir algo: todavía se puede elegir para qué lado. */
export interface Hint {
  branch: Branch;
  /** Quién anda en eso, o null si nadie. */
  by: number | null;
}

/** Lo que muestra el libro de una rama. */
export interface BranchView {
  /** Escalón que se está aprendiendo; si no queda ninguno, uno más que el último. */
  step: number;
  /** De 0 a 1, o null si está completa. */
  progress: number | null;
  /** Lo que marcó el jugador para este escalón. */
  preferred: SkillId | null;
}

export interface KnowledgeSave {
  rng: number;
  points: Record<Branch, number>;
  learned: Learned[];
  today: Record<Branch, number>;
  habits: Partial<Record<Activity, number>>;
  /** Por aldeano: `id` y segundos por rama, en el orden de `BRANCHES`. */
  people: number[][];
  /** Lo que marcó el jugador. Falta en partidas de antes del libro. */
  preferred?: Partial<Record<Branch, SkillId>>;
}

export const BRANCHES: readonly Branch[] = ['tierra', 'guardia', 'monte'];

const SKILLS = KNOWLEDGE.skills;

const perBranch = (): Record<Branch, number> => ({ tierra: 0, guardia: 0, monte: 0 });

export class Knowledge {
  readonly bonus: Bonus = {
    sowSpeed: 1,
    harvestSpeed: 1,
    growth: 1,
    harvestFood: 1,
    harvestMoney: 1,
    appetite: 1,
    guardDamage: 1,
    turretDamage: 1,
    turretRange: 1,
    villagerHp: 1,
    woundedDays: 1,
    clearSpeed: 1,
    vision: 1,
    propMoney: 1,
    walkSpeed: 1,
    cabinHp: 1,
    turretCost: 1,
  };

  private readonly rng: Rng;
  /** Puntos juntados para el próximo escalón de cada rama. */
  private readonly points = perBranch();
  private readonly learned: Learned[] = [];
  /** Segundos que se le dedicaron hoy a cada rama: deciden cómo se reparte el punto. */
  private readonly today = perBranch();
  /** Segundos por actividad desde el último descubrimiento de su rama: deciden el lado. */
  private readonly habits = new Map<Activity, number>();
  /** Segundos por rama de cada aldeano en el escalón actual: deciden quién lo descubre. */
  private readonly people = new Map<number, Record<Branch, number>>();

  /** El lado que marcó el jugador en cada rama, para el escalón en curso. */
  private readonly preferred = new Map<Branch, SkillId>();
  private hint: Hint | null = null;

  constructor(seed: string) {
    this.rng = new Rng(hashSeed(`${seed}:saberes`));
  }

  /** Un aldeano estuvo haciendo algo. Se llama en cada cuadro. */
  practice(id: number, activity: Activity, seconds: number): void {
    const { branch, weight } = KNOWLEDGE.activities[activity];
    const amount = seconds * weight;
    this.today[branch] += amount;
    this.habits.set(activity, (this.habits.get(activity) ?? 0) + amount);
    let person = this.people.get(id);
    if (!person) this.people.set(id, (person = perBranch()));
    person[branch] += amount;
  }

  /** Alguien ya no está: no puede ser quien descubra algo. */
  forget(id: number): void {
    this.people.delete(id);
  }

  /**
   * Amanece: reparte el punto de ayer y devuelve lo que se descubrió, o null.
   *
   * Como mucho una cosa por día. Si se completan dos ramas juntas, la otra
   * espera al día siguiente: es una noticia y tiene que tener su momento.
   */
  dawn(day: number, turrets: number): Discovery | null {
    if (!KNOWLEDGE.enabled) return null;
    const before = BRANCHES.map((branch) => this.progress(branch) ?? 1);
    const worked = BRANCHES.some((branch) => this.today[branch] > 0);
    if (worked) this.spread(KNOWLEDGE.pointsPerDay, this.today);
    for (const branch of BRANCHES) this.today[branch] = 0;
    this.hint = this.findHint(before);

    let ready: Branch | null = null;
    let excess = -Infinity;
    for (const branch of BRANCHES) {
      const cost = this.nextCost(branch);
      if (cost === null) continue;
      const over = this.points[branch] - cost;
      // El margen es por los redondeos de sumar fracciones día tras día.
      if (over < -1e-6 || over <= excess) continue;
      ready = branch;
      excess = over;
    }
    return ready === null ? null : this.discover(ready, day, turrets);
  }

  /**
   * Quién quedó cerca de descubrir algo en el último amanecer, o null. Se entrega
   * una vez: es un aviso.
   */
  takeHint(): Hint | null {
    const { hint } = this;
    this.hint = null;
    return hint;
  }

  /**
   * El jugador marca para qué lado ir en lo que se está aprendiendo. Con null
   * vuelven a decidir ellos.
   */
  prefer(branch: Branch, id: SkillId | null): void {
    const step = this.stepOf(branch);
    if (id === null) this.preferred.delete(branch);
    else if (SKILLS.some((s) => s.id === id && s.branch === branch && s.step === step)) this.preferred.set(branch, id);
  }

  has(id: SkillId): boolean {
    return this.learned.some((entry) => entry.id === id);
  }

  view(branch: Branch): BranchView {
    return {
      step: this.stepOf(branch),
      progress: this.progress(branch),
      preferred: this.preferred.get(branch) ?? null,
    };
  }

  /** Lo aprendido, en el orden en que se descubrió. */
  list(): readonly Learned[] {
    return this.learned;
  }

  /** Avance del próximo escalón de una rama, de 0 a 1, o null si ya está completa. */
  progress(branch: Branch): number | null {
    const cost = this.nextCost(branch);
    return cost === null ? null : Math.min(1, this.points[branch] / cost);
  }

  toSave(): KnowledgeSave {
    return {
      rng: this.rng.state,
      points: { ...this.points },
      learned: this.learned.map((entry) => ({ ...entry })),
      today: { ...this.today },
      habits: Object.fromEntries(this.habits),
      people: [...this.people].map(([id, time]) => [id, ...BRANCHES.map((b) => Math.round(time[b]))]),
      preferred: Object.fromEntries(this.preferred),
    };
  }

  restore(save: KnowledgeSave): void {
    this.rng.state = save.rng;
    Object.assign(this.points, save.points);
    Object.assign(this.today, save.today);
    for (const [activity, seconds] of Object.entries(save.habits)) {
      this.habits.set(activity as Activity, seconds);
    }
    for (const [id, ...time] of save.people) {
      const person = perBranch();
      BRANCHES.forEach((branch, i) => (person[branch] = time[i]));
      this.people.set(id, person);
    }
    for (const entry of save.learned) {
      const skill = SKILLS.find((s) => s.id === entry.id);
      if (!skill) continue;
      this.learned.push(entry);
      this.apply(skill);
    }
    // Después de lo aprendido: `prefer` mira en qué escalón va cada rama.
    for (const branch of BRANCHES) this.prefer(branch, save.preferred?.[branch] ?? null);
  }

  // --- Por dentro ----------------------------------------------------------

  private stepOf(branch: Branch): number {
    return this.learned.filter((entry) => SKILLS.find((s) => s.id === entry.id)?.branch === branch).length;
  }

  /** Lo que cuesta el próximo escalón de la rama, o null si no le queda ninguno. */
  private nextCost(branch: Branch): number | null {
    return KNOWLEDGE.stepCost[this.stepOf(branch)] ?? null;
  }

  /**
   * Reparte puntos entre las ramas que todavía tienen algo por aprender, en
   * proporción a `weights`. Lo que tocaría a una completa va a las otras, y si
   * a esas nadie les dedicó nada, en partes iguales.
   */
  private spread(amount: number, weights: Record<Branch, number>): void {
    const open = BRANCHES.filter((branch) => this.nextCost(branch) !== null);
    const total = open.reduce((sum, branch) => sum + weights[branch], 0);
    for (const branch of open) {
      this.points[branch] += amount * (total > 0 ? weights[branch] / total : 1 / open.length);
    }
  }

  /** La rama que pasó recién la marca de `hintAt`; si son dos, la que va más adelantada. */
  private findHint(before: number[]): Hint | null {
    let found: Hint | null = null;
    let most = 0;
    BRANCHES.forEach((branch, i) => {
      const now = this.progress(branch);
      if (now === null || now >= 1 || now < KNOWLEDGE.hintAt || before[i] >= KNOWLEDGE.hintAt || now <= most) return;
      most = now;
      found = { branch, by: this.leader(branch) };
    });
    return found;
  }

  /** El que más tiempo le dedicó a la rama en este escalón, o null si nadie. */
  private leader(branch: Branch): number | null {
    let by: number | null = null;
    let most = 0;
    for (const [id, time] of this.people) {
      if (time[branch] <= most) continue;
      most = time[branch];
      by = id;
    }
    return by;
  }

  private discover(branch: Branch, day: number, turrets: number): Discovery {
    const skill = this.choose(branch, turrets);
    this.points[branch] = Math.max(0, this.points[branch] - KNOWLEDGE.stepCost[skill.step]);
    this.preferred.delete(branch);

    const by = this.leader(branch);
    // El próximo escalón se lo gana el que más haga desde ahora.
    for (const time of this.people.values()) time[branch] = 0;
    for (const activity of this.habits.keys()) {
      if (KNOWLEDGE.activities[activity].branch === branch) this.habits.delete(activity);
    }

    const entry: Learned = { id: skill.id, day, by };
    this.learned.push(entry);
    this.apply(skill);

    if (this.nextCost(branch) === null) {
      const left = this.points[branch];
      this.points[branch] = 0;
      this.spread(left, perBranch());
    }
    return { ...entry, skill };
  }

  /**
   * Qué lado toman: el que marcó el jugador o, si no marcó, el de la costumbre
   * que más pesó. Si empatan, decide la semilla.
   */
  private choose(branch: Branch, turrets: number): Skill {
    const step = this.stepOf(branch);
    const sides = SKILLS.filter((s) => s.branch === branch && s.step === step);
    const marked = sides.find((s) => s.id === this.preferred.get(branch));
    if (marked) return marked;
    const possible = sides.filter((s) => turrets > 0 || !s.needsTurret);
    const pool = possible.length > 0 ? possible : sides;

    const pull = (skill: Skill) => skill.habits.reduce((sum, a) => sum + (this.habits.get(a) ?? 0), 0);
    const best = Math.max(...pool.map(pull));
    return this.rng.pick(pool.filter((s) => pull(s) === best));
  }

  private apply(skill: Skill): void {
    for (const [key, factor] of Object.entries(skill.effect)) this.bonus[key as BonusKey] *= factor;
  }
}
