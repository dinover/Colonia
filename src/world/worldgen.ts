import { BIOME, MAP_H, MAP_W, PROP_DENSITY, type Biome } from '../config';
import { hashSeed, makeRng, ValueNoise } from '../util/rng';

/** 0 = sin prop, 1 = maleza, 2 = árbol, 3 = piedra. */
export const PROP = { none: 0, weed: 1, tree: 2, rock: 3 } as const;

export interface World {
  seed: string;
  width: number;
  height: number;
  /** Bioma por tile (ver BIOME en config). */
  biome: Uint8Array;
  /** Prop removible por tile (ver PROP). */
  prop: Uint8Array;
  /** Variante visual del prop o del terreno, para romper la repetición. */
  variant: Uint8Array;
  /** Tiles ocupados por construcciones: no se puede dibujar ni caminar encima. */
  blocked: Uint8Array;
  /** Posición del tile superior-izquierdo de la cabaña (footprint 3x3). */
  cabin: { x: number; y: number };
}

export const idx = (x: number, y: number): number => y * MAP_W + x;

export const inBounds = (x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;

/**
 * Genera un mundo completo a partir de una semilla.
 *
 * El terreno sale de dos campos de ruido independientes: elevación (define los
 * cerros) y humedad (define el monte). El río se talla aparte, recorriendo el
 * mapa de un borde al otro, porque el ruido solo no produce cauces continuos.
 */
export function generateWorld(seed: string): World {
  const seedInt = hashSeed(seed);
  const rng = makeRng(seedInt);
  const elevation = new ValueNoise(seedInt);
  const moisture = new ValueNoise(seedInt ^ 0x9e3779b9);

  const biome = new Uint8Array(MAP_W * MAP_H);
  const prop = new Uint8Array(MAP_W * MAP_H);
  const variant = new Uint8Array(MAP_W * MAP_H);
  const blocked = new Uint8Array(MAP_W * MAP_H);

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const e = elevation.fbm(x, y, 4, 70);
      const m = moisture.fbm(x, y, 3, 45);

      let b: number;
      if (e > 0.62) b = BIOME.cerro;
      else if (m > 0.55) b = BIOME.monte;
      else b = BIOME.pradera;

      biome[idx(x, y)] = b;
    }
  }

  carveRiver(biome, seedInt);

  // Props: se siembran después del río para no poner árboles dentro del agua.
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const i = idx(x, y);
      const b = biome[i];
      variant[i] = Math.floor(rng() * 3);

      const name = biomeName(b);
      if (rng() >= PROP_DENSITY[name]) continue;

      if (b === BIOME.pradera) prop[i] = PROP.weed;
      else if (b === BIOME.monte) prop[i] = PROP.tree;
      else if (b === BIOME.cerro) prop[i] = PROP.rock;
    }
  }

  const cabin = findCabinSpot(biome, rng);
  // El terreno bajo la cabaña arranca limpio y despejado.
  for (let dy = -1; dy <= 3; dy++) {
    for (let dx = -1; dx <= 3; dx++) {
      const x = cabin.x + dx;
      const y = cabin.y + dy;
      if (inBounds(x, y)) prop[idx(x, y)] = PROP.none;
    }
  }
  // Solo el 3x3 de la cabaña queda ocupado; el margen limpio de alrededor es
  // terreno libre donde el jugador puede dibujar su primera área.
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      const x = cabin.x + dx;
      const y = cabin.y + dy;
      if (inBounds(x, y)) blocked[idx(x, y)] = 1;
    }
  }

  return { seed, width: MAP_W, height: MAP_H, biome, prop, variant, blocked, cabin };
}

export function biomeName(b: number): Biome {
  if (b === BIOME.monte) return 'monte';
  if (b === BIOME.cerro) return 'cerro';
  if (b === BIOME.rio) return 'rio';
  return 'pradera';
}

/**
 * Talla un río de un borde al otro. Camina en una dirección dominante mientras
 * un ruido lento desvía el cauce, y el ancho varía para que no parezca un canal.
 */
function carveRiver(biome: Uint8Array, seedInt: number): void {
  const wander = new ValueNoise(seedInt ^ 0x5bf03635);
  const rng = makeRng(seedInt ^ 0x1b873593);

  // Vertical u horizontal, decidido por la semilla.
  const vertical = rng() < 0.5;
  const length = vertical ? MAP_H : MAP_W;
  const crossMax = vertical ? MAP_W : MAP_H;

  let cross = crossMax * (0.3 + rng() * 0.4);

  for (let step = 0; step < length; step++) {
    cross += (wander.at(step / 30, 0) - 0.5) * 2.2;
    cross = Math.max(4, Math.min(crossMax - 5, cross));

    const halfWidth = 1 + Math.floor(wander.at(step / 18, 99) * 2.5);

    for (let w = -halfWidth; w <= halfWidth; w++) {
      const c = Math.round(cross) + w;
      const x = vertical ? c : step;
      const y = vertical ? step : c;
      if (inBounds(x, y)) biome[idx(x, y)] = BIOME.rio;
    }
  }
}

/**
 * Busca un 3x3 de pradera para la cabaña, arrancando desde el centro del mapa y
 * abriéndose en espiral. Exige un margen limpio alrededor para que el jugador
 * tenga espacio donde dibujar su primera área.
 */
function findCabinSpot(biome: Uint8Array, rng: () => number): { x: number; y: number } {
  const cx = Math.floor(MAP_W / 2);
  const cy = Math.floor(MAP_H / 2);

  for (let radius = 0; radius < Math.max(MAP_W, MAP_H) / 2; radius++) {
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = rng() * Math.PI * 2;
      const x = Math.round(cx + Math.cos(angle) * radius);
      const y = Math.round(cy + Math.sin(angle) * radius);
      if (isClearArea(biome, x, y, 3, 2)) return { x, y };
    }
  }

  // Fallback defensivo: no debería pasar con mapas de este tamaño.
  return { x: cx, y: cy };
}

/** ¿Hay un cuadrado de `size` tiles de pradera, con `margin` tiles libres alrededor? */
function isClearArea(
  biome: Uint8Array,
  x: number,
  y: number,
  size: number,
  margin: number,
): boolean {
  for (let dy = -margin; dy < size + margin; dy++) {
    for (let dx = -margin; dx < size + margin; dx++) {
      const px = x + dx;
      const py = y + dy;
      if (!inBounds(px, py)) return false;
      if (biome[idx(px, py)] !== BIOME.pradera) return false;
    }
  }
  return true;
}
