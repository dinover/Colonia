import Phaser from 'phaser';
import { BIOME, MAP_H, MAP_W, TILE } from '../config';
import type { World } from '../world/worldgen';

/**
 * Bordes entre biomas.
 *
 * `terrain-bordes` trae, por cada bioma que se derrama, cuatro piezas dibujadas
 * como si ese bioma estuviera al norte (o al noroeste). De girarlas y apilarlas
 * salen todos los encuentros. Como una capa de tilemap lleva un solo tile por
 * lugar, cada combinación que aparece en el mapa se arma una vez en una textura.
 *
 * Van en una capa propia, transparente, y no pegados al suelo: así el agua se
 * sigue animando por debajo sin rehacer nada.
 */

export const BORDERS_KEY = 'tileset-bordes';

const SHEET = 'terrain-bordes';
const COLUMNS = 32;

/** Fila de la hoja: qué se derrama. */
const ROW = { orilla: 0, monte: 1, cerro: 2, playa: 3 } as const;
/** Colores de agua de la orilla, y la arena mojada que los reemplaza en la playa. */
const WET = [0xdff4fa, 0x6fc3e0];
const WET_SAND = 0xa98f66;
/** Columna de la hoja: qué pieza es. Las dos primeras son el borde recto. */
const PIECE = { borde: 0, esquina: 2, rincon: 3 } as const;

/** Vecinos en sentido horario, para que girar un cuarto sea sumar uno. */
const SIDES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;
/** Esquina de arriba a la izquierda de cada cuarto del tile, en el orden de `CORNERS`. */
const QUADRANTS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
] as const;
/** Giros exactos en vez de `rotate`: con senos y cosenos el píxel puede salir corrido. */
const TURNS = [
  [1, 0, 0, 1],
  [0, 1, -1, 0],
  [-1, 0, 0, -1],
  [0, -1, 1, 0],
] as const;

interface BorderPiece {
  row: number;
  column: number;
  /** Cuartos de vuelta en sentido horario. */
  turns: number;
  /** Cuartos del tile donde se dibuja (bits, en el orden de `CORNERS`). */
  quadrants: number;
}

/** Piezas de un bioma que se derrama sobre este tile. `spills` dice si ese vecino es de él. */
function piecesFor(row: number, straight: number, spills: (dx: number, dy: number) => boolean): BorderPiece[] {
  const side = SIDES.map(([dx, dy]) => spills(dx, dy));
  // El rincón `q` junta el lado `q` con el anterior: el 0 es norte y oeste.
  const inner = side.map((on, q) => on && side[(q + 3) % 4]);
  const pieces: BorderPiece[] = [];

  for (let q = 0; q < 4; q++) {
    const next = (q + 1) % 4;
    const previous = (q + 3) % 4;
    if (inner[q]) {
      // Dos rincones seguidos comparten un lado. Cada uno dibuja su mitad: si no,
      // el contorno del segundo queda marcado adentro del primero.
      let quadrants = 1 << q;
      if (!inner[next]) quadrants |= 1 << next;
      if (!inner[previous]) quadrants |= 1 << previous;
      pieces.push({ row, column: PIECE.rincon, turns: q, quadrants });
    } else if (!side[q] && !side[previous] && spills(CORNERS[q][0], CORNERS[q][1])) {
      pieces.push({ row, column: PIECE.esquina, turns: q, quadrants: 15 });
    }
    if (side[q] && !side[previous] && !side[next]) {
      pieces.push({ row, column: PIECE.borde + straight, turns: q, quadrants: 15 });
    }
  }
  return pieces;
}

/** Todo lo que se derrama sobre un tile, en el orden en que se pinta. */
function piecesAt(world: World, x: number, y: number): BorderPiece[] {
  const { biome, variant } = world;
  const i = y * MAP_W + x;
  const own = biome[i];
  const straight = variant[i] % 2;
  const neighbour = (match: (b: number) => boolean) => (dx: number, dy: number) => {
    const nx = x + dx;
    const ny = y + dy;
    return nx >= 0 && ny >= 0 && nx < MAP_W && ny < MAP_H && match(biome[ny * MAP_W + nx]);
  };

  // Al agua entra siempre arena, venga del bioma que venga.
  if (own === BIOME.rio) return piecesFor(ROW.orilla, straight, neighbour((b) => b !== BIOME.rio));

  // Precedencia: pradera < monte < cerro.
  const pieces: BorderPiece[] = [];
  if (own === BIOME.pradera) pieces.push(...piecesFor(ROW.monte, straight, neighbour((b) => b === BIOME.monte)));
  if (own !== BIOME.cerro) pieces.push(...piecesFor(ROW.cerro, straight, neighbour((b) => b === BIOME.cerro)));
  // La arena sube también a la tierra: con la orilla sola, el agua quedaba curva
  // y del lado del pasto se seguía viendo la escalera de la grilla.
  pieces.push(...piecesFor(ROW.playa, straight, neighbour((b) => b === BIOME.rio)));
  return pieces;
}

/**
 * Calcula los bordes de todo el mapa y arma su textura. Devuelve el cuadro de
 * cada tile dentro de `BORDERS_KEY`, o -1 si no lleva borde.
 */
export function buildBorders(scene: Phaser.Scene, world: World): Int16Array {
  const tiles = new Int16Array(MAP_W * MAP_H).fill(-1);
  const slots = new Map<string, number>();
  const combos: BorderPiece[][] = [];

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const pieces = piecesAt(world, x, y);
      if (pieces.length === 0) continue;
      const key = pieces.map((p) => `${p.row}${p.column}${p.turns}`).join();
      let slot = slots.get(key);
      if (slot === undefined) {
        slot = combos.length;
        slots.set(key, slot);
        combos.push(pieces);
      }
      tiles[y * MAP_W + x] = slot;
    }
  }

  const rows = Math.max(1, Math.ceil(combos.length / COLUMNS));
  if (scene.textures.exists(BORDERS_KEY)) scene.textures.remove(BORDERS_KEY);
  const texture = scene.textures.createCanvas(BORDERS_KEY, COLUMNS * TILE, rows * TILE);
  if (!texture) throw new Error('No se pudo crear la textura de los bordes');
  const ctx = texture.getContext();
  ctx.imageSmoothingEnabled = false;
  const sheet = withBeach(scene.textures.get(SHEET).getSourceImage() as HTMLImageElement);

  combos.forEach((pieces, slot) => {
    const left = (slot % COLUMNS) * TILE;
    const top = Math.floor(slot / COLUMNS) * TILE;
    for (const piece of pieces) drawPiece(ctx, sheet, piece, left, top);
  });
  texture.refresh();
  return tiles;
}

/**
 * La hoja con la fila de la playa. Es la misma orilla con la espuma cambiada
 * por arena mojada, así las dos mitades son del mismo dibujo. Si la hoja ya
 * trae una cuarta fila, manda esa.
 */
function withBeach(sheet: HTMLImageElement): CanvasImageSource {
  const top = ROW.playa * TILE;
  if (sheet.height > top) return sheet;
  const canvas = document.createElement('canvas');
  canvas.width = sheet.width;
  canvas.height = top + TILE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sheet;
  ctx.drawImage(sheet, 0, 0);
  const shore = ctx.getImageData(0, ROW.orilla * TILE, sheet.width, TILE);
  const { data } = shore;
  for (let i = 0; i < data.length; i += 4) {
    if (!WET.includes((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])) continue;
    data[i] = WET_SAND >> 16;
    data[i + 1] = (WET_SAND >> 8) & 255;
    data[i + 2] = WET_SAND & 255;
  }
  ctx.putImageData(shore, 0, top);
  return canvas;
}

function drawPiece(ctx: CanvasRenderingContext2D, sheet: CanvasImageSource, piece: BorderPiece, left: number, top: number): void {
  const half = TILE / 2;
  ctx.save();
  ctx.beginPath();
  QUADRANTS.forEach(([qx, qy], q) => {
    if (piece.quadrants & (1 << q)) ctx.rect(left + qx * half, top + qy * half, half, half);
  });
  ctx.clip();
  const [a, b, c, d] = TURNS[piece.turns];
  ctx.setTransform(a, b, c, d, left + half, top + half);
  ctx.drawImage(sheet, piece.column * TILE, piece.row * TILE, TILE, TILE, -half, -half, TILE, TILE);
  ctx.restore();
}
