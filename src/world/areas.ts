/**
 * Áreas de cultivo dibujadas por el jugador.
 *
 * Quien dibuja entrega un conjunto de tiles de borde; lo que ese borde deja
 * encerrado es el interior cultivable, y el borde mismo es por donde se genera
 * el camino. Decidir qué quedó adentro y validar el resultado vive acá, sin
 * saber si el borde vino de un rectángulo o de otra forma.
 */

import { AREA, BIOME, MAP_H, MAP_W, TILES_PER_VILLAGER } from '../config';
import { idx, inBounds, type World } from './worldgen';

export interface Area {
  id: number;
  /** Tiles del trazo, donde se genera el camino. */
  border: number[];
  /** Tiles encerrados, donde después se cultiva. */
  interior: number[];
}

/** Un trazo evaluado: o da un área válida, o el motivo por el que no. */
export type AreaCheck =
  | { ok: true; border: number[]; interior: number[] }
  | { ok: false; reason: string; border: number[]; interior: number[] };

export const tileX = (t: number): number => t % MAP_W;
export const tileY = (t: number): number => Math.floor(t / MAP_W);

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function boundsOf(tiles: Iterable<number>): Bounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const t of tiles) {
    const x = tileX(t);
    const y = tileY(t);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  if (maxX < minX) return null;
  return { minX, minY, maxX, maxY };
}

/**
 * Devuelve los tiles que el borde deja encerrados.
 *
 * En vez de inundar el interior (que no sabemos dónde empieza), se inunda desde
 * afuera: se toma el bounding box del borde expandido un tile, se larga el agua
 * desde todo su perímetro y se la deja correr esquivando el borde. Lo que el
 * agua no alcanza y no es borde, quedó adentro.
 *
 * El borde tiene que ser 4-conexo o el agua se escapa por las diagonales.
 */
export function enclosedBy(border: ReadonlySet<number>): number[] {
  const b = boundsOf(border);
  if (!b) return [];

  const x0 = Math.max(0, b.minX - 1);
  const y0 = Math.max(0, b.minY - 1);
  const x1 = Math.min(MAP_W - 1, b.maxX + 1);
  const y1 = Math.min(MAP_H - 1, b.maxY + 1);

  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];

  const flood = (lx: number, ly: number): void => {
    const local = ly * w + lx;
    if (outside[local]) return;
    if (border.has(idx(x0 + lx, y0 + ly))) return;
    outside[local] = 1;
    stack.push(local);
  };

  // Si el trazo toca el borde del mapa, el rectángulo no sobra por ese lado y la
  // semilla cae sobre el trazo: se descarta sola. Sembrar todo el perímetro
  // cubre igual los lados donde sí sobra.
  for (let lx = 0; lx < w; lx++) {
    flood(lx, 0);
    flood(lx, h - 1);
  }
  for (let ly = 0; ly < h; ly++) {
    flood(0, ly);
    flood(w - 1, ly);
  }

  while (stack.length > 0) {
    const local = stack.pop()!;
    const lx = local % w;
    const ly = Math.floor(local / w);
    if (lx > 0) flood(lx - 1, ly);
    if (lx < w - 1) flood(lx + 1, ly);
    if (ly > 0) flood(lx, ly - 1);
    if (ly < h - 1) flood(lx, ly + 1);
  }

  const interior: number[] = [];
  for (let ly = 0; ly < h; ly++) {
    for (let lx = 0; lx < w; lx++) {
      if (outside[ly * w + lx]) continue;
      const t = idx(x0 + lx, y0 + ly);
      if (border.has(t)) continue;
      interior.push(t);
    }
  }
  return interior;
}

export class AreaManager {
  /** id de área por tile; -1 si el tile no pertenece a ninguna. */
  readonly owner: Int32Array;
  readonly areas = new Map<number, Area>();

  private readonly world: World;
  private readonly revealed: Uint8Array;
  private nextId = 1;

  constructor(world: World, revealed: Uint8Array) {
    this.world = world;
    this.revealed = revealed;
    this.owner = new Int32Array(MAP_W * MAP_H).fill(-1);
  }

  /**
   * Evalúa un borde cerrado sin modificar nada.
   *
   * Devuelve siempre el borde y el interior calculados, incluso cuando el área
   * no sirve, para poder pintar la vista previa en rojo mientras el jugador
   * todavía tiene el botón apretado.
   */
  evaluate(border: ReadonlySet<number>): AreaCheck {
    const borderTiles = [...border];
    const interior = enclosedBy(border);
    const fail = (reason: string): AreaCheck => ({
      ok: false,
      reason,
      border: borderTiles,
      interior,
    });

    if (interior.length < AREA.minInterior) return fail('el área no encierra nada');
    if (borderTiles.length + interior.length > AREA.maxTiles) return fail('el área es muy grande');

    for (const t of borderTiles) {
      const problem = this.tileProblem(t);
      if (problem) return fail(problem);
    }
    for (const t of interior) {
      const problem = this.tileProblem(t);
      if (problem) return fail(problem);
    }

    return { ok: true, border: borderTiles, interior };
  }

  /** Motivo por el que un tile no puede formar parte de un área, o null si puede. */
  private tileProblem(t: number): string | null {
    if (!inBounds(tileX(t), tileY(t))) return 'el área se sale del mapa';
    if (!this.revealed[t]) return 'no podés encerrar terreno sin explorar';
    if (this.world.biome[t] === BIOME.rio) return 'el área no puede incluir el río';
    if (this.world.blocked[t]) return 'el área choca con una construcción';
    if (this.owner[t] !== -1) return 'el área se superpone con otra';
    return null;
  }

  /** Área dueña de un tile, o null si el tile está libre. */
  areaAt(tile: number): Area | null {
    const id = this.owner[tile];
    return id === -1 ? null : this.areas.get(id) ?? null;
  }

  /** Da de baja un área y libera sus tiles. Devuelve la que sacó, o null. */
  remove(id: number): Area | null {
    const area = this.areas.get(id);
    if (!area) return null;

    for (const t of area.border) this.owner[t] = -1;
    for (const t of area.interior) this.owner[t] = -1;
    this.areas.delete(id);
    return area;
  }

  /** Registra un área ya validada y devuelve el objeto creado. */
  commit(check: AreaCheck & { ok: true }): Area {
    const area: Area = {
      id: this.nextId++,
      border: check.border,
      interior: check.interior,
    };
    for (const t of area.border) this.owner[t] = area.id;
    for (const t of area.interior) this.owner[t] = area.id;
    this.areas.set(area.id, area);
    return area;
  }

  /** Aldeanos recomendados para que el área no se atrase. No es un límite duro. */
  recommendedVillagers(area: Area): number {
    return Math.max(1, Math.ceil(area.interior.length / TILES_PER_VILLAGER));
  }

  /** Total de tiles cultivables encerrados hasta ahora. */
  totalInterior(): number {
    let sum = 0;
    for (const area of this.areas.values()) sum += area.interior.length;
    return sum;
  }
}
