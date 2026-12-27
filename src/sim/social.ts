/**
 * Vida social de los aldeanos: nombres, recuerdos, relaciones, familia y ánimo.
 *
 * Es un experimento (ver `PLAN-VIDA-ALDEANOS.md`) y por eso vive aparte: la
 * simulación no lo lee, salvo para sumar a los hijos que ya crecieron
 * (`grownChildren`). Los aldeanos avisan lo que les pasa
 * (`LifeEvent`), `GameScene` avisa lo que le pasa a la aldea y lo que decide el
 * jugador, y acá se lleva la cuenta. Borrar este archivo y sus llamadas deja el
 * juego igual, solo que sin nacimientos.
 *
 * Tres reglas del plan que explican varias decisiones de abajo:
 * - Nada viene de antes de la aldea: todo recuerdo es algo que pasó acá.
 * - Las tiradas van por un `Rng` propio, sembrado con la semilla y guardado
 *   con la partida, para no tocar el azar de la simulación.
 * - El ánimo no depende de qué tarea le tocó a cada uno: el jugador maneja la
 *   aldea, no a cada aldeano.
 */

import { COMMENTS, SOCIAL, VILLAGER_NAMES } from '../config';
import { hashSeed, Rng } from '../util/rng';
import type { FoodStatus } from './colony';

export type BubbleIcon = 'corazon' | 'nube' | 'rayo' | 'estrella' | 'pregunta' | 'idea';

/** Decisiones del jugador que dan para un comentario. */
export type Decision = keyof typeof COMMENTS;

type MemoryKind =
  | 'fundo'
  | 'llego'
  | 'vio-llegar'
  | 'herido'
  | 'herido-cercano'
  | 'lo-salvo'
  | 'culpa'
  | 'curado'
  | 'muerte-pareja'
  | 'muerte-familiar'
  | 'muerte-amigo'
  | 'muerte'
  | 'discusion'
  | 'hambre'
  | 'oleada'
  | 'guardia-corta'
  | 'amistad'
  | 'enemistad'
  | 'paces'
  | 'pareja'
  | 'hijo'
  | 'crecio'
  | 'crio'
  | 'saber';

interface Memory {
  day: number;
  kind: MemoryKind;
  /** Con quiénes, por `id`. */
  with: number[];
  /** Cuánto cuesta olvidarlo: de 1 a 10. */
  weight: number;
  /** Cuánto le mueve el ánimo el día que pasa. */
  mood: number;
  note?: string;
}

/**
 * Peso y ánimo de cada tipo de recuerdo. Va acá y no en `config.ts` porque
 * es el vocabulario del experimento, no un número de balance.
 */
const MEMORY: Record<MemoryKind, { weight: number; mood: number }> = {
  fundo: { weight: 10, mood: 5 },
  llego: { weight: 6, mood: 5 },
  'vio-llegar': { weight: 2, mood: 4 },
  herido: { weight: 6, mood: -10 },
  'herido-cercano': { weight: 3, mood: -8 },
  'lo-salvo': { weight: 6, mood: 6 },
  culpa: { weight: 5, mood: -8 },
  curado: { weight: 3, mood: 8 },
  'muerte-pareja': { weight: 10, mood: -45 },
  'muerte-familiar': { weight: 10, mood: -40 },
  'muerte-amigo': { weight: 8, mood: -25 },
  muerte: { weight: 4, mood: -10 },
  discusion: { weight: 4, mood: -6 },
  hambre: { weight: 3, mood: -15 },
  oleada: { weight: 6, mood: 15 },
  'guardia-corta': { weight: 3, mood: -8 },
  amistad: { weight: 5, mood: 8 },
  enemistad: { weight: 4, mood: -6 },
  paces: { weight: 4, mood: 6 },
  pareja: { weight: 9, mood: 20 },
  hijo: { weight: 9, mood: 20 },
  crecio: { weight: 6, mood: 10 },
  crio: { weight: 9, mood: 20 },
  saber: { weight: 8, mood: 15 },
};

interface Person {
  id: number;
  name: string;
  g: 'f' | 'm';
  alive: boolean;
  /** Fundó la aldea. Aparte de `arrived`: un comprado el día 1 no es fundador. */
  founder: boolean;
  arrived: number;
  died: number | null;
  memories: Memory[];
  mood: number;
  partner: number | null;
  /** Día en que se juntaron, para saber cuándo pueden esperar un hijo. */
  partnerSince: number | null;
  expecting: boolean;
  expectingSince: number | null;
  /** Día en que se les sumó el último hijo, para espaciarlos. */
  lastChild: number | null;
  /** Los dos padres si nació en la aldea, o vacío. Los hijos se buscan al revés. */
  parents: number[];
  grief: Grief | null;
}

/** Está triste por la muerte de alguien, hasta el día `until` incluido. */
interface Grief {
  who: number;
  until: number;
}

type RelationType = 'conocido' | 'amigo' | 'rival';

type Kin = 'padre' | 'hijo' | 'hermano';

interface Relation {
  score: number;
  /** Multiplica lo bueno que mueve la relación (ver `SOCIAL.affinityMin`). Se tira al conocerse. */
  affinity: number;
  type: RelationType;
  /** Desde qué día están por encima de `coupleAt`, o null. */
  closeSince: number | null;
}

export interface LogEntry {
  day: number;
  text: string;
}

export interface SocietyHooks {
  /** Muestra un comentario en la línea de avisos. */
  say: (text: string) => void;
  /** Pone un globito sobre el aldeano. Devuelve false si ahora no se lo ve. */
  bubble: (id: number, icon: BubbleIcon) => boolean;
}

/** Lo que pasa al amanecer y le importa a la aldea entera. */
export interface DawnInfo {
  day: number;
  /** Número de la oleada que se resistió anoche, o 0. */
  waveSurvived: number;
  finalWave: boolean;
  food: FoodStatus;
  healed: number[];
}

/** La ficha de un aldeano, ya escrita, para el HUD. */
export interface PersonCard {
  name: string;
  mood: string;
  since: string;
  /** Pareja, padres, hijos y hermanos, cada uno en su renglón. */
  family: string[];
  /** Amigos y con quién no se lleva. */
  lines: string[];
  memories: string[];
}

/** Una relación guardada en plano: par, puntaje, afinidad, tipo y desde cuándo están cerca. */
type RelationSave = [string, number, number, RelationType, number | null];

export interface SocietySave {
  rng: number;
  people: Person[];
  /**
   * En plano y redondeado: con 70 aldeanos son 2400 pares, y como objetos el
   * guardado pasaba los 300 KB.
   */
  relations: RelationSave[];
  log: LogEntry[];
  lastComment: number;
  lastWaveGuards: number | null;
  bubbleQueue: Array<{ id: number; icon: BubbleIcon; day: number }>;
  /** Cómo estaba la despensa el último amanecer, para anotar solo los cambios. */
  food: FoodStatus | null;
}

const pairKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

export class Society {
  private readonly rng: Rng;
  private readonly people = new Map<number, Person>();
  private readonly relations = new Map<string, Relation>();
  private log: LogEntry[] = [];
  /** Sube con cada entrada nueva del registro: el HUD redibuja solo si cambió. */
  logVersion = 0;
  private lastComment = -Infinity;
  /** Cuántos hacían guardia la última noche de oleada. */
  private lastWaveGuards: number | null = null;

  // Lo vivido desde el último amanecer: se convierte en relaciones al amanecer.
  private nightGuards = new Set<number>();
  private nightFighters = new Set<number>();
  private fieldWork = new Map<number, Set<number>>();

  private bubbleQueue: Array<{ id: number; icon: BubbleIcon; day: number }> = [];
  private bubbleWait = SOCIAL.bubbleSeconds / 2;
  private today = 1;
  /**
   * Los pares que discutieron el último amanecer. El siguiente sortea entre
   * otros: si no, la misma pareja llenaba el registro todos los días.
   */
  private quarreled = new Set<string>();
  /** La despensa del último amanecer: es el clima de la aldea. */
  private food: FoodStatus | null = null;

  constructor(seed: string) {
    // Otra semilla que la del mapa: si no, la misma secuencia elegiría nombres
    // y terreno a la par.
    this.rng = new Rng(hashSeed(`${seed}:vida`));
  }

  // --- Altas y bajas -----------------------------------------------------

  /**
   * Llega alguien. Se conoce con todos los que ya están, sin historia previa,
   * salvo que sea hijo de una pareja de la aldea (`couple`, de `grownChildren`).
   * Devuelve lo que se anotó en el registro.
   */
  arrive(
    id: number,
    day: number,
    how: 'fundador' | 'llego' | 'comprado' | 'rescate' | 'hijo',
    couple: readonly number[] = [],
  ): string {
    this.today = day;
    const parents = couple.length === 2 ? couple.map((parent) => this.people.get(parent)!) : null;
    const person: Person = {
      id,
      ...this.freshName(),
      alive: true,
      founder: how === 'fundador',
      arrived: day,
      died: null,
      memories: [],
      mood: 0,
      partner: null,
      partnerSince: null,
      expecting: false,
      expectingSince: null,
      lastChild: null,
      parents: parents ? parents.map((parent) => parent.id) : [],
      grief: null,
    };
    this.people.set(id, person);
    this.remember(person, parents ? 'crecio' : how === 'fundador' ? 'fundo' : 'llego', []);

    for (const other of this.living()) {
      if (other.id === id) continue;
      this.relations.set(pairKey(id, other.id), {
        score: 0,
        affinity: SOCIAL.affinityMin + this.rng.next() * (SOCIAL.affinityMax - SOCIAL.affinityMin),
        type: 'conocido',
        closeSince: null,
      });
      if (this.kinOf(person, other)) {
        const relation = this.relationOf(id, other.id)!;
        relation.score = SOCIAL.kinScore;
        relation.affinity = Math.abs(relation.affinity);
        relation.type = 'amigo';
      } else if (how !== 'fundador') this.remember(other, 'vio-llegar', [id]);
    }

    let news = `${person.name} llega a la aldea`;
    if (parents) {
      const [a, b] = parents;
      for (const parent of parents) {
        parent.expecting = false;
        parent.expectingSince = null;
        parent.lastChild = day;
        // La espera terminó: queda el hijo, no el anuncio.
        parent.memories = parent.memories.filter((m) => m.kind !== 'hijo');
        this.remember(parent, 'crio', [id]);
      }
      this.queueBubble(a.id, 'corazon');
      news = `${person.name}, ${this.o(person, 'hij')} de ${a.name} y ${b.name}, ya es grande y se suma a la aldea`;
    } else if (how === 'fundador') news = `${person.name} empieza la aldea`;
    else if (how === 'llego') news = `${person.name} llega a vivir a la aldea: la despensa estaba llena`;
    else if (how === 'rescate') news = `${person.name} se muda a la aldea vacía`;
    this.write(news);
    return news;
  }

  /**
   * Las parejas cuyo hijo ya tuvo tiempo de crecer. Es lo único de acá que
   * cambia la partida: `GameScene` suma un aldeano por cada una.
   */
  grownChildren(day: number): Array<[number, number]> {
    const couples: Array<[number, number]> = [];
    for (const { id, partner, expecting, expectingSince } of this.living()) {
      if (!expecting || partner === null || id > partner) continue;
      if (expectingSince !== null && day - expectingSince < SOCIAL.childGrowDays) continue;
      couples.push([id, partner]);
    }
    return couples;
  }

  /**
   * Alguien murió. Pesa según quién era para cada uno: a los amigos les puede
   * pegar o no, y a la familia casi siempre. Al que no, le queda el recuerdo
   * pero lo lleva como la muerte de cualquiera.
   */
  die(id: number, day: number, cause: 'hambre'): void {
    this.today = day;
    const person = this.people.get(id);
    if (!person || !person.alive) return;
    person.alive = false;
    person.died = day;

    if (cause === 'hambre') this.write(`${person.name} murió de hambre`);

    const sad: string[] = [];
    for (const other of this.living()) {
      let kind: MemoryKind = 'muerte';
      if (other.partner === id) {
        other.partner = null;
        other.partnerSince = null;
        other.expecting = false;
        other.expectingSince = null;
        kind = 'muerte-pareja';
      } else if (this.kinOf(other, person)) kind = 'muerte-familiar';
      else if (this.relationOf(id, other.id)?.type === 'amigo') kind = 'muerte-amigo';

      this.remember(other, kind, [id]);
      if (kind === 'muerte') continue;
      if (this.grieve(other, id, kind === 'muerte-amigo' ? SOCIAL.grief.friend : SOCIAL.grief.family)) {
        sad.push(other.name);
        this.queueBubble(other.id, 'nube');
      } else other.memories[other.memories.length - 1].mood = MEMORY.muerte.mood;
    }
    if (sad.length > 0) this.write(`${shortList(sad)}: ${sad.length === 1 ? 'triste' : 'tristes'} por la muerte de ${person.name}`);
  }

  /** Tira si la muerte de `who` lo pone triste. Una tristeza nueva no acorta la que ya tenía. */
  private grieve(person: Person, who: number, { chance, days }: { chance: number; days: number }): boolean {
    if (!this.rng.chance(chance)) return false;
    const until = this.today + days;
    if (!person.grief || person.grief.until <= until) person.grief = { who, until };
    return true;
  }

  /**
   * ¿Está triste por una muerte? Hoy se ve en la ficha y nada más: la
   * simulación no lo lee. Cuando pase a afectar el juego (fase 4 del plan), la
   * pregunta se hace por acá.
   */
  isSad(id: number): boolean {
    const grief = this.people.get(id)?.grief;
    return !!grief && this.today <= grief.until;
  }

  // --- Eventos -----------------------------------------------------------

  /** De noche: alguien entró de turno. */
  onDuty(id: number): void {
    this.nightGuards.add(id);
  }

  /** Alguien le pegó a un enemigo: los que pelearon la misma noche se unen. */
  struck(id: number): void {
    this.nightFighters.add(id);
  }

  /** Trabajó en el campo `field`: los del mismo campo el mismo día se conocen más. */
  worked(id: number, field: number): void {
    let crew = this.fieldWork.get(field);
    if (!crew) {
      crew = new Set();
      this.fieldWork.set(field, crew);
    }
    crew.add(id);
  }

  /**
   * Cayó herido. `near` son los otros guardias que tenía cerca, del más cercano
   * al más lejano: con el primero queda agradecido o lo culpa.
   */
  wounded(id: number, day: number, near: number[]): void {
    this.today = day;
    const person = this.people.get(id);
    if (!person) return;
    this.remember(person, 'herido', []);
    this.write(`${person.name} cayó ${this.o(person, 'herid')} defendiendo la aldea`);
    this.queueBubble(id, 'nube');

    for (const other of this.living()) {
      if (other.id === id) continue;
      if (other.partner === id || this.relationOf(id, other.id)?.type === 'amigo') {
        this.remember(other, 'herido-cercano', [id]);
      }
    }

    const helper = near.map((n) => this.people.get(n)).find((p) => p?.alive);
    if (!helper) return;
    if (this.rng.chance(SOCIAL.blameChance)) {
      this.nudge(id, helper.id, SOCIAL.gain.culpa);
      this.remember(person, 'culpa', [helper.id]);
      this.remember(helper, 'culpa', [id]);
      this.write(`${person.name} culpa a ${helper.name} por dejarl${this.o(person, '')} sol${this.o(person, '')}`);
    } else {
      this.nudge(id, helper.id, SOCIAL.gain.gratitud);
      this.remember(person, 'lo-salvo', [helper.id]);
      this.write(`${helper.name} sacó a ${person.name} de la pelea`);
    }
  }

  /** Cae la noche. Si hay oleada y la guardia no creció desde la última, se murmura. */
  nightfall(day: number, waveTonight: boolean, guards: number): void {
    this.today = day;
    if (!waveTonight) return;
    if (this.lastWaveGuards !== null && guards <= this.lastWaveGuards) {
      for (const person of this.living()) this.remember(person, 'guardia-corta', []);
      this.write('se murmura que la guardia no alcanza para lo que viene');
    }
    this.lastWaveGuards = guards;
  }

  /**
   * Amanece: lo vivido en el día se vuelve relación, se forman y rompen
   * vínculos, se olvida lo chico y se recalcula el ánimo.
   */
  dawn(info: DawnInfo): void {
    this.today = info.day;
    this.noteFood(info.food);
    const coincided = new Set<string>();

    this.bondAll(this.nightGuards, SOCIAL.gain.guardia, coincided);
    this.bondAll(this.nightFighters, SOCIAL.gain.pelea, coincided);
    for (const crew of this.fieldWork.values()) this.bondAll(crew, SOCIAL.gain.campo, coincided);
    this.rub(coincided);
    this.mend();

    for (const id of info.healed) {
      const person = this.people.get(id);
      if (!person) continue;
      this.remember(person, 'curado', []);
      this.write(`${person.name} ya está de pie`);
    }

    if (info.waveSurvived > 0) {
      for (const person of this.living()) {
        this.remember(person, 'oleada', [], info.finalWave ? 'última' : `${info.waveSurvived}`);
      }
    }

    if (info.food === 'hambre') for (const person of this.living()) this.remember(person, 'hambre', []);
    const yesterday = this.quarreled;
    this.quarreled = new Set();
    if (this.rng.chance(SOCIAL.food.quarrel[info.food])) this.foodQuarrel(coincided, yesterday);
    this.argue(coincided, yesterday);
    this.updateBonds();
    this.formCouples();
    if (info.food === 'lleno') this.expectChildren();

    for (const person of this.living()) {
      this.forget(person);
      this.updateMood(person);
    }

    this.nightGuards = new Set();
    this.nightFighters = new Set();
    this.fieldWork = new Map();
  }

  /** La aldea aprendió algo: queda en el registro y en la memoria del que lo descubrió. */
  learned(id: number | null, day: number, craft: string, text: string): void {
    this.today = day;
    const person = id === null ? undefined : this.people.get(id);
    if (person) {
      this.remember(person, 'saber', [], craft);
      this.queueBubble(person.id, 'estrella');
    }
    this.write(`${person?.name ?? 'la aldea'} le encontró la vuelta a ${craft}: ${text}`);
  }

  /** Está por descubrir algo: le sale un globito cuando se lo vea. */
  inspired(id: number, day: number): void {
    this.today = day;
    this.queueBubble(id, 'idea');
  }

  /**
   * Una decisión del jugador. Como mucho un comentario cada
   * `commentCooldownDays`: es color, no un aviso.
   */
  decision(kind: Decision, day: number, hooks: SocietyHooks): void {
    this.today = day;
    if (day - this.lastComment < SOCIAL.commentCooldownDays) return;
    const speakers = this.living();
    if (speakers.length === 0) return;

    const speaker = this.rng.pick(speakers);
    this.lastComment = day;
    // El ánimo pone el tono, pero no siempre: alguien contento también protesta.
    const good = speaker.mood >= 0 ? !this.rng.chance(0.2) : this.rng.chance(0.2);
    const phrases = COMMENTS[kind];
    const phrase = this.rng.pick(good ? phrases.good : phrases.bad);
    const text = `${speaker.name}: «${phrase}»`;
    this.write(text);
    hooks.say(text);
    if (!good) this.queueBubble(speaker.id, 'pregunta');
  }

  /** Corre el reloj de los globitos: uno cada tanto en toda la aldea. */
  update(deltaSeconds: number, hooks: SocietyHooks): void {
    this.bubbleWait -= deltaSeconds;
    if (this.bubbleWait > 0) return;

    // Lo que quedó de más de un día ya no viene a cuento.
    this.bubbleQueue = this.bubbleQueue.filter(
      (b) => this.today - b.day <= 1 && this.people.get(b.id)?.alive,
    );
    const index = this.bubbleQueue.findIndex((b) => hooks.bubble(b.id, b.icon));
    if (index === -1) {
      // Nadie a la vista: se vuelve a probar en un rato, no en cada cuadro.
      this.bubbleWait = 2;
      return;
    }
    this.bubbleQueue.splice(index, 1);
    this.bubbleWait = SOCIAL.bubbleSeconds;
  }

  // --- Consultas ---------------------------------------------------------

  nameOf(id: number): string {
    return this.people.get(id)?.name ?? '?';
  }

  /** Las últimas entradas del registro, de la más nueva a la más vieja. */
  recentLog(count: number): LogEntry[] {
    return this.log.slice(-count).reverse();
  }

  /** Para mirar las historias desde la consola: `scene.society.of(id)`. */
  of(id: number): unknown {
    const person = this.people.get(id);
    if (!person) return null;
    const relations = [...this.people.values()]
      .filter((other) => other.id !== id && this.relationOf(id, other.id))
      .map((other) => {
        const relation = this.relationOf(id, other.id)!;
        return { con: other.name, puntaje: Math.round(relation.score), tipo: relation.type };
      });
    return {
      ...person,
      recuerdos: person.memories.map((m) => `día ${m.day}: ${this.describe(person, m)}`),
      relaciones: relations,
    };
  }

  /** La ficha que se abre al hacer click en un aldeano. */
  card(id: number): PersonCard | null {
    const person = this.people.get(id);
    if (!person) return null;

    const others = this.living().filter((other) => other.id !== id);
    const family: string[] = [];
    const lines: string[] = [];
    if (person.partner !== null) {
      family.push(`pareja: ${this.nameOf(person.partner)}${person.expecting ? ' · esperan un hijo' : ''}`);
    }
    // Los muertos de la familia también van: siguen siendo su madre o su hijo.
    const everyone = [...this.people.values()];
    const kin = (label: string, wanted: Kin) => {
      const names = everyone
        .filter((other) => this.kinOf(person, other) === wanted)
        .map((other) => (other.alive ? other.name : `${other.name} (murió)`));
      if (names.length > 0) family.push(`${label}: ${shortList(names)}`);
    };
    kin('padres', 'padre');
    kin('hijos', 'hijo');
    kin('hermanos', 'hermano');
    const friends = others
      .filter((other) => this.relationOf(id, other.id)?.type === 'amigo')
      .filter((other) => other.id !== person.partner && !this.kinOf(person, other))
      .map((other) => other.name);
    if (friends.length > 0) lines.push(`amigos: ${shortList(friends)}`);
    const rivals = others.filter((other) => this.relationOf(id, other.id)?.type === 'rival').map((other) => other.name);
    if (rivals.length > 0) lines.push(`no se lleva con: ${shortList(rivals)}`);
    if (lines.length === 0) lines.push(family.length > 0 ? 'todavía no tiene amigos' : 'todavía no tiene a nadie cercano');

    // Los tres que más pesan, pero contados en orden, del más nuevo al más viejo.
    const memories = [...person.memories]
      .sort((a, b) => b.weight - a.weight || b.day - a.day)
      .slice(0, 3)
      .sort((a, b) => b.day - a.day)
      .map((m) => `día ${m.day} · ${this.describe(person, m)}`);

    return {
      name: person.name,
      mood: this.moodLabel(person),
      since: person.founder ? 'en la aldea desde el principio' : `en la aldea desde el día ${person.arrived}`,
      family,
      lines,
      memories,
    };
  }

  // --- Guardado ----------------------------------------------------------

  toSave(): SocietySave {
    return {
      rng: this.rng.state,
      people: [...this.people.values()],
      relations: [...this.relations.entries()].map(([key, r]) => [
        key,
        Math.round(r.score * 10) / 10,
        Math.round(r.affinity * 100) / 100,
        r.type,
        r.closeSince,
      ]),
      log: this.log,
      lastComment: Number.isFinite(this.lastComment) ? this.lastComment : -1000,
      lastWaveGuards: this.lastWaveGuards,
      bubbleQueue: this.bubbleQueue,
      food: this.food,
    };
  }

  restore(save: SocietySave): void {
    this.rng.state = save.rng;
    this.people.clear();
    for (const person of save.people) {
      // Faltan en las partidas de antes de que nacieran hijos.
      person.expectingSince ??= null;
      person.lastChild ??= null;
      person.parents ??= [];
      person.grief ??= null;
      this.people.set(person.id, person);
    }
    this.relations.clear();
    for (const [key, score, affinity, type, closeSince] of save.relations) {
      this.relations.set(key, { score, affinity, type, closeSince });
    }
    this.log = save.log;
    this.logVersion++;
    this.lastComment = save.lastComment;
    this.lastWaveGuards = save.lastWaveGuards;
    this.bubbleQueue = save.bubbleQueue;
    this.food = save.food ?? null;
  }

  // --- Por dentro ----------------------------------------------------------

  private living(): Person[] {
    return [...this.people.values()].filter((person) => person.alive);
  }

  /** Qué es `other` para `person`: su padre o madre, su hijo o su hermano. */
  private kinOf(person: Person, other: Person): Kin | null {
    if (person.id === other.id) return null;
    if (person.parents.includes(other.id)) return 'padre';
    if (other.parents.includes(person.id)) return 'hijo';
    return person.parents.some((id) => other.parents.includes(id)) ? 'hermano' : null;
  }

  /** ¿Comparten sangre, por lejos que sea? Esos no se juntan. */
  private sameBlood(a: Person, b: Person): boolean {
    const line = (person: Person): number[] => [
      person.id,
      ...person.parents.flatMap((id) => line(this.people.get(id)!)),
    ];
    const ancestors = new Set(line(a));
    return line(b).some((id) => ancestors.has(id));
  }

  private relationOf(a: number, b: number): Relation | undefined {
    return this.relations.get(pairKey(a, b));
  }

  /** Un nombre que no lleve nadie vivo. Si se acaban, se numera. */
  private freshName(): { name: string; g: 'f' | 'm' } {
    const taken = new Set(this.living().map((person) => person.name));
    const free = VILLAGER_NAMES.filter((entry) => !taken.has(entry.name));
    if (free.length > 0) return { ...this.rng.pick(free) };
    const base = this.rng.pick(VILLAGER_NAMES);
    let n = 2;
    while (taken.has(`${base.name} ${n}`)) n++;
    return { name: `${base.name} ${n}`, g: base.g };
  }

  /** "herid" + a/o según el género. */
  private o(person: Person, stem: string): string {
    return `${stem}${person.g === 'f' ? 'a' : 'o'}`;
  }

  private remember(person: Person, kind: MemoryKind, withIds: number[], note?: string): void {
    const { weight, mood } = MEMORY[kind];
    person.memories.push({ day: this.today, kind, with: withIds, weight, mood, note });
  }

  private write(text: string): void {
    this.log.push({ day: this.today, text });
    if (this.log.length > SOCIAL.logSize) this.log.splice(0, this.log.length - SOCIAL.logSize);
    this.logVersion++;
  }

  private queueBubble(id: number, icon: BubbleIcon): void {
    // Un solo globito pendiente por aldeano: el último manda.
    this.bubbleQueue = this.bubbleQueue.filter((b) => b.id !== id);
    this.bubbleQueue.push({ id, icon, day: this.today });
    if (this.bubbleQueue.length > 5) this.bubbleQueue.shift();
  }

  /** Mueve la relación de un par, escalada por su afinidad. */
  private nudge(a: number, b: number, amount: number): void {
    const relation = this.relationOf(a, b);
    if (!relation) return;
    // Lo malo no se escala: una culpa duele igual entre amigos. Lo bueno entre
    // incompatibles los aleja solo si la comida no alcanza.
    const scarce = this.food === 'poco' || this.food === 'hambre';
    const affinity = scarce ? relation.affinity : Math.max(0, relation.affinity);
    const scaled = amount > 0 ? amount * affinity : amount;
    relation.score = Math.max(-100, Math.min(100, relation.score + scaled));
  }

  /** Clima de la despensa: el registro anota cuando cambia, no todos los días. */
  private noteFood(food: FoodStatus): void {
    // La aldea arranca con lo justo: el primer cambio que se anota es desde ahí.
    const before = this.food ?? 'bien';
    this.food = food;
    if (before === food) return;
    if (food === 'hambre') this.write('se acabó la comida: hay hambre y la aldea anda a los gritos');
    else if (food === 'poco' && before !== 'hambre') this.write('la comida escasea y empiezan los roces');
    else if (food === 'lleno') this.write('la despensa está llena y la aldea anda de buen humor');
    else if (food === 'bien' && (before === 'poco' || before === 'hambre')) {
      this.write('vuelve a alcanzar la comida y se calman los ánimos');
    }
  }

  /** Todos con todos dentro del grupo. Anota los pares para ver después si discuten. */
  private bondAll(group: Set<number>, amount: number, coincided: Set<string>): void {
    const ids = [...group].filter((id) => this.people.get(id)?.alive);
    // Con hambre, trabajar codo a codo une menos: cada uno mira su plato.
    const scaled = amount * SOCIAL.food.bond[this.food ?? 'bien'];
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        this.nudge(ids[i], ids[j], scaled);
        coincided.add(pairKey(ids[i], ids[j]));
      }
    }
  }

  /**
   * Con la despensa corta, los que compartieron el día pueden quedar con un
   * roce. No se anota uno por uno: se acumula callado y sale en el registro
   * cuando dos ya no se soportan.
   */
  private rub(coincided: Set<string>): void {
    const chance = SOCIAL.food.friction[this.food ?? 'bien'];
    if (chance <= 0) return;
    for (const key of coincided) {
      if (!this.rng.chance(chance)) continue;
      const [a, b] = key.split('-').map(Number);
      this.nudge(a, b, SOCIAL.food.frictionLoss);
    }
  }

  /** Con comida de sobra el rencor se pasa: lo malo se acerca a cero de a poco. */
  private mend(): void {
    const food = this.food ?? 'bien';
    const amount = SOCIAL.food.mend[food];
    const share = SOCIAL.food.mendShare[food];
    if (amount <= 0 && share <= 0) return;
    for (const relation of this.relations.values()) {
      if (relation.score < 0) relation.score = Math.min(0, relation.score * (1 - share) + amount);
    }
  }

  /** Los pares de `keys` con los dos vivos que cumplen `test` y no discutieron ayer. */
  private pairsWhere(keys: Iterable<string>, yesterday: Set<string>, test: (r: Relation) => boolean): Array<[Person, Person]> {
    const pairs: Array<[Person, Person]> = [];
    for (const key of keys) {
      const relation = this.relations.get(key);
      if (!relation || yesterday.has(key) || this.quarreled.has(key) || !test(relation)) continue;
      const [a, b] = key.split('-').map(Number).map((id) => this.people.get(id));
      if (a?.alive && b?.alive) pairs.push([a, b]);
    }
    return pairs;
  }

  /**
   * Una pelea por la comida. Salta primero entre los que compartieron el día y
   * ya se llevaban mal; si no hay, entre dos cualquiera de la aldea.
   */
  private foodQuarrel(coincided: Set<string>, yesterday: Set<string>): void {
    const living = this.living();
    if (living.length < 2) return;
    const sour = this.pairsWhere(coincided, yesterday, (r) => r.score < 0);
    let pair: [Person, Person];
    if (sour.length > 0) pair = this.rng.pick(sour);
    else {
      const a = this.rng.pick(living);
      pair = [a, this.rng.pick(living.filter((p) => p.id !== a.id))];
    }
    const [a, b] = pair;
    this.quarreled.add(pairKey(a.id, b.id));
    const what = this.food === 'hambre' ? 'la comida' : 'las raciones';
    this.nudge(a.id, b.id, SOCIAL.gain.hambre);
    this.remember(a, 'discusion', [b.id], what);
    this.remember(b, 'discusion', [a.id], what);
    this.write(
      this.food === 'hambre'
        ? `${a.name} y ${b.name} se pelearon por la poca comida que queda`
        : `${a.name} y ${b.name} discutieron por las raciones`,
    );
    this.queueBubble(a.id, 'rayo');
  }

  /**
   * Dos que no se soportan y coincidieron en la ronda o en el campo pueden
   * discutir. Una discusión por amanecer en toda la aldea: si no, los mismos
   * dos llenaban el registro todos los días.
   */
  private argue(coincided: Set<string>, yesterday: Set<string>): void {
    const rivals = this.pairsWhere(coincided, yesterday, (r) => r.type === 'rival');
    const chance = SOCIAL.argueChance * SOCIAL.food.argue[this.food ?? 'bien'];
    if (rivals.length === 0 || !this.rng.chance(chance)) return;
    const [a, b] = this.rng.pick(rivals);
    this.quarreled.add(pairKey(a.id, b.id));
    this.nudge(a.id, b.id, SOCIAL.gain.discusion);
    this.remember(a, 'discusion', [b.id]);
    this.remember(b, 'discusion', [a.id]);
    this.write(`${a.name} y ${b.name} discutieron`);
    this.queueBubble(a.id, 'rayo');
  }

  /**
   * Revisa los umbrales: amistades nuevas, enemistades nuevas, y quién está
   * muy cerca. Si en un mismo amanecer hay muchas, el registro las resume:
   * en una aldea grande una ronda compartida arma diez amistades juntas.
   */
  private updateBonds(): void {
    const friends: string[] = [];
    const rivals: string[] = [];
    const peace: string[] = [];
    for (const [key, relation] of this.relations) {
      const [a, b] = key.split('-').map(Number).map((id) => this.people.get(id)!);
      if (!a?.alive || !b?.alive) continue;

      let type: RelationType = 'conocido';
      if (relation.score >= SOCIAL.friendAt) type = 'amigo';
      // Para dejar de ser rivales hay que subir más de lo que hizo falta bajar:
      // si no, un punto de ida y vuelta los hace pelearse y amigarse cada día.
      else if (relation.score <= SOCIAL.rivalAt) type = 'rival';
      else if (relation.type === 'rival' && relation.score < SOCIAL.peaceAt) type = 'rival';

      if (type !== relation.type) {
        if (type === 'amigo') {
          this.remember(a, 'amistad', [b.id]);
          this.remember(b, 'amistad', [a.id]);
          friends.push(`${a.name} y ${b.name}`);
          this.queueBubble(a.id, 'corazon');
        } else if (type === 'rival') {
          this.remember(a, 'enemistad', [b.id]);
          this.remember(b, 'enemistad', [a.id]);
          rivals.push(`${a.name} y ${b.name}`);
          this.queueBubble(a.id, 'rayo');
        } else if (relation.type === 'rival') {
          this.remember(a, 'paces', [b.id]);
          this.remember(b, 'paces', [a.id]);
          peace.push(`${a.name} y ${b.name}`);
        }
        relation.type = type;
      }

      if (relation.score >= SOCIAL.coupleAt) relation.closeSince ??= this.today;
      else relation.closeSince = null;
    }
    this.writeSummary(friends, 'se hicieron amigos', 'amistades nuevas');
    this.writeSummary(rivals, 'ya no se soportan', 'peleas nuevas');
    this.writeSummary(peace, 'hicieron las paces', 'reconciliaciones');
  }

  /** Hasta dos pares con nombre; desde tres, el primero y cuántos más. */
  private writeSummary(pairs: string[], verb: string, plural: string): void {
    if (pairs.length === 0) return;
    if (pairs.length <= 2) {
      for (const pair of pairs) this.write(`${pair} ${verb}`);
      return;
    }
    this.write(`${pairs[0]} ${verb}, y hay ${pairs.length - 1} ${plural} más en la aldea`);
  }

  /** Los muy cercanos desde hace días, y sin pareja, pueden juntarse. */
  private formCouples(): void {
    for (const [key, relation] of this.relations) {
      if (relation.closeSince === null || this.today - relation.closeSince < SOCIAL.coupleDays) continue;
      const [a, b] = key.split('-').map(Number).map((id) => this.people.get(id)!);
      if (!a?.alive || !b?.alive || a.partner !== null || b.partner !== null) continue;
      if (this.sameBlood(a, b)) continue;
      if (!this.rng.chance(SOCIAL.coupleChance)) continue;

      a.partner = b.id;
      b.partner = a.id;
      a.partnerSince = b.partnerSince = this.today;
      this.remember(a, 'pareja', [b.id]);
      this.remember(b, 'pareja', [a.id]);
      this.write(`${a.name} y ${b.name} están juntos`);
      this.queueBubble(a.id, 'corazon');
    }
  }

  /**
   * Una pareja de unos días, con la despensa llena, puede esperar un hijo.
   * Cuando ya creció se suma a la aldea (ver `grownChildren`).
   */
  private expectChildren(): void {
    for (const person of this.living()) {
      if (person.partner === null || person.expecting || person.id > person.partner) continue;
      if (person.partnerSince === null) continue;
      if (this.today - Math.max(person.partnerSince, person.lastChild ?? 0) < SOCIAL.childAfterDays) continue;
      if ([...this.people.values()].filter((p) => p.parents.includes(person.id)).length >= SOCIAL.childrenMax) continue;
      if (!this.rng.chance(SOCIAL.childChance)) continue;
      const partner = this.people.get(person.partner);
      if (!partner?.alive) continue;

      person.expecting = partner.expecting = true;
      person.expectingSince = partner.expectingSince = this.today;
      this.remember(person, 'hijo', [partner.id]);
      this.remember(partner, 'hijo', [person.id]);
      this.write(`${person.name} y ${partner.name} esperan un hijo`);
      this.queueBubble(person.id, 'corazon');
    }
  }

  /** Lo chico y viejo se olvida; si igual son demasiados, quedan los de más peso. */
  private forget(person: Person): void {
    person.memories = person.memories.filter(
      (m) => m.weight > SOCIAL.smallWeight || this.today - m.day <= SOCIAL.forgetDays,
    );
    if (person.memories.length <= SOCIAL.maxMemories) return;
    person.memories = [...person.memories]
      .sort((a, b) => b.weight - a.weight || b.day - a.day)
      .slice(0, SOCIAL.maxMemories)
      .sort((a, b) => a.day - b.day);
  }

  /**
   * Ánimo: los recuerdos recientes pesan más que los viejos, y los amigos
   * vivos suman. Qué tarea le tocó no entra (regla 5 del plan).
   */
  private updateMood(person: Person): void {
    let mood = 0;
    for (const m of person.memories) mood += m.mood * Math.pow(SOCIAL.moodDecay, this.today - m.day);
    let friends = 0;
    for (const other of this.living()) {
      if (other.id === person.id) continue;
      if (person.partner === other.id) mood += SOCIAL.moodPartner;
      else if (this.relationOf(person.id, other.id)?.type === 'amigo') friends++;
    }
    // Tener amigos alegra, pero el décimo no alegra más que el tercero: si no,
    // en una aldea grande todos terminan contentos pase lo que pase.
    mood += Math.min(friends, SOCIAL.moodFriendsCap) * SOCIAL.moodPerFriend;
    mood += SOCIAL.food.mood[this.food ?? 'bien'];
    mood = Math.max(-100, Math.min(100, Math.round(mood)));

    const swing = mood - person.mood;
    person.mood = mood;
    if (Math.abs(swing) >= SOCIAL.moodSwing) this.queueBubble(person.id, swing > 0 ? 'estrella' : 'nube');
  }

  private moodLabel(person: Person): string {
    if (person.grief && this.isSad(person.id)) return `triste por la muerte de ${this.nameOf(person.grief.who)}`;
    if (person.mood >= 40) return 'alegre';
    if (person.mood >= 10) return 'bien';
    if (person.mood > -10) return 'en calma';
    // "Triste" se guarda para el que perdió a alguien, que es un estado aparte.
    const low = this.o(person, 'desanimad');
    return person.mood > -40 ? low : `muy ${low}`;
  }

  /** El recuerdo en palabras, con los nombres de hoy. */
  private describe(person: Person, m: Memory): string {
    const other = m.with.length > 0 ? this.people.get(m.with[0]) : undefined;
    const w = other?.name ?? 'alguien';
    switch (m.kind) {
      case 'fundo':
        return 'empezó la aldea';
      case 'llego':
        return 'llegó a la aldea';
      case 'vio-llegar':
        return `vio llegar a ${w}`;
      case 'herido':
        return `cayó ${this.o(person, 'herid')} en la guardia`;
      case 'herido-cercano':
        return `${w} cayó ${other ? this.o(other, 'herid') : 'herido'}`;
      case 'lo-salvo':
        return `${w} l${this.o(person, '')} sacó de la pelea`;
      case 'culpa':
        return `se echó la culpa de un herido con ${w}`;
      case 'curado':
        return 'se curó de sus heridas';
      case 'muerte-pareja':
        return `perdió a ${w}, su pareja`;
      case 'muerte-familiar': {
        const kin = other && this.kinOf(person, other);
        if (!other || !kin) return `perdió a ${w}`;
        const word = kin === 'padre' ? (other.g === 'f' ? 'madre' : 'padre') : this.o(other, kin === 'hijo' ? 'hij' : 'herman');
        return `perdió a ${w}, su ${word}`;
      }
      case 'muerte-amigo':
        return `perdió a ${other ? this.o(other, 'su amig') : 'su amigo'} ${w}`;
      case 'muerte':
        return `vio morir a ${w}`;
      case 'discusion':
        return m.note ? `se peleó con ${w} por ${m.note}` : `discutió con ${w}`;
      case 'hambre':
        return 'pasó hambre';
      case 'oleada':
        return m.note === 'última' ? 'resistió la última noche' : `resistió la invasión ${m.note ?? ''}`.trim();
      case 'guardia-corta':
        return 'sintió que la guardia no alcanzaba';
      case 'amistad':
        return `se hizo ${this.o(person, 'amig')} de ${w}`;
      case 'enemistad':
        return `dejó de soportar a ${w}`;
      case 'paces':
        return `hizo las paces con ${w}`;
      case 'pareja':
        return `se juntó con ${w}`;
      case 'hijo':
        return `espera un hijo con ${w}`;
      case 'crecio':
        return 'creció en la aldea';
      case 'crio':
        return `vio crecer a ${other ? this.o(other, 'su hij') : 'su hijo'} ${w}`;
      case 'saber':
        return `le encontró la vuelta a ${m.note}`;
    }
  }
}

/** Una lista de nombres que entra en la ficha: hasta cuatro, y cuántos más. */
function shortList(names: string[]): string {
  if (names.length <= 4) return names.join(', ');
  return `${names.slice(0, 4).join(', ')} y ${names.length - 4} más`;
}
