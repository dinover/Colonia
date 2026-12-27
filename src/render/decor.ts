/**
 * Los detalles sueltos de la aldea: los objetos que deja cada mejora y los que
 * aparecen al crecer la población.
 *
 * Son dibujo y nada más: no bloquean, no los conoce la simulación y no se
 * guardan. Dónde va cada uno sale de la semilla y de lo que haya construido, y
 * cada detalle cuelga de una construcción (un campo, un tramo de camino, una
 * torreta, la cabaña), así que sumar un campo no mueve lo que ya estaba en los
 * otros. Si se construye encima de uno, se corre a otro lugar.
 *
 * No usa `Math.random`: movería la secuencia de los enemigos, y para comparar dos
 * partidas hay que poder repetirla (ver "Cómo se midió el balance").
 */

import Phaser from 'phaser';
import { DECOR, TILE, type SkillId } from '../config';
import { hashSeed, Rng } from '../util/rng';
import { tileX, tileY } from '../world/areas';
import { idx, inBounds } from '../world/worldgen';

/** Sobre los cultivos y debajo de las construcciones y la gente. */
const DEPTH = 3.5;
const POT_ANIM = 'olla-fuego';

export interface DecorContext {
  seed: string;
  has: (id: SkillId) => boolean;
  /** Nivel de `DECOR.steps` al que llegó la aldea. */
  level: () => number;
  /** ¿Se puede apoyar algo acá? Ni construido, ni cultivado, ni camino, ni niebla. */
  free: (tile: number) => boolean;
  cabin: () => number[];
  fields: () => number[][];
  roads: () => number[][];
  turrets: () => number[][];
}

/** Un detalle que tiene que estar en algún lado. */
interface Piece {
  /** Para elegirle siempre el mismo lugar. */
  id: string;
  key: string;
  frame: number;
  w: number;
  h: number;
  /** Lo que tiene al lado. */
  site: number[];
  /** Hasta a cuántos tiles de eso puede quedar. */
  reach: number;
  skill?: SkillId;
}

interface Placed {
  piece: Piece;
  tile: number;
  images: Phaser.GameObjects.Sprite[];
}

/** Fuegos y faroles: centro de la llama adentro del cuadro y radio de la luz, en tiles. */
const LIGHTS: Record<string, { x: number; y: number; radius: number }> = {
  'olla-comun:0': { x: 8, y: 13, radius: 3 },
  'deco-casa:6': { x: 7, y: 5, radius: 2.6 },
  'deco-camino:6': { x: 7, y: 6, radius: 2.6 },
  'deco-torre:7': { x: 9, y: 6, radius: 2.2 },
};

/** El cerco es un tramo que se repite: solo tiene sentido de a varios. */
const FENCE = { key: 'deco-campo', frame: 3, tiles: 3 };

type Zone = 'cabin' | 'field' | 'road' | 'turret';

/** Lo que deja cada mejora, y al lado de qué. Sin campo, camino o torreta va a la cabaña. */
const SKILL_OBJECTS: Array<{ skill: SkillId; key: string; frame: number; size?: number; zone: Zone }> = [
  { skill: 'trilla', key: 'saberes-grandes', frame: 0, size: 2, zone: 'field' },
  { skill: 'feria', key: 'saberes-grandes', frame: 1, size: 2, zone: 'cabin' },
  { skill: 'lena', key: 'saberes-grandes', frame: 2, size: 2, zone: 'cabin' },
  { skill: 'vendas', key: 'saberes-grandes', frame: 3, size: 2, zone: 'cabin' },
  { skill: 'olla', key: 'olla-comun', frame: 0, zone: 'cabin' },
  { skill: 'hoz', key: 'saberes-objetos', frame: 0, zone: 'field' },
  { skill: 'semilla', key: 'saberes-objetos', frame: 1, zone: 'field' },
  { skill: 'filo', key: 'saberes-objetos', frame: 2, zone: 'cabin' },
  { skill: 'hachas', key: 'saberes-objetos', frame: 3, zone: 'cabin' },
  { skill: 'baqueanos', key: 'saberes-objetos', frame: 4, zone: 'road' },
  { skill: 'paso', key: 'saberes-objetos', frame: 5, zone: 'cabin' },
  { skill: 'hondas', key: 'saberes-objetos', frame: 6, zone: 'cabin' },
  { skill: 'virotes', key: 'saberes-objetos', frame: 7, zone: 'turret' },
];

export class Decor {
  private readonly scene: Phaser.Scene;
  private readonly context: DecorContext;
  private readonly placed = new Map<string, Placed>();
  private readonly hens: Hen[] = [];

  constructor(scene: Phaser.Scene, context: DecorContext) {
    this.scene = scene;
    this.context = context;
    if (!scene.anims.exists(POT_ANIM)) {
      scene.anims.create({
        key: POT_ANIM,
        frames: scene.anims.generateFrameNumbers('olla-comun', {}),
        frameRate: 6,
        repeat: -1,
      });
    }
  }

  /**
   * Pone lo que falta, saca lo que sobra y corre lo que quedó tapado. Se llama
   * cuando cambia algo de lo que depende: una obra, una mejora o más gente.
   */
  refresh(): void {
    const taken = new Set<number>();
    const wanted = new Map<string, { piece: Piece; tile: number }>();
    for (const piece of this.pieces()) {
      const tile = this.placeFor(piece, taken);
      if (tile === null) continue;
      for (const t of footprint(tile, piece)) taken.add(t);
      wanted.set(`${piece.id}@${tile}`, { piece, tile });
    }

    for (const [key, { images }] of this.placed) {
      if (wanted.has(key)) continue;
      for (const image of images) image.destroy();
      this.placed.delete(key);
    }
    for (const [key, { piece, tile }] of wanted) {
      if (!this.placed.has(key)) this.placed.set(key, { piece, tile, images: this.draw(piece, tile) });
    }

    const cabin = this.context.cabin();
    const hens = DECOR.hens.filter((level) => this.context.level() >= level).length;
    while (this.hens.length < hens) {
      const id = this.hens.length;
      const start = this.placeFor({ ...blank, id: `gallina-${id}`, site: cabin, reach: 3 }, taken);
      if (start === null) break;
      const rng = new Rng(hashSeed(`${this.context.seed}:gallina:${id}`));
      this.hens.push(new Hen(this.scene, start, cabin[0], rng, this.context.free));
    }
  }

  update(deltaSeconds: number, night: boolean): void {
    for (const hen of this.hens) hen.update(deltaSeconds, night);
  }

  /** Dónde quedó lo que dejó una mejora, en píxeles, para festejar que apareció. */
  spotsOf(skill: SkillId): Array<{ x: number; y: number }> {
    return [...this.placed.values()]
      .filter(({ piece }) => piece.skill === skill)
      .map(({ piece, tile }) => ({
        x: (tileX(tile) + piece.w / 2) * TILE,
        y: (tileY(tile) + piece.h / 2) * TILE,
      }));
  }

  forEachLight(fn: (x: number, y: number, radiusTiles: number) => void): void {
    for (const { piece, tile } of this.placed.values()) {
      const light = LIGHTS[`${piece.key}:${piece.frame}`];
      if (light) fn(tileX(tile) * TILE + light.x, tileY(tile) * TILE + light.y, light.radius);
    }
  }

  // --- Qué va ------------------------------------------------------------

  /** Primero lo de las mejoras, que es lo que dice algo, y después los adornos. */
  private pieces(): Piece[] {
    const { has, level: levelOf, cabin, fields, roads, turrets } = this.context;
    const level = levelOf();
    const house = cabin();
    const plots = fields();
    const towers = turrets();
    const stretches = roads().flatMap((stroke) => slices(stroke, DECOR.roadEvery));
    const out: Piece[] = [];

    for (const { skill, key, frame, size = 1, zone } of SKILL_OBJECTS) {
      if (!has(skill)) continue;
      const site = { cabin: house, field: plots[0], road: stretches[0], turret: towers[0] }[zone] ?? house;
      out.push({ id: skill, key, frame, w: size, h: size, site, reach: size > 1 ? 4 : 3, skill });
    }

    for (let frame = 0; frame < level; frame++) {
      out.push({ ...blank, id: `casa-${frame}`, key: 'deco-casa', frame, site: house, reach: 2 });
    }
    // Cada campo y cada torreta lleva su parte de la lista, corrida según cuál
    // sea: todos los primeros tendrían el mismo canasto.
    const share = (zone: string, key: string, sites: number[][], max: number) => {
      let count = 0;
      sites.forEach((site, i) => {
        for (let frame = i % DECOR.spread; frame < level; frame += DECOR.spread) {
          if (count >= max) return;
          count++;
          const w = key === FENCE.key && frame === FENCE.frame ? FENCE.tiles : 1;
          out.push({ ...blank, id: `${zone}-${site[0]}-${frame}`, key, frame, w, site, reach: w > 1 ? 1 : 2 });
        }
      });
    };
    share('torre', 'deco-torre', towers, DECOR.max.torre);
    share('campo', 'deco-campo', plots, DECOR.max.campo);
    stretches.slice(0, DECOR.max.camino).forEach((site, i) => {
      const frame = i % DECOR.steps.length;
      if (frame < level) out.push({ ...blank, id: `camino-${site[0]}`, key: 'deco-camino', frame, site, reach: 1 });
    });
    return out;
  }

  // --- Dónde va ----------------------------------------------------------

  /** Esquina de arriba a la izquierda del lugar de la pieza, o null si no entra en ninguno. */
  private placeFor(piece: Piece, taken: ReadonlySet<number>): number | null {
    const near = around(piece.site, piece.reach);
    // El cerco corre pegado al borde: apoyado solo de una punta salía para afuera.
    const along = piece.w > piece.h;
    let best: number | null = null;
    let bestScore = Infinity;
    for (const tile of near) {
      const fits = footprint(tile, piece).every(
        (t) => t >= 0 && !taken.has(t) && this.context.free(t) && (!along || near.has(t)),
      );
      if (!fits) continue;
      const score = hashSeed(`${this.context.seed}:${piece.id}:${tile}`);
      if (score >= bestScore) continue;
      bestScore = score;
      best = tile;
    }
    return best;
  }

  private draw(piece: Piece, tile: number): Phaser.GameObjects.Sprite[] {
    // El cerco repite su cuadro; lo de 2x2 es un cuadro solo.
    const copies = piece.w > piece.h ? piece.w : 1;
    return Array.from({ length: copies }, (_, i) => {
      const sprite = this.scene.add
        .sprite((tileX(tile) + i) * TILE, tileY(tile) * TILE, piece.key, piece.frame)
        .setOrigin(0, 0)
        .setDepth(DEPTH);
      if (piece.key === 'olla-comun') sprite.play(POT_ANIM);
      return sprite;
    });
  }
}

const blank: Piece = { id: '', key: '', frame: 0, w: 1, h: 1, site: [], reach: 1 };

const slices = (tiles: number[], size: number): number[][] => {
  const out: number[][] = [];
  for (let i = 0; i < tiles.length; i += size) out.push(tiles.slice(i, i + size));
  return out;
};

/** Los tiles que ocupa una pieza; -1 si alguno se sale del mapa. */
function footprint(tile: number, { w, h }: { w: number; h: number }): number[] {
  const out: number[] = [];
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const x = tileX(tile) + dx;
      const y = tileY(tile) + dy;
      out.push(inBounds(x, y) ? idx(x, y) : -1);
    }
  }
  return out;
}

/** Los tiles a `reach` o menos de un grupo, sin el grupo. */
function around(site: number[], reach: number): Set<number> {
  const seen = new Set(site);
  let edge = site;
  for (let step = 0; step < reach; step++) {
    const next: number[] = [];
    for (const tile of edge) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = tileX(tile) + dx;
          const y = tileY(tile) + dy;
          if (!inBounds(x, y) || seen.has(idx(x, y))) continue;
          seen.add(idx(x, y));
          next.push(idx(x, y));
        }
      }
    }
    edge = next;
  }
  for (const tile of site) seen.delete(tile);
  return seen;
}

/** Cuadros de `gallina`. */
const HEN = { still: 0, peck: 1, step: 2 };

/**
 * Una gallina: camina un poco, picotea, se queda. No busca caminos: si se topa
 * con algo, para y elige otro lado. De noche duerme y no se la ve.
 */
class Hen {
  private readonly sprite: Phaser.GameObjects.Sprite;
  private mode: 'quieta' | 'picotea' | 'camina' = 'quieta';
  private left = 1;
  private clock = 0;
  private goal = { x: 0, y: 0 };

  constructor(
    scene: Phaser.Scene,
    start: number,
    private readonly home: number,
    private readonly rng: Rng,
    private readonly free: (tile: number) => boolean,
  ) {
    this.sprite = scene.add
      .sprite((tileX(start) + 0.5) * TILE, (tileY(start) + 0.5) * TILE, 'gallina', HEN.still)
      .setDepth(DEPTH + 0.1);
  }

  update(delta: number, night: boolean): void {
    this.sprite.setVisible(!night);
    if (night) return;
    this.clock += delta;
    this.left -= delta;
    if (this.left <= 0) this.decide();
    if (this.mode === 'camina') this.walk(delta);
    else this.sprite.setFrame(this.mode === 'picotea' && this.clock % 0.5 < 0.25 ? HEN.peck : HEN.still);
  }

  private decide(): void {
    this.left = 1 + this.rng.next() * 2.5;
    const roll = this.rng.next();
    this.mode = roll < 0.35 ? 'quieta' : roll < 0.65 ? 'picotea' : 'camina';
    if (this.mode !== 'camina') return;
    const angle = this.rng.next() * Math.PI * 2;
    const distance = (1.5 + this.rng.next() * DECOR.henRange) * TILE;
    // Alrededor del medio de la cabaña, que son 3x3.
    this.goal = {
      x: (tileX(this.home) + 1.5) * TILE + Math.cos(angle) * distance,
      y: (tileY(this.home) + 1.5) * TILE + Math.sin(angle) * distance,
    };
  }

  private walk(delta: number): void {
    const dx = this.goal.x - this.sprite.x;
    const dy = this.goal.y - this.sprite.y;
    const gap = Math.hypot(dx, dy);
    const move = DECOR.henSpeed * TILE * delta;
    const x = this.sprite.x + (dx / (gap || 1)) * move;
    const y = this.sprite.y + (dy / (gap || 1)) * move;
    const tile = idx(Math.floor(x / TILE), Math.floor(y / TILE));
    const here = idx(Math.floor(this.sprite.x / TILE), Math.floor(this.sprite.y / TILE));
    // Si le construyeron encima, puede salir de donde quedó.
    if (gap <= move || (tile !== here && !this.free(tile))) {
      this.left = 0;
      return;
    }
    this.sprite
      .setPosition(x, y)
      .setFlipX(dx < 0)
      .setFrame(HEN.step + (Math.floor(this.clock / 0.15) % 2));
  }
}
