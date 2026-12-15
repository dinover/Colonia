/**
 * Campos de cultivo marcados por el jugador.
 *
 * Antes el área era un rectángulo cuyo borde se volvía camino y cuyo interior
 * se cultivaba. Eso ataba la forma de la aldea a cuadrados rodeados de tierra:
 * cada campo nuevo traía su anillo de camino aunque no llevara a ningún lado.
 * Ahora el campo es el rectángulo entero y los caminos se trazan aparte
 * (`world/roadNetwork.ts`), así que acá solo se valida y se registra qué tiles
 * son de cada campo.
 */

import { AREA, BIOME, MAP_W, TILES_PER_VILLAGER } from '../config';
import { inBounds, type World } from './worldgen';

export interface Area {
  id: number;
  /** Tiles del campo, donde se cultiva. */
  tiles: number[];
}

/**
 * Un trazo evaluado, de campo o de camino: o sirve, o trae el motivo por el
 * que no. Trae los tiles igual en los dos casos para pintar la vista previa en
 * rojo mientras el jugador todavía tiene el botón apretado.
 */
export type TileCheck =
  | { ok: true; tiles: number[] }
  | { ok: false; reason: string; tiles: number[] };

export const tileX = (t: number): number => t % MAP_W;
export const tileY = (t: number): number => Math.floor(t / MAP_W);

export class AreaManager {
  /** id de campo por tile; -1 si el tile no pertenece a ninguno. */
  readonly owner: Int32Array;
  readonly areas = new Map<number, Area>();

  private readonly world: World;
  private readonly revealed: Uint8Array;
  private readonly isRoad: (tile: number) => boolean;
  private nextId = 1;

  constructor(world: World, revealed: Uint8Array, isRoad: (tile: number) => boolean) {
    this.world = world;
    this.revealed = revealed;
    this.isRoad = isRoad;
    this.owner = new Int32Array(world.biome.length).fill(-1);
  }

  /** Evalúa un campo sin modificar nada. */
  evaluate(tiles: ReadonlySet<number>): TileCheck {
    const list = [...tiles];
    const fail = (reason: string): TileCheck => ({ ok: false, reason, tiles: list });

    if (list.length > AREA.maxTiles) return fail('el campo es muy grande');
    for (const t of list) {
      const problem = this.tileProblem(t);
      if (problem) return fail(problem);
    }
    return { ok: true, tiles: list };
  }

  /** Motivo por el que un tile no puede ser parte de un campo, o null si puede. */
  private tileProblem(t: number): string | null {
    if (!inBounds(tileX(t), tileY(t))) return 'el campo se sale del mapa';
    if (!this.revealed[t]) return 'no podés cultivar terreno sin explorar';
    if (this.world.biome[t] === BIOME.rio) return 'el campo no puede incluir el río';
    if (this.world.blocked[t]) return 'el campo choca con una construcción';
    if (this.isRoad(t)) return 'el campo pisa un camino';
    if (this.owner[t] !== -1) return 'el campo se superpone con otro';
    return null;
  }

  /** Campo dueño de un tile, o null si el tile está libre. */
  areaAt(tile: number): Area | null {
    const id = this.owner[tile];
    return id === -1 ? null : this.areas.get(id) ?? null;
  }

  /** Da de baja un campo y libera sus tiles. Devuelve el que sacó, o null. */
  remove(id: number): Area | null {
    const area = this.areas.get(id);
    if (!area) return null;

    for (const t of area.tiles) this.owner[t] = -1;
    this.areas.delete(id);
    return area;
  }

  /** Registra un campo ya validado y devuelve el objeto creado. */
  commit(check: TileCheck & { ok: true }): Area {
    const area: Area = { id: this.nextId++, tiles: check.tiles };
    for (const t of area.tiles) this.owner[t] = area.id;
    this.areas.set(area.id, area);
    return area;
  }

  /** Aldeanos recomendados para que el campo no se atrase. No es un límite duro. */
  recommendedVillagers(area: Area): number {
    return Math.max(1, Math.ceil(area.tiles.length / TILES_PER_VILLAGER));
  }

  /** Total de tiles de cultivo marcados hasta ahora. */
  totalTiles(): number {
    let sum = 0;
    for (const area of this.areas.values()) sum += area.tiles.length;
    return sum;
  }
}
