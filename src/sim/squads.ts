/**
 * Escuadras: cómo se organiza la guardia de noche.
 *
 * Uno contra uno, un guardia le gana a un enemigo quedando casi sin vida, y el
 * que viene atrás lo voltea. Cuando cada uno decidía solo, salían de a uno a
 * cruzarse con la invasión y caía media guardia por noche. Acá se decide en
 * conjunto: a quién va cada grupo, cuándo esperar al que viene atrás y por
 * dónde rondar juntos.
 *
 * No mueve a nadie: contesta qué le toca a cada uno (`orderFor`, `patrolFor`) y
 * el aldeano lo hace. No conoce a los aldeanos ni a los enemigos, solo dónde
 * están.
 */

import { SQUAD, TILE } from '../config';
import { tileX, tileY } from '../world/areas';
import { idx, inBounds } from '../world/worldgen';
import { pixelDistance, tilesToPixels, type Target } from './combat';

/** Un guardia disponible: de turno, afuera, entero y sin torreta que cubrir. */
export interface Fighter {
  readonly id: number;
  readonly worldX: number;
  readonly worldY: number;
}

export interface Threat {
  readonly target: Target;
  readonly boss: boolean;
}

export interface SquadContext {
  fighters: () => Fighter[];
  threats: () => Threat[];
  /** Tile del medio de la cabaña: es lo que se defiende. */
  centre: () => number;
  /** Próximo punto de ronda, o null si no hay. */
  patrolTarget: () => number | null;
  /** ¿Se puede parar un guardia en este tile? */
  standable: (tile: number) => boolean;
}

export interface Order {
  target: Target;
  /** Llegó antes que sus compañeros: que los espere. */
  hold: boolean;
}

/** Lugar de cada uno alrededor del punto de la escuadra, para no pararse encima. */
const FORMATION = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, -1],
] as const;

interface Squad {
  members: Fighter[];
  goal: number | null;
  /** Segundos desde que se le dio este punto. */
  since: number;
}

const distance = (a: { worldX: number; worldY: number }, b: { worldX: number; worldY: number }) =>
  pixelDistance(a.worldX, a.worldY, b.worldX, b.worldY);

export class Squads {
  private thinkIn = 0;
  private readonly orders = new Map<number, Order>();
  private squads: Squad[] = [];

  update(delta: number, context: SquadContext): void {
    this.thinkIn -= delta;
    if (this.thinkIn > 0) return;
    this.thinkIn = SQUAD.thinkSeconds;

    const fighters = context.fighters();
    const threats = context.threats();
    this.assign(fighters, threats, context.centre());
    this.regroup(fighters, threats.length > 0, context);
  }

  /** A quién le toca pelear, o null si no hay nadie cerca. */
  orderFor(id: number): Order | null {
    const order = this.orders.get(id);
    return order && !order.target.gone ? order : null;
  }

  /** Dónde tiene que estar cuando no pelea: su lugar en la escuadra. */
  patrolFor(id: number, context: SquadContext): number | null {
    for (const squad of this.squads) {
      const place = squad.members.findIndex((m) => m.id === id);
      if (place < 0) continue;
      if (squad.goal === null) return null;
      const [dx, dy] = FORMATION[place % FORMATION.length];
      const x = tileX(squad.goal) + dx;
      const y = tileY(squad.goal) + dy;
      return inBounds(x, y) && context.standable(idx(x, y)) ? idx(x, y) : squad.goal;
    }
    return null;
  }

  /**
   * Reparte a los guardias entre los enemigos que ya están cerca de la aldea.
   *
   * Primero se atiende al que más cerca está de la cabaña. A cada uno le tocan
   * al menos dos guardias; si no alcanzan para todos, los de más lejos esperan
   * su turno. Los que sobran refuerzan hasta completar la escuadra.
   */
  private assign(fighters: Fighter[], threats: Threat[], centre: number): void {
    const before = new Map(this.orders);
    this.orders.clear();

    const middle = { worldX: (tileX(centre) + 0.5) * TILE, worldY: (tileY(centre) + 0.5) * TILE };
    const near = threats
      .map((threat) => ({ threat, gap: distance(threat.target, middle), group: [] as Fighter[] }))
      .filter((t) => t.gap <= tilesToPixels(SQUAD.alertTiles))
      .sort((a, b) => a.gap - b.gap);
    if (near.length === 0) return;

    const free = new Set(fighters);
    const fill = (entry: (typeof near)[number], upTo: number) => {
      while (entry.group.length < upTo && free.size > 0) {
        let best: Fighter | null = null;
        let bestCost = Infinity;
        for (const fighter of free) {
          // El que ya iba a este tiene preferencia: si no, en cada repaso se
          // cruzarían de un enemigo a otro sin pegarle a ninguno.
          const mine = before.get(fighter.id)?.target === entry.threat.target;
          const cost = distance(fighter, entry.threat.target) - (mine ? tilesToPixels(SQUAD.loyaltyTiles) : 0);
          if (cost >= bestCost) continue;
          bestCost = cost;
          best = fighter;
        }
        free.delete(best!);
        entry.group.push(best!);
      }
    };
    for (const entry of near) fill(entry, 2);
    for (const entry of near) fill(entry, entry.threat.boss ? SQUAD.bossSize : SQUAD.size);

    for (const { threat, group } of near) {
      const gaps = group.map((fighter) => distance(fighter, threat.target));
      const last = Math.max(...gaps);
      group.forEach((fighter, i) => {
        // Se espera al último de la escuadra, pero no con el enemigo encima.
        const ahead = last - gaps[i] > tilesToPixels(SQUAD.spreadTiles);
        const safe = gaps[i] > tilesToPixels(SQUAD.holdTiles);
        this.orders.set(fighter.id, { target: threat.target, hold: ahead && safe });
      });
    }
  }

  /**
   * Arma las escuadras de ronda y les da un punto a cada una.
   *
   * Con una invasión en camino no se ronda: se plantan alrededor de la cabaña,
   * que es adonde vienen todos, y salen de a grupos cuando aparecen.
   */
  private regroup(fighters: Fighter[], invaded: boolean, context: SquadContext): void {
    const sorted = [...fighters].sort((a, b) => a.id - b.id);
    const count = Math.max(1, Math.round(sorted.length / SQUAD.size));
    const old = this.squads;
    this.squads = Array.from({ length: count }, (_, i) => ({
      members: [] as Fighter[],
      goal: old[i]?.goal ?? null,
      since: (old[i]?.since ?? 0) + SQUAD.thinkSeconds,
    }));
    sorted.forEach((fighter, i) => {
      this.squads[Math.floor((i * count) / sorted.length)].members.push(fighter);
    });

    this.squads.forEach((squad, i) => {
      if (squad.members.length === 0) return;
      if (invaded) {
        squad.goal = this.rallyPoint(i, count, context);
        return;
      }
      // La escuadra sigue camino recién cuando llegaron todos. El tope de tiempo
      // es por si uno quedó trabado: que no frene a los demás toda la noche.
      if (squad.goal !== null && squad.since < SQUAD.patrolSeconds) {
        const goal = { worldX: (tileX(squad.goal) + 0.5) * TILE, worldY: (tileY(squad.goal) + 0.5) * TILE };
        if (squad.members.some((m) => distance(m, goal) > tilesToPixels(SQUAD.spreadTiles))) return;
      }
      squad.goal = context.patrolTarget();
      squad.since = 0;
    });
  }

  /** Punto de la escuadra `i` de `count` alrededor de la cabaña. */
  private rallyPoint(i: number, count: number, context: SquadContext): number {
    const centre = context.centre();
    // La primera va abajo, del lado de la puerta, que es por donde salen todos.
    const angle = Math.PI / 2 + (i / count) * Math.PI * 2;
    for (let radius = SQUAD.rallyTiles; radius < SQUAD.rallyTiles + 4; radius++) {
      const x = Math.round(tileX(centre) + Math.cos(angle) * radius);
      const y = Math.round(tileY(centre) + Math.sin(angle) * radius);
      if (inBounds(x, y) && context.standable(idx(x, y))) return idx(x, y);
    }
    return centre;
  }
}
